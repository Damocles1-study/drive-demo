import assert from 'node:assert/strict'
import test from 'node:test'
import {integrate,vehicleTrial,auditVehicle} from '../dist/replay.mjs'

const start={x:1.42,z:0,ang:0,v:5,steer:0}
const input={direction:1,angle:0,target:5,grade:0}
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b)
test('rear axle follows a circular arc in both directions and preserves wheelbase',()=>{
  const angle=Math.atan(2.84/10)
  for(const direction of [-1,1]){
    let s={...start,steer:angle}
    for(let i=1;i<=15;i++){
      s=integrate(s,{...input,angle,direction}).state
      const a=direction*i/10
      near(s.ang,a)
      near(s.x,10*Math.sin(a)+1.42*Math.cos(a),.0001)
      near(s.z,10*(1-Math.cos(a))+1.42*Math.sin(a),.0001)
    }
  }
})
test('saturating steering, reversing lock and hard braking do not teleport or snap to rest',()=>{
  let s=start
  for(let i=1;i<=20;i++){
    const {state}=integrate(s,{...input,angle:i<=7?1:-1,target:0})
    near(state.v,Math.max(0,5-i*.92))
    near(state.steer,i<=7?Math.min(.52,.09*i):Math.max(-.52,.52-.09*(i-7)))
    if(s.v===0)assert.deepEqual([s.x,s.z,s.ang],[state.x,state.z,state.ang])
    s=state
  }
  assert.throws(()=>integrate(start,{...input,angle:NaN}))
  assert.throws(()=>vehicleTrial(-1))
})
test('six independent runs have distinct geometry, bounded rates and mechanical work balance',()=>{
  const all=Array.from({length:6},(_,i)=>vehicleTrial(i))
  for(const [i,t] of all.entries()){
    assert.deepEqual(t,vehicleTrial(i))
    assert.ok(t.rms<=.3)
    assert.equal(t.frames.at(-1).state.v,0)
    for(let k=1;k<t.frames.length;k++){
      const {state:s,rise,work,grade}=t.frames[k],a=t.frames[k-1].state
      const force=(s.v-a.v)/.2+9.81*Math.sin(Math.atan(grade))
      assert.ok(force>=-4.600001&&force<=1.674001)
      assert.ok(Math.abs(s.steer)<=.52&&Math.abs(s.steer-a.steer)<=.090001)
      near(work,1780*(s.v*s.v/2+9.81*rise),1e-6)
    }
  }
  const [line,bend,stop,hill,lane,reverse]=all.map(t=>t.frames.at(-1))
  near(line.state.z,0)
  near(bend.state.ang,Math.PI/2,.01)
  near(all[2].frames[35].state.v,10)
  near(stop.station-all[2].frames[35].station,100/9.2,.02)
  assert.ok(hill.rise>2.8&&hill.work>0)
  near(lane.state.z,3.58,.03)
  assert.ok(reverse.state.x< -14&&reverse.state.ang<-.7)
})
test('audit detects a shifted trajectory and speed and steering discontinuities',()=>{
  const a={v:5,p:start,steer:0},b={...a,p:{...start,x:2.42,z:1}}
  near(auditVehicle([a,b]).rms,1)
  assert.deepEqual(auditVehicle([a,b,{...b,v:0},{...b,steer:1}]).issues.map(i=>i.tick),[2,3])
})
