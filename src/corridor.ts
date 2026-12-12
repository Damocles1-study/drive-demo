import {curve,shift,type Path,type Point} from './conflicts'

type Trace={points:Point[],ids:string[],reason:string,width:number,offset:number}
export type Search=(lane:string,entry:boolean)=>Trace
const angle=(a:Point,b:Point)=>Math.atan2(b[1]-a[1],b[0]-a[0])
const length=(a:Point,b:Point)=>Math.hypot(b[1]-a[1],b[0]-a[0])

// The reference polyline points out from the junction on both arms.
// Intersect adjacent parallel offsets to keep the lane continuous at bends.
function band(trace:Trace){
  const {points,offset,width}=trace
  const angles=points.slice(1).map((b,i)=>angle(points[i]!,b))
  const lane=points.map((q,i)=>{
    const a=angles[i-1]??angles[0]!,b=angles[i]??a
    const half=Math.atan2(Math.sin(b-a),Math.cos(b-a))/2
    return shift(q,a+half,0,offset/Math.cos(half))
  })
  const marks=[0]
  for(let i=1;i<lane.length;i++){
    const a=lane[i-1]!,b=lane[i]!,d=length(a,b)
    if(d<.01||Math.cos(angle(a,b)-angles[i-1]!)<.99){
      trace.reason='车道折返'
      lane.length=i
      break
    }
    marks.push(marks[i-1]!+d)
  }
  const size=marks.at(-1)!
  function at(s:number){
    const i=marks.findIndex((m,j)=>j>0&&m>=s)
    const k=i<0?Math.max(0,marks.length-2):i-1
    return {point:shift(lane[k]!,angles[k]!,s-marks[k]!),angle:angles[k]!}
  }
  // Finite road strips with rounded internal joins. The terminating end is
  // flat. A synthetic pull-off only widens the waiting side of this arm.
  let station=0
  const strips=angles.slice(0,lane.length-1).map((a,i)=>{
    const p=points[i]!,d=length(p,points[i+1]!),c=Math.cos(a),s=Math.sin(a)
    const start=station
    station+=d
    return (q:Point,bayStart:number)=>{
      const x=q[0]-p[0],y=q[1]-p[1],u=c*x+s*y,v=c*y-s*x
      if(u>d)return false
      const w=start+u>=bayStart&&v<0?Math.max(width/2,2.65+1.25):width/2
      return v*v+Math.min(0,u)**2<=w*w
    }
  })
  return {...trace,at,size,contains:(q:Point,bayStart:number)=>strips.some(test=>test(q,bayStart))}
}
export function follow(p:Path,reach:number,search:Search){
  const entry=band(search(p.from,true)),exit=band(search(p.to,false))
  const incoming=entry.at(reach),outgoing=exit.at(reach)
  const inAngle=incoming.angle+Math.PI,outAngle=outgoing.angle
  const start=incoming.point,end=outgoing.point
  const path={...p,...curve(start,end,inAngle,outAngle,reach),inAngle,outAngle,
    line:[shift(start,inAngle,0,-p.entryWidth/2),shift(start,inAngle,0,p.entryWidth/2)],
    entryLength:entry.size,exitLength:exit.size}
  return {path,entry,exit}
}
export type Corridor=ReturnType<typeof follow>
