import {integrate,vehicle} from './vehicle'

type Pose={x:number,z:number,ang:number}
type State=Pose & {v:number,steer:number}
type Frame={p:Pose,v:number,steer?:number,id:string,d:number}
type Road={id:string,len:number,pts:number[][],marks:number[],sections:{width:number,one?:boolean,count?:number}[]}
type Strip=Pose & {len:number,half:number}
type Leg={direction:1|-1,steer:number,distance:number}
type Sample={state:State,direction:1|-1,distance:number,waiting?:boolean}
type Vec={x:number,z:number}
const wrap=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x))
const shift=(p:Pose,d:number):Pose=>({x:p.x+d*Math.cos(p.ang),z:p.z+d*Math.sin(p.ang),ang:p.ang})

// Each part outside any one face of A must be contained in B. Test its vertices,
// including new intersections on the edges, because a pair of rectangles is not convex.
export function insideTurn(p:Pose,width:number,a:Strip,b:Strip,margin:number){
  const c=Math.cos(p.ang),s=Math.sin(p.ang)
  const box:Vec[]=[]
  for(const i of [-1,1])for(const j of [-i,i]){
    box.push({x:p.x+2.25*i*c-j*width/2*s,z:p.z+2.25*i*s+j*width/2*c})
  }
  const ax=Math.cos(a.ang),az=Math.sin(a.ang),bx=Math.cos(b.ang),bz=Math.sin(b.ang)
  function inExit(q:Vec){
    const dx=q.x-b.x,dz=q.z-b.z,u=dx*bx+dz*bz
    return u>=margin&&u<=b.len-margin&&Math.abs(dz*bx-dx*bz)<=b.half-margin
  }
  const xs=box.map(q=>(q.x-a.x)*ax+(q.z-a.z)*az)
  const ys=box.map(q=>(q.z-a.z)*ax-(q.x-a.x)*az)
  for(const [values,bound,sign] of [[xs,margin,-1],[xs,a.len-margin,1],[ys,a.half-margin,1],[ys,margin-a.half,-1]] as const){
    for(let i=0;i<4;i++){
      const j=(i+1)%4,u=values[i]!-bound,v=values[j]!-bound
      const start=box[i]!,end=box[j]!
      if(u*sign>0&&!inExit(start))return false
      if((u*sign>0)!==(v*sign>0)){
        const f=u/(u-v)
        if(!inExit({x:start.x+f*(end.x-start.x),z:start.z+f*(end.z-start.z)}))return false
      }
    }
  }
  return true
}

// Insert stationary ticks in the old gear. Preserve the search result and odometer.
export function holdShifts(path:Sample[],ticks:number){
  if(!Number.isInteger(ticks)||ticks<0||ticks>10)throw Error('Invalid shift delay')
  const result:Sample[]=[]
  for(const frame of path){
    const prev=result.at(-1)
    if(prev&&prev.direction!==frame.direction){
      if(prev.state.v!==0)throw Error('Shift while moving')
      for(let i=0;i<ticks;i++)result.push({...prev,waiting:true})
    }
    result.push(frame)
  }
  return result
}

// Test all four separating axes against the finite left half of the exit.
// Includes the area shared with the entrance. No right of way is inferred.
export function oppositeOverlap(p:Pose,width:number,exit:Strip){
  const c=Math.cos(exit.ang),s=Math.sin(exit.ang),l=exit.len/2,w=exit.half/2
  const dx=p.x-(exit.x+l*c+w*s),dz=p.z-(exit.z+l*s-w*c)
  return [p.ang,p.ang+Math.PI/2,exit.ang,exit.ang+Math.PI/2].every(angle=>{
    const radius=(yaw:number,a:number,b:number)=>Math.abs(Math.cos(yaw-angle))*a+Math.abs(Math.sin(yaw-angle))*b
    return Math.abs(dx*Math.cos(angle)+dz*Math.sin(angle))<=radius(p.ang,2.25,width/2)+radius(exit.ang,l,w)
  })
}

// Independent manoeuvre only. No vehicle, reservation or clock is mutated.
export function searchTurn(roads:Road[],frames:Frame[],goal:Pose,width:number,up:number,down:number,
  alignCenter=false,allowReverse=true){
  const {wheelbase:L,angle,dt}=vehicle,R=L/Math.tan(angle)
  if(![width,up,down,goal.x,goal.z,goal.ang].every(Number.isFinite)||width<=0||up<.1||down<.1)
    throw Error('Invalid turn inputs')
  const strips=roads.flatMap(e=>e.sections.map((q,j)=>{
    const [x,z]=e.pts[j]!,end=e.pts[j+1]!
    return {id:e.id,from:e.marks[j]!,x:x!,z:z!,ang:Math.atan2(end[1]!-z!,end[0]!-x!),
      divided:q.one===false&&(q.count??0)>1,half:q.width/2,len:e.marks[j+1]!-e.marks[j]!}
  }))
  const entry=strips.at(-2),exit=strips.at(-1)
  if(!entry||!exit||entry.len<15||exit.len<5||exit.len>3*R||
     Math.abs(wrap(exit.ang-entry.ang))<Math.PI/2||Math.abs(wrap(exit.ang-entry.ang))>5*Math.PI/6)return
  const tick=frames.findIndex(f=>f.id===entry.id&&f.d>=entry.from+entry.len-Math.min(18,entry.len-2.6))
  const first=frames[tick]
  if(!first||first.d>=entry.from+entry.len||first.v>6)return
  if(![first.p.x,first.p.z,first.p.ang,first.v,first.steer??0,entry.half,exit.half].every(Number.isFinite)||
    first.v<0||entry.half<=0||exit.half<=0)throw Error('Invalid approach')
  const target=shift(goal,alignCenter?0:-2.35)
  // The comparison with the original centre target permits end overhang only.
  const boundary={...exit,len:exit.len+(alignCenter?2.35:0)}
  const stats={forward:0,reverse:0,length:0,road:0,pose:0,accepted:0}
  let best:{frames:Sample[],gap:number,yaw:number,reversed:number,cost:number,entrySteer:number}|undefined
  const rearGoal=shift(target,-L/2)
  function step(list:Sample[],targetSpeed:number,steer:number,direction:1|-1){
    const last=list.at(-1)!
    const result=integrate(last.state,{target:targetSpeed,direction,angle:steer,grade:0},up,down)
    list.push({state:result.state,direction,distance:last.distance+result.distance})
  }
  function execute(list:Sample[],leg:Leg){
    const {direction,steer,distance}=leg
    // Move the wheels at rest. A trapezoidal speed sequence integrates exactly to the leg length.
    while(Math.abs(list.at(-1)!.state.steer-steer)>1e-9)step(list,0,steer,direction)
    if(distance<1e-8)return
    let n=2
    const speed=(i:number)=>Math.min(1.2,i*dt*up,(n-i)*dt*down)
    let sum=0
    while(true){
      sum=0
      for(let i=1;i<n;i++)sum+=speed(i)*dt
      if(sum>=distance)break
      n++
    }
    for(let i=1;i<=n;i++)step(list,speed(i)*distance/sum,steer,direction)
    // Always reserve one settling tick in the old gear. Roundoff in the last
    // subtraction must not change the gear-change time across JS engines.
    step(list,0,steer,direction)
    if(list.at(-1)!.state.v!==0)throw Error('Incomplete braking')
  }
  function sweep(list:Sample[]){
    // Interpolate as in auditFootprint. Bound the motion of every point up to
    // the nearest sample by translation plus body radius times angle change.
    for(let i=1;i<list.length;i++){
      const a=list[i-1]!.state,b=list[i]!.state
      const dx=b.x-a.x,dz=b.z-a.z,da=wrap(b.ang-a.ang)
      const travel=Math.hypot(dx,dz)+Math.hypot(width/2,2.25)*Math.abs(da)
      if(!travel)continue
      const n=Math.ceil(travel/.1)
      for(let k=0;k<=n;k++){
        const f=k/n
        if(!insideTurn({x:a.x+f*dx,z:a.z+f*dz,ang:a.ang+f*da},width,entry!,boundary,travel/(2*n)))return false
      }
    }
    return true
  }
  for(const entrySteer of [0,-.045,.045,-.09,.09]){
    const prefix:Sample[]=[{state:{...first.p,v:first.v,steer:first.steer??0},direction:1,distance:0}]
    while(prefix.at(-1)!.state.v>0)step(prefix,0,entrySteer,1)
    const start=shift(prefix.at(-1)!.state,-L/2)
    const delta=wrap(goal.ang-start.ang),side=Math.sign(delta)
    const ax=Math.cos(start.ang),az=Math.sin(start.ang),bx=Math.cos(goal.ang),bz=Math.sin(goal.ang)
    const det=ax*bz-az*bx
    if(Math.abs(det)<.1)continue
    function attempt(turns:number[]){
      if(turns.length===1)stats.forward++
      else stats.reverse++
      let x=start.x,z=start.z,t=start.ang
      const legs:Leg[]=[]
      for(const [j,turn] of turns.entries()){
        const direction=j===1?-1:1
        const radius=R*direction*side
        x+=radius*(Math.sin(t+turn)-Math.sin(t))
        z+=radius*(Math.cos(t)-Math.cos(t+turn))
        t+=turn
        legs.push({direction,steer:angle*direction*side,distance:R*Math.abs(turn)})
      }
      // Solve entry and exit straight lengths in the two heading bases.
      const dx=rearGoal.x-x,dz=rearGoal.z-z
      const before=(dx*bz-dz*bx)/det,after=(ax*dz-az*dx)/det
      if(!Number.isFinite(before+after)||before<0||after<0||before>25||before>entry!.len||after>exit!.len){stats.length++;return}
      legs.unshift({direction:1,steer:0,distance:before})
      legs.push({direction:1,steer:0,distance:after})
      const list=prefix.slice()
      for(const leg of legs)execute(list,leg)
      const end=list.at(-1)!,s=end.state
      const gap=Math.hypot(s.x-target.x,s.z-target.z),yaw=Math.abs(wrap(s.ang-target.ang))
      if(gap>=.08||yaw>Math.PI/180||s.v>1e-8||Math.abs(s.steer)>1e-8){stats.pose++;return}
      if(!sweep(list)){stats.road++;return}
      stats.accepted++
      const reversed=turns.length===1?0:legs[2]!.distance
      const cost=end.distance+2*reversed+Math.abs(entrySteer)
      if(!best||cost<best.cost)best={frames:list,gap,yaw,reversed,cost,entrySteer}
    }
    attempt([delta])
    if(allowReverse)for(let i=1;i<16;i++)for(let j=1;j<16-i;j++){
      attempt([delta*i/16,delta*j/16,delta*(16-i-j)/16])
    }
  }
  return {tick,stats,best,entry,exit,target,goal,width,alignCenter}
}
