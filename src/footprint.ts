// Read-only comparison with the finite route and the rendered stop bars.
type Pose={x:number,z:number,ang:number}
type Road={id:string,index:number,len:number,marks:number[],pts:number[][],
  sections:{width:number,one:boolean,count:number}[]}
type Frame={p:Pose,id:string,d:number,t:number}
type Signal={edge:Road,d:number,offset:number}
type Witness={tick:number,k:number,x:number,z:number,along:number,side:number}
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a))

export function auditFootprint(roads:Road[],signals:Signal[],phase:(t:number,offset:number)=>{color:string},
  frames:Frame[],width=1.92){
  const starts=new Map<string,number>()
  let length=0
  const strips=roads.flatMap(e=>{
    starts.set(e.id,length)
    const start=length
    length+=e.len
    return e.sections.map((section,i)=>{
      const a=e.pts[i]!,b=e.pts[i+1]!,dx=b[0]!-a[0]!,dz=b[1]!-a[1]!,len=Math.hypot(dx,dz)
      if(!len||!Number.isFinite(section.width)||section.width<=0)throw Error('Invalid route strip')
      return {x:a[0]!,z:a[1]!,c:dx/len,s:dz/len,len,r:section.width/2,start:start+e.marks[i]!}
    })
  })
  if(!strips.length||!frames.length)throw Error('Missing route or poses')
  const bars=signals.map(({edge,d,offset},id)=>{
    const section=edge.sections.findIndex((_,i)=>d<=edge.marks[i+1]!)
    const road=edge.sections[section]!,span=road.one||road.count===1?road.width:road.width/2
    const start=starts.get(edge.id)!,station=start+d
    const strip=strips.find(q=>q.start===start+edge.marks[section]!)!
    const {c,s}=strip
    return {id,offset,station,c,s,x:strip.x+c*(station-strip.start),z:strip.z+s*(station-strip.start),
      min:road.width/2-span+.08,max:road.width/2-.08}
  })
  const crossings:{id:number,tick:number,k:number,side:number,color:string}[]=[]
  const seen=new Set<number>()
  let first:Witness|undefined,firstEnd:Witness|undefined,outside=0,caps=0,peak=0,peakTick=0
  let low=0,high=0,priorStation=0
  function covered(x:number,z:number){
    for(let j=low;j<=high;j++){
      const q=strips[j]!,dx=x-q.x,dz=z-q.z,d=dx*q.c+dz*q.s
      if(d>=0&&d<=q.len&&Math.abs(dz*q.c-dx*q.s)<=q.r)return true
      const prev=strips[j-1]
      if(prev&&dx*dx+dz*dz<=Math.min(q.r,prev.r)**2&&
        Math.hypot(prev.x+prev.len*prev.c-q.x,prev.z+prev.len*prev.s-q.z)<.05)return true
    }
    return false
  }
  const start=strips[0]!,end=strips.at(-1)!
  function beyond(q:typeof start,x:number,z:number,atStart:boolean){
    const dx=x-q.x,dz=z-q.z,d=dx*q.c+dz*q.s
    return (atStart?d<0:d>q.len)&&Math.abs(dz*q.c-dx*q.s)<=q.r
  }
  const corners=[-width/2,width/2]
  const prevFront:{x:number,z:number}[]=[]
  for(const [tick,frame] of frames.entries()){
    const a=frames[tick-1]?.p??frame.p,b=frame.p,station=starts.get(frame.id)!+frame.d
    if(![station,frame.t,b.x,b.z,b.ang].every(Number.isFinite)||station<priorStation-1e-6)
      throw Error('Expected finite forward samples')
    while(low<strips.length-1&&strips[low]!.start+strips[low]!.len<priorStation-40)low++
    while(high<strips.length-1&&strips[high+1]!.start<=station+40)high++
    const active=bars.filter(q=>q.station>=priorStation-40&&q.station<=station+40)
    let off=false,cap=false
    for(let k=tick?1:0;k<= (tick?4:0);k++){
      const t=k/4,ang=a.ang+t*wrap(b.ang-a.ang),c=Math.cos(ang),s=Math.sin(ang)
      const px=a.x+(b.x-a.x)*t,pz=a.z+(b.z-a.z)*t
      for(const along of [-2.25,0,2.25])for(const side of [corners[0]!,0,corners[1]!]){
        const x=px+c*along-s*side,z=pz+s*along+c*side
        if(!covered(x,z)){
          if(beyond(start,x,z,true)||beyond(end,x,z,false)){
            firstEnd??={tick,k,x,z,along,side}
            cap=true
          }else{
            first??={tick,k,x,z,along,side}
            off=true
          }
        }
        if(along!==2.25||!side)continue
        const index=side>0?1:0,p=prevFront[index]
        if(p)for(const bar of active){
          const u=(p.x-bar.x)*bar.c+(p.z-bar.z)*bar.s,v=(x-bar.x)*bar.c+(z-bar.z)*bar.s
          if(u>=0||v<0)continue
          const f=-u/(v-u)
          const lateral=(p.z+f*(z-p.z)-bar.z)*bar.c-(p.x+f*(x-p.x)-bar.x)*bar.s
          if(lateral<bar.min||lateral>bar.max)continue
          crossings.push({id:bar.id,tick,k,side,color:phase(frame.t,bar.offset).color})
          seen.add(bar.id)
        }
        prevFront[index]={x,z}
      }
    }
    if(off)outside++
    if(cap)caps++
    priorStation=station
    // Independent distance to the closest finite route centreline, not the offset driving lane.
    let distance=Infinity
    for(let j=low;j<=high;j++){
      const q=strips[j]!,dx=b.x-q.x,dz=b.z-q.z,d=Math.min(q.len,Math.max(0,dx*q.c+dz*q.s))
      distance=Math.min(distance,Math.hypot(dx-d*q.c,dz-d*q.s))
    }
    if(distance>peak){peak=distance;peakTick=tick}
  }
  return {outside,caps,first:first??null,firstEnd:firstEnd??null,peak,peakTick,
    lines:seen.size,missed:bars.filter(q=>!seen.has(q.id)).map(q=>q.id),corners:crossings.length,
    red:crossings.filter(q=>q.color==='红'),yellow:crossings.filter(q=>q.color==='黄')}
}
