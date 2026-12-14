import assert from 'node:assert/strict'
import {core,read} from './fixture.mjs'
import {integrate,energyTrace,vehicleTrial} from '../dist/replay.mjs'
const {Trip,StreetLife}=core()

// The controller sees the current colour only. Brake if stopping before the
// line is feasible at this tick. Commitment to crossing lasts for this pass.
function decide({speed,gap,color,brake},committed){
  if(committed||color==='绿')return {target:speed,committed}
  if(color==='黄'&&gap<speed**2/(2*brake)+.5)return {target:speed,committed:true}
  return {target:0,committed:false}
}
function approach(v,gap,brake,short=false){
  let state={x:0,z:0,ang:0,steer:0,v},committed=false
  const start=gap+v*2
  for(let tick=0;tick<100;tick++){
    const color=short&&tick>=12?'红':StreetLife.phase(tick*.2,14).color
    const u=decide({speed:state.v,gap:start-state.x,color,brake},committed)
    committed=u.committed
    state=integrate(state,{target:u.target,angle:0,direction:1,grade:0},1.674,brake).state
    if(state.x>start+1e-8)return color
    if(!state.v)return '停'
  }
  throw Error('unfinished')
}
const trials=[]
for(const [weather,[,,grip]] of Object.entries(Trip.climates)){
  for(const v of [4,8,12])for(const gap of [1,3,6,10,16,25,35]){
    const color=approach(v,gap,4.6*grip)
    trials.push({weather,v,gap,color})
  }
}
const summary=Object.fromEntries(['停','黄','红','绿'].map(k=>[k,trials.filter(t=>t.color===k).length]))
assert.ok(summary.停>0&&summary.黄>0&&!summary.红&&!summary.绿)
assert.equal(approach(12,10,4.6,true),'红')
const hill=vehicleTrial(3).frames,energy=energyTrace(hill)
const end=energy.at(-1)
assert.ok(end.regenWh>0&&end.hillWh>end.flatWh)
for(let i=1;i<hill.length;i++){
  const a=hill[i-1],b=hill[i],mid=(a.state.v+b.state.v)/2
  const accel=(b.state.v-a.state.v)/.2
  const power=(1780*(accel+9.81*(.011+Math.sin(Math.atan(b.grade))))+.42*mid**2)*mid
  const input=(power>=0?power/.91:power*.62)+1580
  assert.ok(Math.abs((energy[i].hillWh-energy[i-1].hillWh)*18000-input)<1e-6)
}
for(const frame of energyTrace(vehicleTrial(0).frames))assert.equal(frame.hillWh,frame.flatWh)
const cases=JSON.parse(read('docs/envelope.json')).rows
assert.equal(cases.length,36)
for(const {center,inside} of cases){
  // Front corner projected onto the final straight. Positive means beyond its end.
  const extension=p=>2.25*Math.cos(p.yaw)-p.toEnd
  assert.ok(extension(center)>2.24&&center.caps>0)
  assert.ok(extension(inside)<-.099&&inside.caps===0)
}
console.log({trials:trials.length,summary,shortAmber:'红',end,terminal:cases.length})
