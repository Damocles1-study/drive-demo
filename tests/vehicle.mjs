import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {vehicleTrial,auditVehicle,maneuvers,vehicle} from '../dist/replay.mjs'
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const {Trip,createRelay}=core()
const trials=maneuvers.map((_,i)=>{
  const {name,frames,rms}=vehicleTrial(i),last=frames.at(-1)
  const steps=frames.slice(1).map(({state:s,grade},j)=>{
    const a=frames[j].state
    return {accel:(s.v-a.v)/.2,rate:Math.abs(s.steer-a.steer)/.2,grade,angle:s.steer}
  })
  const violations=steps.filter(s=>s.accel>1.674001||s.accel< -4.600001||
    s.rate>.450001||Math.abs(s.angle)>.520001)
  assert.equal(violations.length,0)
  return {name,steps:steps.length,sha256:hash(frames),rms,violations,
    peak:Math.max(...frames.map(f=>Math.abs(f.error))),rate:Math.max(...steps.map(s=>s.rate)),
    accel:Math.max(...steps.map(s=>s.accel)),brake:Math.max(...steps.map(s=>-s.accel)),last}
})
function record(input,route){
  const relay=route&&createRelay({...route,continuous:true},input)
  const r={Trip}
  relay?.install(r,0)
  r.state=r.Trip.create(input)
  const samples=[]
  for(;;){
    const s=r.state
    samples.push({v:s.v,p:r.Trip.pose(s),steer:s.steer||0,mode:s.mode,id:s.id})
    if(s.done||s.t>=1500)break
    r.Trip.step(s)
    relay?.advance(r)
  }
  assert.ok(r.state.done)
  const c=r.state.cfg
  const up=1.8*({front:.93,rear:.86,all:1}[c.drive]),down=4.6*Trip.climates[c.weather][2]*(c.body==='suv'?.92:1)
  const {end,issues,...stats}=auditVehicle(samples,up,down)
  const seams=(r.state.transfers||[]).map(({tick})=>{
    const a=samples[tick-1],b=samples[tick]
    return {tick,step:Math.hypot(b.p.x-a.p.x,b.p.z-a.p.z),dv:b.v-a.v,rate:Math.abs(b.steer-a.steer)/.2}
  })
  return {weather:c.weather,seed:c.seed,steps:samples.length-1,sha256:hash(samples),up,down,...stats,
    endSpeed:end.v,guards:samples.filter(s=>s.mode==='近场占用停车').length,seams,
    issues:issues.map(q=>({...q,mode:samples[q.tick].mode,id:samples[q.tick].id}))}
}
const baseline=JSON.parse(read('docs/baseline.json')).node.rows.map(({c})=>record(c))
const continuous=fixedRoutes().map(r=>record({...config,meeting:'priority'},r))
const result={vehicle,trials,baseline,continuous}
if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,2))
else assert.deepEqual(result,JSON.parse(read('docs/vehicle.json')))
for(const group of [baseline,continuous]){
  const sum=fn=>group.reduce((n,r)=>n+fn(r),0)
  console.error({steps:sum(r=>r.steps),seams:sum(r=>r.seams.length),guards:sum(r=>r.guards),
    rate:sum(r=>r.issues.filter(i=>i.slew>.450001).length),brake:sum(r=>r.issues.filter(i=>i.accel< -r.down-1e-6).length),
    peakRate:Math.max(...group.map(r=>r.maxRate)),rms:Math.sqrt(sum(r=>r.rms**2*r.steps)/sum(r=>r.steps))})
}
