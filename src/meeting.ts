// An independent, single-junction reservation experiment. The optional waiting
// strip is synthetic. Never infer a pull-off from an unlabelled map segment.
import {position,light,contact,type Point,type Path,type Intersection} from './conflicts'

type Pose={point:Point,angle:number}
const half=2.2,side=.96,dt=.2
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))
const gap=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export function bodyContact(a:Pose,b:Pose){
  const dx=a.point[0]-b.point[0],dy=a.point[1]-b.point[1]
  if(Math.hypot(dx,dy)>2*Math.hypot(half,side))return false
  for(const angle of [a.angle,b.angle,a.angle+Math.PI/2,b.angle+Math.PI/2]){
    const reach=(p:Pose)=>half*Math.abs(Math.cos(angle-p.angle))+side*Math.abs(Math.sin(angle-p.angle))
    if(Math.abs(dx*Math.cos(angle)+dy*Math.sin(angle))>reach(a)+reach(b))return false
  }
  return true
}
function blend(a:Pose,b:Pose,f:number):Pose{
  const mix=(i:0|1)=>a.point[i]+(b.point[i]-a.point[i])*f
  return {point:[mix(0),mix(1)],angle:a.angle+wrap(b.angle-a.angle)*f}
}
// Retain the original continuous disc test as well as substep oriented boxes.
export function sweptContact(a:Pose,b:Pose,c:Pose,d:Pose){
  if(contact(a.point,b.point,c.point,d.point))return true
  if(gap(a.point,c.point)>5+gap(a.point,b.point)+gap(c.point,d.point))return false
  for(let k=0;k<=4;k++)if(bodyContact(blend(a,b,k/4),blend(c,d,k/4)))return true
  return false
}
function location(p:Path,d:number,offset:number):Pose{
  function at(s:number):Point{
    const q=position(p,s),f=Math.max(0,Math.min(1,(-s-2.5)/8))
    const x=offset*f*f*(3-2*f)
    return [q[0]-x*Math.sin(p.inAngle),q[1]+x*Math.cos(p.inAngle)]
  }
  const a=at(d-.05),b=at(d+.05)
  return {point:at(d),angle:Math.atan2(b[1]-a[1],b[0]-a[0])}
}
type Options={strip?:boolean,depth?:number,visibility?:number}
export function reserve(model:Intersection,ids:string[],groups:string[][],
  {strip=false,depth=1,visibility=40}:Options={}){
  if(!Number.isInteger(depth)||depth<1||depth>3||!Number.isFinite(visibility)||visibility<0||
      !ids.length||!groups.length)throw Error('Invalid meeting options')
  const paths=ids.map(id=>{
    const p=model.paths.find(p=>p.id===id)
    if(!p||groups.filter(g=>g.includes(id)).length!==1)throw Error('Invalid reservation path')
    return p
  })
  if(new Set(paths.map(p=>p.entry)).size!==paths.length)throw Error('Duplicate entry')
  const opposing=(a:Path,b:Path)=>a.entry.slice(0,-1)===b.exit.slice(0,-1)&&a.entry!==b.exit
  // Compare lateral separation on the same arm. Waiting must be clear of
  // the departing vehicle all the way past the last car, not just the line.
  const needsStrip=(p:Path)=>paths.some(q=>opposing(p,q)&&gap(p.points[0]!,q.points.at(-1)!)<2.4)
  const bay=paths.map(needsStrip)
  const start=(p:Path)=>needsStrip(p)?10.5:2.75
  const last=(p:Path)=>start(p)+(depth-1)*6
  const setback=Math.max(...paths.map(last))
  const exit=(p:Path)=>Math.max(half,...paths.filter(q=>opposing(q,p)).map(q=>last(q)+2*half+1))
  const short=paths.some(p=>p.entryLength<model.reach+last(p)+half||
    p.exitLength<model.reach+exit(p)+half||Math.min(p.entryWidth,p.exitWidth)<2*side)
  const issue=short?'可用路段不足':bay.some(Boolean)&&!strip?'缺少避让空间':''
  const cars=Array.from({length:depth},(_,row)=>paths.map((p,i)=>({
    p,row,approach:i,id:p.id+'#'+(row+1),offset:bay[i]&&strip?2.65:0,
    d:-start(p)-row*6,v:0,ready:0,delay:1+(row+i)%2,cleared:false
  }))).flat()
  let owner=-1
  const events:{tick:number,kind:string,id:string}[]=[]
  const sample=(tick:number)=>cars.map((c,i)=>({
    ...location(c.p,c.d,c.offset),id:c.id,approach:c.approach,row:c.row,d:c.d,v:c.v,
    color:light(groups,c.p.id,tick),cleared:c.cleared,granted:i===owner
  }))
  const frames=[sample(0)]
  const hits=new Set<string>()
  const horizon=60*(groups.length*depth+1)
  for(let tick=0;!issue&&tick<horizon&&cars.some(c=>!c.cleared);tick++){
    const before=frames.at(-1)!
    if(owner<0){
      owner=cars.findIndex((c,i)=>{
        if(c.cleared||before[i]!.color!=='绿'||-c.d>visibility)return false
        if(cars.some(q=>q.approach===c.approach&&q.row<c.row&&!q.cleared))return false
        // Time to the stop line at 2 m/s² up to 4 m/s, plus reaction.
        const distance=-c.d-half+(c.offset ? .6 : 0)
        const seconds=distance<=4?Math.sqrt(distance):2+(distance-4)/4
        return tick%60+c.delay+Math.ceil(seconds/dt)<40
      })
      if(owner>=0)events.push({tick,kind:'授权',id:cars[owner]!.id})
    }
    const c=cars[owner]
    if(c&&++c.ready>c.delay){
      const v=Math.min(4,c.v+2*dt)
      const distance=(c.v+v)*dt/2
      // Account for lateral travel when leaving the pull-off.
      let delta=distance
      if(c.offset&&c.d<0)for(let n=0;n<3;n++){
        const step=gap(before[owner]!.point,location(c.p,c.d+delta,c.offset).point)
        if(step>0)delta*=distance/step
      }
      const d=c.d+delta
      if(c.d+half<=0&&d+half>0)events.push({tick,kind:before[owner]!.color,id:c.id})
      c.d=d;c.v=v
      if(d>=c.p.length+exit(c.p)){
        events.push({tick:tick+1,kind:'释放',id:c.id})
        c.cleared=true;owner=-1
      }
    }
    const after=sample(tick+1)
    for(let i=1;i<cars.length;i++)for(let j=0;j<i;j++){
      const key=i+'/'+j
      if(!before[i]!.cleared&&!before[j]!.cleared&&!hits.has(key)&&
        sweptContact(before[i]!,after[i]!,before[j]!,after[j]!)){
        hits.add(key);events.push({tick,kind:'接触',id:key})
      }
    }
    frames.push(after)
  }
  const completed=cars.every(c=>c.cleared)
  const reason=issue||(completed?'':cars.some(c=>!c.cleared&&-c.d>visibility)?'视距不足':'等待超时')
  return {frames,events,completed,reason,bay,setback}
}
