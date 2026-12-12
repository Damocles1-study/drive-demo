import assert from 'node:assert/strict'
import test from 'node:test'
import {core,config,maps} from './fixture.mjs'
import {fixedRoutes,pieces,signals} from './routes.mjs'
import {createLaneGraph} from '../dist/replay.mjs'

const routes=fixedRoutes().map(r=>({...r,continuous:true}))
const {createRun,createSimulation,createRelay}=core()
const settings={...config,meeting:'priority'}

test('an explicit no or only rule rejects a forbidden route before any step',()=>{
  const graph=createLaneGraph(maps.surveySegments(),[],signals)
  const route=routes[0]
  const j=graph.inspect(pieces(maps.stages(route))).junctions.find(j=>{
    const [a,b]=j.pairs[0]
    return graph.links.get(a).next.some(q=>q.split('/')[0]!==b.split('/')[0])
  })
  const [a,b]=j.pairs[0],from=a.split('/')[0],to=b.split('/')[0]
  const other=graph.links.get(a).next.map(q=>q.split('/')[0]).find(q=>q!==to)
  const run=createRun()
  run.reset({runId:'ok',route,config:settings})
  const start=run.snapshot()
  for(const rule of [{kind:'no',from,to},{kind:'only',from,to:other}]){
    assert.throws(()=>run.reset({runId:rule.kind,route:{...route,turnRules:[rule]},config:settings}),/路线包含禁转/)
    assert.deepEqual(run.snapshot(),start)
  }
  run.dispose()
})

test('the inbound lane avoids one-way 837 and queues behind the crossing car',()=>{
  const {Trip,StreetLife}=createSimulation(routes[5])
  const s=Trip.create({...settings,weather:'glare'})
  const model=StreetLife.junctions(true)
  const plan=model.plans.find(p=>p.node==='571.95,-33.67')
  assert.equal(model.entries.find(e=>e.station===plan.station).path.id,'8+/0>2172-/0')
  let queued=0
  for(let i=0;i<2400;i++){
    const previous=s.actors.concat(s.life.outside)
    Trip.step(s)
    const a=s.life.positions.get(29)
    if(a?.action==='进口排队'){
      const b=previous.find(q=>q.id===a.target)
      assert.equal(b.cross,model.plans.indexOf(plan))
      assert.ok(Math.hypot(a.x-b.x,a.pz-b.pz)>4.4)
      queued++
    }
  }
  assert.ok(queued)
})

test('active local map changes, rollback and forward replay preserve the full state',()=>{
  const route=routes[0],run=createRun()
  run.reset({runId:'relay',route,config:settings})
  const start=run.checkpoint()
  let prior=0
  while(run.step()){
    const tick=run.snapshot().tick
    if(tick%128)continue
    const point=run.checkpoint()
    if(point.state.transfers?.length){
      run.restore(start)
      for(let i=0;i<tick;i++)run.step()
      assert.deepEqual(run.checkpoint(),point)
      prior=point.state.transfers.length
      break
    }
  }
  assert.equal(prior,1)
  run.dispose()
})

test('a displaced sector endpoint prevents transfer',()=>{
  const route=routes[0],relay=createRelay(route,settings),r={}
  relay.install(r,0)
  r.state=r.Trip.create(settings)
  const id=r.sector.map.roads.at(-1).id
  while(r.state.id!==id&&!r.state.done)r.Trip.step(r.state)
  assert.equal(r.state.id,id)
  r.sector.map.roads.at(-1).pts.at(-1)[0]+=1
  while(r.state.id===id&&!r.state.done)r.Trip.step(r.state)
  assert.throws(()=>relay.advance(r),/Disconnected sectors/)
  assert.equal(r.sector.index,0)
})
