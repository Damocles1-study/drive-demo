// Local east/south metres. The envelope is a disc swept along a polyline.
// Neither this traffic experiment nor its clock is an input to Trip.
export type Point = readonly [number,number]
export interface Arm {
  key:string, angle:number, lanes:string[], length:number, width:number, offset:number
}
const radius=1
const dist=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1])
export function shift(p:Point,angle:number,d:number,lateral=0):Point {
  const c=Math.cos(angle),s=Math.sin(angle)
  return [p[0]+c*d-s*lateral,p[1]+s*d+c*lateral]
}
export function curve(start:Point,end:Point,inAngle:number,outAngle:number,reach:number){
  const u=shift(start,inAngle,reach*.6),v=shift(end,outAngle,-reach*.6)
  const points:Point[]=[start],marks=[0]
  for(let k=1;k<=32;k++){
    const t=k/32,w=1-t
    const blend=(m:0|1)=>w**3*start[m]+3*w*w*t*u[m]+3*w*t*t*v[m]+t**3*end[m]
    const p:Point=[blend(0),blend(1)]
    marks.push(marks[k-1]!+dist(points[k-1]!,p))
    points.push(p)
  }
  return {points,marks,length:marks.at(-1)!}
}
function path(center:Point,reach:number,a:Arm,b:Arm,i:number,j:number) {
  const start=shift(center,a.angle,-reach,a.offset+i*a.width)
  const end=shift(center,b.angle,reach,b.offset+j*b.width)
  const from=a.lanes[i]!,to=b.lanes[j]!
  return {id:from+'>'+to,from,to,entry:a.key,exit:b.key,...curve(start,end,a.angle,b.angle,reach),
    entryLength:a.length,exitLength:b.length,entryWidth:a.width,exitWidth:b.width,
    inAngle:a.angle,outAngle:b.angle,short:a.length<reach||b.length<reach,
    line:[shift(start,a.angle,0,-a.width/2),shift(start,a.angle,0,a.width/2)]}
}
export type Path=ReturnType<typeof path>

function near(p:Point,a:Point,b:Point){
  const x=b[0]-a[0],y=b[1]-a[1]
  const t=Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
  return (a[0]+x*t-p[0])**2+(a[1]+y*t-p[1])**2<=(2*radius)**2
}
function side(a:Point,b:Point,p:Point){
  return (b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])
}
export function overlaps(a:Point,b:Point,c:Point,d:Point) {
  return (side(a,b,c)*side(a,b,d)<0&&side(c,d,a)*side(c,d,b)<0)||
    near(a,c,d)||near(b,c,d)||near(c,a,b)||near(d,a,b)
}
// Conservative station intervals on both paths, including shared starts and merges.
function zone(a:Path,b:Path){
  let lo=Infinity,hi=0,left=Infinity,right=0
  for(let i=1;i<a.points.length;i++)for(let j=1;j<b.points.length;j++){
    if(!overlaps(a.points[i-1]!,a.points[i]!,b.points[j-1]!,b.points[j]!))continue
    lo=Math.min(lo,i-1); hi=i
    left=Math.min(left,j-1); right=Math.max(right,j)
  }
  if(!hi)return
  return {a:a.id,b:b.id,first:[lo,hi],second:[left,right]}
}
type Conflict=NonNullable<ReturnType<typeof zone>>
export function checkPhases(paths:Path[],zones:Conflict[],phases:string[][]){
  const index=new Map<string,number>()
  const issues:string[]=[]
  for(const [n,group] of phases.entries())for(const id of group){
    if(!paths.some(p=>p.id===id))issues.push('unknown '+id)
    if(index.has(id))issues.push('duplicate '+id)
    index.set(id,n)
  }
  for(const p of paths)if(!index.has(p.id))issues.push('missing '+p.id)
  for(const {a,b} of zones)if(index.has(a)&&index.get(a)===index.get(b))issues.push('conflict '+a+' '+b)
  return issues
}

export function buildIntersection(center:Point,incoming:Arm[],outgoing:Arm[],
  links:Map<string,{next:string[]}>,signal:boolean) {
  const reach=Math.max(...[...incoming,...outgoing].map(a=>a.offset+(a.lanes.length-.5)*a.width))+4
  const paths:Path[]=[],zones:Conflict[]=[],phases:string[][]=[]
  for(const a of incoming)for(const b of outgoing){
    // No U-turns in this experiment. This is not a legal restriction.
    if(Math.cos(a.angle-b.angle)<Math.cos(150*Math.PI/180))continue
    a.lanes.forEach((from,i)=>b.lanes.forEach((to,j)=>{
      if(links.get(from)!.next.includes(to))paths.push(path(center,reach,a,b,i,j))
    }))
  }
  for(const [i,p] of paths.entries()){
    const blocked=new Set<string>()
    for(let j=0;j<i;j++){
      const q=paths[j]!,z=zone(q,p)
      if(z){zones.push(z);blocked.add(q.id)}
    }
    const group=phases.find(g=>g.every(id=>!blocked.has(id)))
    if(group)group.push(p.id)
    else phases.push([p.id])
  }
  return {center,reach,signal,paths,zones,phases}
}
export type Intersection=ReturnType<typeof buildIntersection>
export function light(groups:string[][],id:string,tick:number){
  if(!Number.isSafeInteger(tick)||tick<0)throw Error('Invalid signal tick')
  const phase=Math.floor(tick/60)%groups.length
  if(!groups[phase]?.includes(id))return '红'
  return tick%60<40?'绿':tick%60<50?'黄':'红'
}
export function position(p:Path,d:number):Point {
  if(d<=0)return shift(p.points[0]!,p.inAngle,d)
  if(d>=p.length)return shift(p.points.at(-1)!,p.outAngle,d-p.length)
  const i=p.marks.findIndex(s=>s>=d),lo=p.marks[i-1]!
  const t=(d-lo)/(p.marks[i]!-lo),a=p.points[i-1]!,b=p.points[i]!
  return [a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
}
// Closest approach in a single synchronous, linearly interpolated step.
export function contact(a:Point,b:Point,c:Point,d:Point) {
  return near([0,0],[a[0]-c[0],a[1]-c[1]],[b[0]-d[0],b[1]-d[1]])
}
export function crossing(before:number,after:number,color:string){
  return before+radius<=0&&after+radius>0 ? color : null
}
export function trial(model:Intersection,ids:string[],groups=model.phases,guard=false){
  const cars=ids.map((id,i)=>{
    const p=model.paths.find(x=>x.id===id)
    if(!p)throw Error('Unknown path')
    return {p,d:-1.5,v:0,delay:i%2+1,seen:0,cleared:false}
  })
  if(new Set(cars.map(c=>c.p.entry)).size!==cars.length)throw Error('Repeated approach')
  const sample=(tick:number)=>cars.map(({p,d,v,cleared})=>({
    id:p.id,d,v,point:position(p,d),color:light(groups,p.id,tick),cleared
  }))
  const frames=[sample(0)],events:{tick:number,kind:string,id:string}[]=[]
  const pairs=new Set<string>()
  for(let tick=0;tick<60*(groups.length+1)&&cars.some(c=>!c.cleared);tick++){
    const prev=frames.at(-1)!
    for(const [i,c] of cars.entries()){
      if(c.cleared)continue
      const color=prev[i]!.color
      // Optional ground-truth experiment. Withhold departure if a stationary
      // neighbour occupies the swept exit. A deadlock counts as unfinished.
      const blocked=guard&&c.v===0&&color==='绿'&&prev.some((q,j)=>
        j!==i&&!q.cleared&&q.v===0&&(
          c.p.points.some((b,k)=>k>0&&near(q.point,c.p.points[k-1]!,b))||
          near(q.point,c.p.points.at(-1)!,position(c.p,c.p.length+2))))
      c.seen=color==='绿'&&!blocked?c.seen+1:0
      // Independent reaction delay, then bounded acceleration. Finish once committed.
      if(c.d>-radius||c.seen>c.delay)c.v=Math.min(5,c.v+.4)
      else c.v=Math.max(0,c.v-.8)
      const d=c.d+(prev[i]!.v+c.v)*.1
      const pass=crossing(c.d,d,color)
      if(pass)events.push({tick,kind:pass,id:c.p.id})
      c.d=d
      if(d>c.p.length+radius)c.cleared=true
    }
    const next=sample(tick+1)
    for(let i=0;i<cars.length;i++)for(let j=0;j<i;j++){
      const id=i+'/'+j
      if(prev[i]!.cleared||prev[j]!.cleared||pairs.has(id))continue
      if(contact(prev[i]!.point,next[i]!.point,prev[j]!.point,next[j]!.point)){
        events.push({tick,kind:'接触',id});pairs.add(id)
      }
    }
    frames.push(next)
  }
  return {frames,events,completed:cars.every(c=>c.cleared)}
}

// Compare the first connected lane on the route with a conflicting approach.
// Prefer a crossing over a merge. Rotate the cycle so the route starts first.
export function compare(model:Intersection,id:string){
  const p=model.paths.find(q=>q.id===id)
  if(!p)return
  const conflicts=model.zones.filter(z=>z.a===id||z.b===id)
  const others=conflicts.map(z=>model.paths.find(q=>q.id===(z.a===id?z.b:z.a))!)
    .filter(q=>q.entry!==p.entry)
  const other=others.find(q=>q.exit!==p.exit)??others[0]
  const ids=other?[id,other.id]:[id]
  const start=model.phases.findIndex(g=>g.includes(id))
  const phases=model.phases.slice(start).concat(model.phases.slice(0,start))
  return {ids,phases,conflicts:others.length,separate:trial(model,ids,phases),guarded:trial(model,ids,phases,true),together:trial(model,ids,[ids])}
}
