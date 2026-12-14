// Planar kinematic bicycle. Body origin is midway between the axles.
export const vehicle = Object.freeze({dt:.2, wheelbase:2.84, angle:.52, rate:.45, drive:1.8*.93, brake:4.6})
type Pose = {x:number,z:number,ang:number}
type State = Pose & {v:number,steer:number}
type Input = {target:number,angle:number,grade:number,direction:1|-1}
type Sample = {v:number,steer:number,p:Pose}
const {dt,wheelbase:L,angle,rate,drive,brake}=vehicle
const clamp=(x:number,lo:number,hi:number)=>Math.max(lo,Math.min(hi,x))
function shift(p:Pose,d:number):Pose{
  return {x:p.x+d*Math.cos(p.ang),z:p.z+d*Math.sin(p.ang),ang:p.ang}
}
function lateral(p:Pose,q:Pose){
  return (p.z-q.z)*Math.cos(q.ang)-(p.x-q.x)*Math.sin(q.ang)
}
export function integrate(s:State,u:Input,up:number=drive,down:number=brake){
  if(![s.x,s.z,s.ang,s.v,s.steer,u.target,u.angle,u.grade,up,down].every(Number.isFinite)
    ||s.v<0||u.target<0||Math.abs(s.steer)>angle||Math.abs(u.direction)!==1||up<=0||down<=0)
    throw Error('Invalid vehicle state or command')
  const steer=clamp(s.steer+clamp(u.angle-s.steer,-rate*dt,rate*dt),-angle,angle)
  const gravity=9.81*Math.sin(Math.atan(u.grade))
  const thrust=clamp((u.target-s.v)/dt+gravity,-down,up)
  const v=Math.max(0,s.v+(thrust-gravity)*dt)
  // Linear actuator and speed ramps, integrated at 20 ms midpoints.
  let rear=shift(s,-L/2)
  for(let i=0;i<10;i++){
    const f=(i+.5)/10
    const ds=u.direction*(s.v+(v-s.v)*f)*dt/10
    const turn=ds*Math.tan(s.steer+(steer-s.steer)*f)/L
    const mid=shift({...rear,ang:rear.ang+turn/2},ds)
    rear={...mid,ang:rear.ang+turn}
  }
  const state={...shift(rear,L/2),steer,v}
  const distance=(s.v+v)*dt/2
  // Mechanical work in joules, no rolling/aero losses or battery conversion.
  return {state,distance,work:1780*thrust*distance,rise:gravity*distance/9.81}
}

export const maneuvers=['直行','弯道','急停','坡道','变道','倒车'] as const
// Desired rear-axle heading vs positive distance travelled, independent of the actuator.
function heading(id:number,d:number){
  const phase=(start:number,length:number)=>clamp((d-start)/length,0,1)
  if(id===1)return Math.PI/4*(1-Math.cos(Math.PI*phase(8,40)))
  if(id===4)return .24*Math.sin(Math.PI*phase(10,30))**2
  if(id===5)return -.8*(1-Math.cos(Math.PI*phase(1,14)))/2
  return 0
}

export function vehicleTrial(id:number){
  if(!Number.isInteger(id)||!maneuvers[id])throw Error('Unknown maneuver')
  const direction=id===5?-1:1
  const cruise=[8,6,10,6,7,2][id]!
  const stop=[9,12,7,12,10,10][id]!
  const rear={x:0,z:0,ang:0}
  let state={...shift(rear,L/2),v:0,steer:0},station=0,work=0,rise=0
  const frames=[{state,ref:shift(rear,L/2),station,work,rise,error:0,grade:0,target:0,command:0}]
  for(let tick=0;tick<(stop+4)/dt;tick++){
    const target=tick*dt<stop?cruise:0
    const grade=id===3&&station>=6&&station<42?.08:0
    const back=shift(state,-L/2)
    const look=station+state.v*dt/2
    const curvature=(heading(id,look+.05)-heading(id,look-.05))/.1
    const yaw=rear.ang-state.ang
    const command=Math.atan(direction*L*curvature)+direction*.95*yaw-.17*lateral(back,rear)
    const output=integrate(state,{direction,grade,target,angle:command})
    state=output.state
    work+=output.work
    rise+=output.rise
    // Independent reference quadrature in distance, with no state projection.
    const n=Math.ceil(output.distance/.01)
    for(let k=0;k<n;k++){
      const a=heading(id,station+(k+.5)*output.distance/n)
      rear.x+=direction*output.distance/n*Math.cos(a)
      rear.z+=direction*output.distance/n*Math.sin(a)
    }
    station+=output.distance
    rear.ang=heading(id,station)
    const ref=shift(rear,L/2)
    frames.push({state,ref,station,work,rise,error:lateral(state,ref),grade,target,command})
  }
  const rms=Math.sqrt(frames.slice(1).reduce((sum,f)=>sum+f.error**2,0)/(frames.length-1))
  return {name:maneuvers[id],direction,frames,rms}
}

// Replay recorded speed and steering as commands. Never reset pose at road boundaries.
export function auditVehicle(samples:readonly Sample[],up:number=drive,down:number=brake){
  const start=samples[0]
  if(!start)throw Error('Missing initial pose')
  let state={...start.p,v:start.v,steer:start.steer},squares=0
  let follower=state,feedbackSquares=0,feedbackPeak=0,feedbackTick=0,feedbackDistance=0
  const issues:{tick:number,accel:number,slew:number}[]=[]
  let maxRate=0,maxAccel=0,maxBrake=0,peak=0,peakTick=0
  for(let tick=1;tick<samples.length;tick++){
    const a=samples[tick-1]!,b=samples[tick]!
    const accel=(b.v-a.v)/dt,slew=Math.abs(b.steer-a.steer)/dt
    if(accel>up+1e-6||accel< -down-1e-6||slew>rate+1e-6||Math.abs(b.steer)>angle+1e-6)
      issues.push({tick,accel,slew})
    maxRate=Math.max(maxRate,slew)
    maxAccel=Math.max(maxAccel,accel)
    maxBrake=Math.max(maxBrake,-accel)
    state=integrate(state,{direction:1,grade:0,target:b.v,angle:b.steer},up,down).state
    // Offline tracking of the original trajectory, no reference beyond the scored tick.
    const ex=a.p.x-follower.x,ez=a.p.z-follower.z
    const cs=Math.cos(a.p.ang),sn=Math.sin(a.p.ang)
    const target=clamp(b.v+.7*(ex*cs+ez*sn),0,10)
    const yaw=b.p.ang-follower.ang
    const v=follower.v,side=ez*cs-ex*sn
    // Dampen the turn while unwinding the rate-limited wheels.
    const command=1.4*Math.atan2(Math.sin(yaw),Math.cos(yaw))+.9*Math.atan2(side,2.8+.12*v)
      -.35*v*follower.steer*Math.abs(follower.steer)
    follower=integrate(follower,{direction:1,grade:0,target,angle:command},up,down).state
    const deviation=Math.abs(lateral(follower,b.p))
    feedbackSquares+=deviation**2
    feedbackDistance=Math.max(feedbackDistance,Math.hypot(follower.x-b.p.x,follower.z-b.p.z))
    if(deviation>feedbackPeak){feedbackPeak=deviation;feedbackTick=tick}
    const error=Math.abs(lateral(state,b.p))
    squares+=error**2
    if(error>peak){peak=error;peakTick=tick}
  }
  let stopDistance=0,stopTicks=0,tail=follower
  while(tail.v>1e-9&&stopTicks<200){
    const coast=integrate(tail,{direction:1,grade:0,target:0,angle:0},up,down)
    tail=coast.state
    stopDistance+=coast.distance
    stopTicks++
  }
  const feedback={stopDistance,stopTicks,rms:Math.sqrt(feedbackSquares/Math.max(1,samples.length-1)),peak:feedbackPeak,
    tick:feedbackTick,distance:feedbackDistance,endSpeed:follower.v}
  return {feedback,issues,maxRate,maxAccel,maxBrake,peak,peakTick,rms:Math.sqrt(squares/Math.max(1,samples.length-1)),end:state}
}

type Road={id:string,len:number,index:number,marks?:number[]}
type MapView={roads:Road[],drivingPoint:(edge:Road,d:number)=>Pose}
type Point=Pose & {arc:number,station:number,cap:number,bend:number}
type Motion={arc:number,p:Pose & {h:number},error:number,remaining?:number}
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x))

// Static lane geometry only. Keep the lookup table out of replay checkpoints.
export function laneFollower(map:MapView){
  const points:Point[]=[],starts:number[]=[]
  let station=0,arc=0
  for(const edge of map.roads){
    starts.push(station)
    const n=Math.ceil(edge.len/.25)
    if(!Number.isSafeInteger(n)||n<1)throw Error('Invalid road length')
    for(let i=points.length?1:0;i<=n;i++){
      const d=edge.len*i/n,q=map.drivingPoint(edge,d),last=points.at(-1)
      if(last)arc+=Math.hypot(q.x-last.x,q.z-last.z)
      if(!Number.isFinite(arc))throw Error('Invalid lane geometry')
      points.push({...q,station:station+d,arc,cap:10,bend:0})
    }
    station+=edge.len
  }
  const end=points.at(-1)!
  // Propagate the approach speed backwards in physical metres along the offset curve.
  for(let i=points.length-2;i>=0;i--){
    const p=points[i]!,q=points[i+1]!,ds=q.arc-p.arc
    const curvature=Math.abs(wrap(q.ang-p.ang))/Math.max(.01,ds)
    p.bend=Math.max(Math.min(1,curvature/.35),q.bend-ds/12)
    p.cap=Math.min(10,Math.sqrt(1.6/Math.max(.001,curvature)),Math.sqrt(q.cap**2+4*ds))
  }
  function index(value:number,key:'station'|'arc'){
    let a=0,b=points.length-1
    while(b-a>1){
      const m=(a+b)>>1
      if(points[m]![key]<=value)a=m
      else b=m
    }
    return a
  }
  function at(d:number,key:'station'|'arc'='arc'){
    const i=index(d,key),a=points[i]!,b=points[i+1]!
    const t=clamp((d-a[key])/(b[key]-a[key]||1),0,1)
    return {x:a.x+t*(b.x-a.x),z:a.z+t*(b.z-a.z),ang:a.ang+t*wrap(b.ang-a.ang),
      arc:a.arc+t*(b.arc-a.arc),station:a.station+t*(b.station-a.station),cap:a.cap,bend:a.bend}
  }
  function project(p:Pose,start:number,budget:number){
    let best=start,gap=Infinity
    const last=Math.min(end.arc,start+budget*1.5)
    for(let i=index(start,'arc');i<points.length-1&&points[i]!.arc<=last;i++){
      const a=points[i]!,b=points[i+1]!,ds=b.arc-a.arc
      if(ds<=0)continue
      const t=clamp(((p.x-a.x)*(b.x-a.x)+(p.z-a.z)*(b.z-a.z))/ds**2,
        Math.max(0,(start-a.arc)/ds),Math.min(1,(last-a.arc)/ds))
      const dist=Math.hypot(a.x+t*(b.x-a.x)-p.x,a.z+t*(b.z-a.z)-p.z)
      if(dist<gap){gap=dist;best=a.arc+t*ds}
    }
    // A folded connector may project backwards. Keep progress bounded by odometry.
    return at(Math.max(best,start+budget*.9))
  }
  // Only consider short exits where a tangent arc would leave no room to straighten.
  const radius=L/Math.tan(angle),bodyRadius=Math.hypot(radius,L/2)
  function terminalBend(){
    const marks=map.roads.flatMap(e=>e.marks?.slice(1).map(d=>starts[e.index]!+d)??[])
    if(marks.length<2)return
    const vertex=marks.at(-2)!,entry=vertex-(marks.at(-3)??0),exit=end.station-vertex
    if(entry<3*radius||exit>3*radius)return
    const before=at(vertex-entry/2,'station'),turn=wrap(end.ang-before.ang)
    if(Math.abs(turn)<Math.PI/2||Math.abs(turn)>5*Math.PI/6)return
    const side=Math.sign(turn),dy=side*lateral(end,before)-radius
    if(Math.abs(dy)>=bodyRadius)return
    const rotation=Math.asin(dy/bodyRadius)+Math.atan2(radius,L/2)
    if(rotation<Math.abs(turn)-.35||rotation>Math.abs(turn))return
    const lead=vertex-before.station-((end.x-before.x)*Math.cos(before.ang)+(end.z-before.z)*Math.sin(before.ang)
      -Math.sqrt(bodyRadius**2-dy**2)+L/2)
    if(lead<radius||lead+4>entry)return
    return {side,approach:end.arc-at(vertex-lead,'station').arc+8,speed:1.4,heading:before.ang}
  }
  const terminal=terminalBend()
  function circle(s:State,side:number){
    const rear=shift(s,-L/2)
    const x=end.x-rear.x+side*radius*Math.sin(s.ang),z=end.z-rear.z-side*radius*Math.cos(s.ang)
    const toGoal=side*wrap(Math.atan2(z,x)-s.ang+side*Math.atan2(radius,L/2))
    return {miss:Math.hypot(x,z)-bodyRadius,remaining:Math.max(0,toGoal*radius)}
  }
  // Shoot through the rate-limited ramp. Re-evaluate from the current pose each tick.
  function entryAngle(s:State,side:number,speed:number,heading:number,up:number,down:number){
    function miss(first:number){
      let trial=s
      for(let i=0;i<14;i++){
        trial=integrate(trial,{target:speed,angle:i?side*angle:first,grade:0,direction:1},up,down).state
        if(trial.steer===side*angle)break
      }
      return circle(trial,side).miss
    }
    let lo=clamp(side*wrap(heading-s.ang),-angle,angle),hi:number=angle
    if(miss(side*hi)<=0)return side*hi
    if(miss(side*lo)>=0)return side*lo
    for(let i=0;i<14;i++){
      const mid=(lo+hi)/2
      if(miss(side*mid)<0)lo=mid
      else hi=mid
    }
    return side*hi
  }
  function advance(m:Motion,v:number,steer:number,target:number,up:number,down:number,stop?:number,align=false){
    const here=at(m.arc),s={...m.p,v,steer}
    const reach=2.5+.12*v+4*here.bend
    const goal=at(m.arc+reach)
    const aim=shift(goal,m.arc+reach-goal.arc)
    const yaw=wrap(Math.atan2(aim.z-s.z,aim.x-s.x)-s.ang)
    const far=at(m.arc+11),near=at(m.arc+8)
    const turn=wrap(Math.atan2(far.z-near.z,far.x-near.x)-here.ang)
    let command=Math.abs(turn)>1.95&&here.bend>.12?Math.sign(turn)*.52:
      1.55*yaw-.47*v*steer*Math.abs(steer)
    const bend=align&&terminal&&end.arc-m.arc<terminal.approach-3?terminal:undefined
    if(bend)command=m.remaining!=null?bend.side*angle:entryAngle(s,bend.side,bend.speed,bend.heading,up,down)
    const gap=Math.max(0,Math.min(m.remaining??(end.arc-m.arc),stop==null?Infinity:at(stop,'station').arc-m.arc))
    // Require the trapezoidal step and the remaining braking path to fit.
    const b=down*.75,h=b*dt/2
    const cap=Math.max(0,Math.sqrt(Math.max(0,h*h+2*b*(gap-v*dt/2)))-h)
    const out=integrate(s,{direction:1,grade:0,angle:command,target:Math.min(target,cap)},up,down)
    const {x,z,ang}=out.state,p={x,z,ang,h:0}
    // In a tight bend the nearest point can stay on the approach even at the goal.
    // Once locked, map the remaining rotation monotonically to the remaining lane.
    const remaining=bend&&out.state.steer===bend.side*angle?circle(out.state,bend.side).remaining:undefined
    const ref=m.remaining!=null&&m.remaining>0&&remaining!=null
      ?at(m.arc+(end.arc-m.arc)*clamp(1-remaining/m.remaining,0,1))
      :out.distance?project(p,m.arc,out.distance):here
    const motion:Motion={arc:ref.arc,p,error:lateral(p,ref)}
    if(remaining!=null)motion.remaining=remaining
    return {motion,station:ref.station,
      distance:out.distance,steer:out.state.steer,v:out.state.v}
  }
  return {advance,starts,end:arc,at,terminal}
}

export {auditFootprint} from './footprint'
export {insideTurn,searchTurn,holdShifts,oppositeOverlap} from './envelope'

// Electrical estimate for the independent 1780 kg trial. Keep its trajectory immutable.
export function energyTrace(frames:ReturnType<typeof vehicleTrial>['frames']){
  let hillWh=0,flatWh=0,regenWh=0
  const battery=(j:number)=>((j<0?j*.62:j/.91)+1580*dt)/3600
  return frames.map((b,i)=>{
    if(i){
      const a=frames[i-1]!,speed=(a.state.v+b.state.v)/2
      const resistance=(1780*.011*9.81+.42*speed**2)*(b.station-a.station)
      const wheel=b.work-a.work+resistance
      hillWh+=battery(wheel)
      flatWh+=battery(wheel-1780*9.81*(b.rise-a.rise))
      regenWh+=Math.max(0,-wheel)*.62/3600
    }
    return {hillWh,flatWh,regenWh}
  })
}
