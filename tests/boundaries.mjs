// Reproduce finishStage handoff, then compare an uninterrupted reference world.
// Keep actual split edges, units and endpoints, removing only the stage resets.
import assert from 'node:assert/strict'
import {core,config,maps,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'

const incidents=[]
function monitor(world,s,mode,route,stage){
  const {DriveChecks,StreetLife,Trip}=world,contacts=new Set()
  return ()=>{
    const {id,d}=s
    Trip.step(s)
    const p=Trip.pose(s)
    for(const a of s.actors)if(DriveChecks.contact(p,a,1.92)&&!contacts.has(a.id)){
      contacts.add(a.id)
      incidents.push({mode,route,stage,id,t:s.t,contact:a.id})
    }
    const q=StreetLife.signals.find(q=>q.edge.id===id&&q.d>d+2.25)
    if(q&&s.id===id&&s.d+2.25>=q.d&&StreetLife.phase(s.t,q.offset).color==='红')
      incidents.push({mode,route,stage,id,t:s.t,red:true})
  }
}
const result=[],totals={boundaries:0,positionOver5cm:0,parked:0,hardStops:0,actorResets:0,trackResets:0,
  continuousCrossings:0,continuousHardStops:0,continuousOverStep:0}
const {createSimulation,createContinuous}=core()
for(const [index,route] of fixedRoutes().entries()){
  const stages=maps.stages(route),rows=[]
  let previous,arrival={}
  for(const [stage] of stages.entries()){
    const world=createSimulation(route,stage),{Trip,Network}=world
    const s=Trip.create({...config,...arrival})
    assert.ok(Network.surveyFrame)
    if(previous){
      const p=Trip.pose(s)
      const gap=Math.hypot(p.x-previous.p.x,p.z-previous.p.z)
      assert.equal(s.km,previous.km)
      assert.equal(s.energy,previous.energy)
      assert.equal(s.cfg.elapsed+s.t,previous.time)
      const row={route:index,stage,gap,oldSpeed:previous.speed,parked:previous.parked,
        actorsLost:previous.actors-s.actors.length,tracksLost:previous.tracks-(s.motorTracks?.length??0)}
      rows.push(row)
      totals.boundaries++
      totals.positionOver5cm+=Number(gap>.05)
      totals.parked+=Number(row.parked)
      totals.hardStops+=Number((previous.speed-previous.endSpeed)/Trip.dt>4.6+1e-6)
      totals.actorResets+=Number(row.actorsLost>0)
      totals.trackResets+=Number(row.tracksLost>0)
    }
    const step=monitor(world,s,"segmented",index,stage)
    let speed
    while(!s.done&&s.t<1500){speed=s.v;step()}
    assert.ok(s.done,'segmented '+index+'/'+stage)
    arrival={initialKm:s.km,initialEnergy:s.energy,elapsed:(s.cfg.elapsed||0)+s.t}
    previous={p:Trip.pose(s),speed,parked:s.gear==='P',endSpeed:s.v,km:s.km,energy:s.energy,time:arrival.elapsed,
      actors:s.actors.length,tracks:s.motorTracks?.length??0}
  }
  const combined=createContinuous(route),{Network,Trip}=combined
  const s=Trip.create(config)
  const advance=monitor(combined,s,"continuous",index,0)
  assert.equal(Network.roads.length,stages.flat().length)
  const seams=new Set(stages.slice(1).map((_,i)=>stages.slice(0,i+1).flat().length))
  let n=0
  while(!s.done&&s.t<1500){
    const p=Trip.pose(s),v=s.v,id=s.id
    advance()
    if(s.id===id||!seams.has(Network.byId[s.id].index))continue
    const q=Trip.pose(s),step=Math.hypot(p.x-q.x,p.z-q.z)
    const row=rows[n++]
    Object.assign(row,{step,speed:s.v,t:s.t,actors:s.actors.length,tracks:s.motorTracks?.length??0})
    totals.continuousCrossings++
    totals.continuousHardStops+=Number((v-s.v)/Trip.dt>4.6+1e-6)
    totals.continuousOverStep+=Number(step>10*Trip.dt+.05)
    assert.ok(s.v>0&&s.gear==='D')
  }
  assert.ok(s.done,'continuous '+index)
  assert.equal(n,rows.length)
  result.push(...rows)
}
assert.ok(result.length>=10)
const report=JSON.stringify({config,totals,incidents,result},(k,v)=>typeof v==='number'?+v.toFixed(5):v,2)
console.log(report)
assert.deepEqual(JSON.parse(report),JSON.parse(read('docs/boundaries.json')),'boundary comparison changed')
