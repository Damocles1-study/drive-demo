import test from 'node:test'
import assert from 'node:assert/strict'
import {core,config,read,route} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation,createRun}=core()
const routes=fixedRoutes().map(r=>({...r,continuous:true}))

test('traffic grant delays both directions and survives a new instance',()=>{
  const {StreetLife}=createSimulation(routes[0])
  const plan=StreetLife.junctions().plans[0]
  for(const direction of [1,-1]){
    const d=(direction>0?plan.forward:plan.reverse)-direction*6
    const car={id:'A',direction,d,origin:0,type:'car',speed:direction*6,cruise:6}
    const args=[car,[],{at:-100,v:0},4-plan.offset,1,40,true]
    assert.equal(StreetLife.driverPlan(...args).next,6)
    const held=StreetLife.driverPlan(...args,[plan])
    assert.equal(held.action,'路口预约让行')
    assert.ok(held.next<6)
  }
  const input={runId:'grant',route:routes[0],config:{...config,meeting:'junction'}}
  const a=createRun(),b=createRun()
  a.reset(input);b.reset(input)
  for(let i=0;i<1465;i++)a.step()
  const checkpoint=a.checkpoint()
  assert.ok(checkpoint.state.life.crossings[0].grant)
  b.restore(checkpoint)
  for(let i=0;i<40;i++){
    a.step();b.step()
    assert.deepEqual(a.snapshot(true),b.snapshot(true))
  }
  assert.ok(b.checkpoint().state.life.crossings[0].clear)
  a.dispose();b.dispose()
})

test('no inferred side approach for a route without local road IDs',()=>{
  const other={...route,source:'test'}
  const {Trip,StreetLife}=createSimulation(other)
  assert.equal(StreetLife.junctions().plans.length,0)
  const s=Trip.create({...config,meeting:'junction'})
  for(let i=0;i<50;i++)Trip.step(s)
  assert.deepEqual(s.life.crossings,[])
})

test('waiting space, known failures and unresolved queues stay visible',()=>{
  const first=JSON.parse(read('docs/integration-first.json'))
  const conflict=JSON.parse(read('docs/integration-conflict.json'))
  const current=JSON.parse(read('docs/integration.json'))
  assert.equal(first.rows.flatMap(q=>q.findings).length,8)
  assert.equal(conflict.rows.flatMap(q=>q.findings).filter(f=>f.kind==='between').length,4)
  const crossings=current.rows.flatMap(r=>r.crossings)
  assert.equal(crossings.filter(c=>c.slot>0).length,24)
  assert.equal(crossings.filter(c=>!c.clear).length,15)
  assert.ok(crossings.some(c=>c.firstBlock&&!c.grant))
  assert.ok(crossings.some(c=>c.egoEdge))
  assert.ok(crossings.some(c=>c.otherEdge))
})
