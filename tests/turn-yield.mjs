// Replace only the remaining part of one constant-steer leg. Integrate all
// braking and restart steps rather than pausing a moving body in place.
import assert from 'node:assert/strict'
import {integrate} from '../dist/replay.mjs'

export function giveWay(path,index,actors,width,up,down){
  const current=path[index-1],next=path[index]
  if(current.distance===next.distance||next.braking)return
  const {state,distance}=current
  // Entry braking is already at the available limit.
  if(state.v-next.state.v>=down*.2-1e-8)return
  const {direction}=next
  let end=index
  while(end+1<path.length&&path[end+1].distance>path[end].distance)end++
  const last=path[end]
  const hazard=actors.find(a=>{
    if(a.type!=='ped')return false
    for(let i=index;i<=end;i++){
      const f=path[i]
      if(f.distance-distance>1.2+state.v**2/(2*down))break
      const {x,z,ang}=f.state,c=Math.cos(ang),s=Math.sin(ang)
      const dx=a.x-x,dz=a.pz-z,u=dx*c+dz*s,v=dz*c-dx*s
      if(u*direction>=0&&Math.abs(u)<3.25&&Math.abs(v)<width/2+1.1)return true
    }
    return false
  })
  if(!hazard)return
  if(state.v===0)return {id:hazard.id,action:'wait'}
  const replacement=[]
  let frame=current
  const step=(target,braking)=>{
    const result=integrate(frame.state,{angle:state.steer,target,direction,grade:0},up,down)
    frame={direction,state:result.state,distance:frame.distance+result.distance,braking}
    replacement.push(frame)
  }
  while(frame.state.v>0)step(0,true)
  const rest=last.distance-frame.distance
  assert.ok(rest>=-1e-8)
  if(rest>1e-8){
    let n=2,sum=0
    const v=i=>Math.min(1.2,i*up*.2,(n-i)*down*.2)
    for(;;n++){
      sum=0
      for(let i=1;i<n;i++)sum+=v(i)*.2
      if(sum>=rest)break
    }
    for(let i=1;i<=n;i++)step(v(i)*rest/sum,false)
  }
  assert.ok(Math.abs(last.distance-frame.distance)<1e-8)
  // Reuse the exact boundary station after checking quadrature drift.
  frame.distance=last.distance
  assert.ok(Math.hypot(last.state.x-frame.state.x,last.state.z-frame.state.z)<.0001)
  assert.ok(Math.abs(last.state.ang-frame.state.ang)<1e-6)
  path.splice(index,end-index+1,...replacement)
  return {id:hazard.id,action:'brake'}
}
