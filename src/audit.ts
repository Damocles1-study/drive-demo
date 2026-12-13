// Independent scoring. All poses are in one simulation's east/south frame.
// A rotating rectangle may touch between disjoint endpoint samples.
type Box={x:number,z:number,h:number,ang:number,l:number,w:number}
type Actor={id:string,type:string,x:number,pz:number,y:number,ang:number}
type Frame={p:{x:number,z:number,h:number,ang:number},actors:Actor[],cfg:{body:string},mode:string}
type Entity=Box & {id:string,type:string}
const delta=(a:number,b:number)=>Math.atan2(Math.sin(b-a),Math.cos(b-a))
const distance=(a:Box,b:Box)=>Math.hypot(a.x-b.x,a.z-b.z)
const radius=(a:Box)=>Math.hypot(a.l,a.w)

// Positive separation on any fixed axis excludes overlap. Use the largest
// separating gap as a lower bound on the motion needed to reach contact.
function gap(a:Box,b:Box){
  let result=Math.abs(a.h-b.h)-1.8
  for(const angle of [a.ang,b.ang,a.ang+Math.PI/2,b.ang+Math.PI/2]){
    const reach=(q:Box)=>q.l*Math.abs(Math.cos(angle-q.ang))+q.w*Math.abs(Math.sin(angle-q.ang))
    const d=(a.x-b.x)*Math.cos(angle)+(a.z-b.z)*Math.sin(angle)
    result=Math.max(result,Math.abs(d)-reach(a)-reach(b))
  }
  return result
}

export function sweep(a:Box,b:Box,c:Box,d:Box){
  const reach=radius(a)+radius(c)
  if(distance(a,c)>reach+distance(a,b)+distance(c,d))return 'clear'
  if(gap(a,c)<=0||gap(b,d)<=0)return 'endpoint'
  const r=delta(a.ang,b.ang),s=delta(c.ang,d.ang)
  // For fixed headings, intersect the exact time intervals of the four
  // separating axes and the height slab. This also handles parallel grazes.
  if(!r&&!s){
    let lo=0,hi=1
    function clip(start:number,end:number,span:number){
      if(start===end)return Math.abs(start)<=span
      const u=(-span-start)/(end-start),v=(span-start)/(end-start)
      lo=Math.max(lo,Math.min(u,v))
      hi=Math.min(hi,Math.max(u,v))
      return lo<=hi
    }
    if(!clip(a.h-c.h,b.h-d.h,1.8))return 'clear'
    for(const angle of [a.ang,c.ang,a.ang+Math.PI/2,c.ang+Math.PI/2]){
      const along=(p:Box,q:Box)=>(p.x-q.x)*Math.cos(angle)+(p.z-q.z)*Math.sin(angle)
      const extent=(q:Box)=>q.l*Math.abs(Math.cos(angle-q.ang))+q.w*Math.abs(Math.sin(angle-q.ang))
      if(!clip(along(a,c),along(b,d),extent(a)+extent(c)))return 'clear'
    }
    return 'between'
  }
  const speed=Math.max(Math.abs((a.h-b.h)-(c.h-d.h)),
    Math.hypot((a.x-b.x)-(c.x-d.x),(a.z-b.z)-(c.z-d.z))+Math.abs(r)*radius(a)+Math.abs(s)*radius(c))
  function at(p:Box,q:Box,yaw:number,t:number){
    return {x:p.x+(q.x-p.x)*t,z:p.z+(q.z-p.z)*t,h:p.h+(q.h-p.h)*t,ang:p.ang+yaw*t,l:p.l,w:p.w}
  }
  function check(t:number,half:number):'clear'|'between'|'uncertain'{
    const g=gap(at(a,b,r,t),at(c,d,s,t))
    if(g<=0)return 'between'
    if(g>speed*half)return 'clear'
    if(half<=1/2048)return 'uncertain'
    const left=check(t-half/2,half/2)
    if(left==='between')return left
    const right=check(t+half/2,half/2)
    return right==='clear'?left:right
  }
  return check(.5,.5)
}

type Finding={tick:number,ids:string[],types:string[],kind:'endpoint'|'between'|'uncertain',jump:boolean}
export function createAudit(sizes:Record<string,number[]>){
  let previous=new Map<string,Entity>()
  const found=new Map<string,Finding>(),unknown=new Set<string>()
  const guards:number[]=[],appearances:number[]=[],jumps:{tick:number,id:string,metres:number}[]=[]
  let frames=0,pairs=0,steps=0
  function add(f:Frame){
    const tick=frames++,now=new Map<string,Entity>()
    const ego={...f.p,l:2.25,w:f.cfg.body==='suv'?1.025:.96,id:'自车',type:'ego'}
    now.set(ego.id,ego)
    for(const a of f.actors){
      const size=sizes[a.type]
      if(!size){unknown.add(a.type);continue}
      if(now.has(a.id))throw Error('Duplicate actor '+a.id)
      now.set(a.id,{id:a.id,type:a.type,x:a.x,z:a.pz,h:a.y,ang:a.ang,l:size[0]!/2,w:size[1]!/2})
    }
    if(f.mode==='近场占用停车'||f.mode==='近场占用制动')guards.push(tick)
    if(f.mode==='近距出现保护')appearances.push(tick)
    const moved=new Set<string>()
    for(const q of now.values()){
      if(![q.x,q.z,q.h,q.ang,q.l,q.w].every(Number.isFinite))throw Error('Invalid pose '+q.id)
      const p=previous.get(q.id)
      if(!p||p.type!==q.type)continue
      const metres=distance(p,q)
      if(metres>2.05){jumps.push({tick,id:q.id,metres});moved.add(q.id)}
    }
    // Bound each swept box by its centre segment expanded by an
    // orientation-independent radius. Keep pair and step counts unchanged.
    const bounds=Array.from(now.values(),q=>{
      const old=previous.get(q.id),p=old?.type===q.type?old:q,r=radius(q)
      return {q,old,x0:Math.min(p.x,q.x)-r,x1:Math.max(p.x,q.x)+r,
        z0:Math.min(p.z,q.z)-r,z1:Math.max(p.z,q.z)+r}
    })
    for(const left of bounds)for(const right of bounds){
      const {q:b,old:a}=left,{q:d,old:c}=right
      if(d===b)break
      pairs++
      const adjacent=a&&c&&a.type===b.type&&c.type===d.type
      if(adjacent)steps++
      if(left.x1+1e-8<right.x0||right.x1+1e-8<left.x0||
         left.z1+1e-8<right.z0||right.z1+1e-8<left.z0)continue
      let kind:ReturnType<typeof sweep>
      if(adjacent){
        kind=sweep(a,b,c,d)
      }else kind=distance(b,d)<=radius(b)+radius(d)&&gap(b,d)<=0?'endpoint':'clear'
      if(kind==='clear')continue
      const row=b.id<d.id?[b,d]:[d,b],ids=row.map(q=>q.id),types=row.map(q=>q.type)
      const key=JSON.stringify(ids)
      const prior=found.get(key)
      if(!prior||prior.kind==='uncertain'&&kind!=='uncertain'){
        found.set(key,{tick,ids,types,kind,jump:moved.has(b.id)||moved.has(d.id)})
      }
    }
    previous=now
  }
  function report(){
    return {frames,pairs,steps,guards,appearances,jumps,unknown:[...unknown],findings:[...found.values()].sort((a,b)=>a.tick-b.tick)}
  }
  return {add,report}
}
