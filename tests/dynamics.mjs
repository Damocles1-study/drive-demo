import {createAudit} from '../dist/replay.mjs'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import assert from 'node:assert/strict'
const {createSimulation,Trip:base}=core()
const output=[]
for(const meeting of ['legacy','yield','smooth']){
  const summary={meeting,arrivals:0,red:0,abrupt:0,waiting:0,braking:0,emergency:0,views:{},frames:0,pairs:0,steps:0,guards:0,appearances:0,jumps:0,endpoint:0,between:0,uncertain:0,ego:0,motor:0,ped:0,other:0}
  for(const weather of Object.keys(base.climates))for(const [route,r] of fixedRoutes().entries()){
    const {Trip,DriveChecks,StreetLife}=createSimulation({...r,continuous:true})
    const audit=createAudit(DriveChecks.sizes),s=Trip.create({...config,weather,meeting})
    const detail=[],abrupt=[]
    let red=0
    for(;;){
      const p=Trip.pose(s)
      audit.add({p,actors:s.actors,cfg:s.cfg,mode:s.mode})
      if(s.mode==='近场占用停车'){
        const near=s.actors.map(a=>({id:a.id,range:Math.hypot(p.x-a.x,p.z-a.pz),speed:a.speed,waiting:a.waiting}))
          .sort((a,b)=>a.range-b.range)
        detail.push(near[0])
      }
      if(s.done||s.t>=1500)break
      const {actors,d,id}=s
      Trip.step(s)
      const signal=StreetLife.signals.find(q=>q.edge.id===id&&q.d>d+2.25)
      if(signal&&s.id===id&&s.d+2.25>=signal.d&&StreetLife.phase(s.t,signal.offset).color==='红')red++
      for(const a of s.actors){
        if(!['ambulance','car'].includes(a.type)||a.speed>0)continue
        if(a.view)summary.views[a.view]=(summary.views[a.view]||0)+1
        if(a.waiting==='预约让行')summary.waiting++
        if(a.waiting==='近场占用')summary.emergency++
        const before=actors.find(q=>q.id===a.id)
        if(!before)continue
        const accel=(before.speed-a.speed)/Trip.dt
        if(accel<-.001)summary.braking++
        if(accel>2.00001||accel< -4*Trip.climates[weather][2]-.00001)abrupt.push({tick:Math.round(s.t*5),id:a.id,accel})
      }
    }
    const report=audit.report()
    assert.deepEqual(report.unknown,[])
    if(s.done)summary.arrivals++
    summary.red+=red
    summary.abrupt+=abrupt.length
    for(const k of ['frames','pairs','steps'])summary[k]+=report[k]
    for(const k of ['guards','appearances','jumps'])summary[k]+=report[k].length
    for(const {types,kind} of report.findings){
      summary[kind]++
      if(kind==='uncertain')continue
      const motors=types.filter(t=>['car','truck','fire','ambulance'].includes(t)).length
      summary[types.includes('ego')?'ego':motors===2?'motor':motors&&types.includes('ped')?'ped':'other']++
    }
    output.push({meeting,weather,route,arrived:s.done,red,abrupt,...report,nearestAtGuard:detail})
  }
  console.error(summary)
}
const json=JSON.stringify(output,(k,v)=>typeof v==='number'?+v.toFixed(5):v)
if(process.argv.includes('--collect'))console.log(json)
else assert.deepEqual(JSON.parse(json),JSON.parse(read('docs/dynamics.json')))
