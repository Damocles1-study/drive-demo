import assert from 'node:assert/strict'
import test from 'node:test'
import {core,config,route,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit} from '../dist/replay.mjs'

const {createRun,createSimulation}=core()
const options={...config,motion:'integrated',meeting:'priority'}
const routes=fixedRoutes().map(r=>({...r,continuous:true}))

test('integrated state advances by steering, survives transfer and a rewind',()=>{
  const runner=createRun()
  runner.reset({runId:'motion',route:routes[0],config:options})
  const start=runner.checkpoint()
  for(let i=0;i<1340;i++)assert.ok(runner.step())
  const prior=runner.checkpoint()
  for(let i=0;i<40;i++)assert.ok(runner.step())
  const after=runner.checkpoint()
  assert.equal(after.state.transfers.length,1)
  assert.ok(!prior.state.transfers)
  runner.restore(start)
  runner.restore(prior)
  for(let i=0;i<40;i++)assert.ok(runner.step())
  assert.deepEqual(runner.checkpoint(),after)
  runner.dispose()
})

test('terminal brake uses bounded speed changes and no final pose snap',()=>{
  const {Trip,Network}=createSimulation(route)
  const s=Trip.create(options)
  let seen=0
  while(!s.done&&s.t<1500){
    const v=s.v,p=Trip.pose(s)
    Trip.step(s)
    const q=Trip.pose(s)
    assert.ok(v-s.v<=.920001)
    assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<=1.05*.1*(v+s.v)+1e-6)
    if(s.mode==='终点制动')seen++
  }
  assert.ok(s.done&&seen&&s.v===0&&s.gear==='P')
  const e=Network.roads.at(-1),goal=Network.drivingPoint(e,e.len)
  assert.ok(Math.hypot(goal.x-s.motion.p.x,goal.z-s.motion.p.z)<.08)
})

test('old meeting buffer still exhibits route 11 contact in light rain',()=>{
  const files=[...read('test-worker.js').match(/importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
  const code=files.map(read).join('\n;')
  const old=code.replace('(s.motion?10:1)','1').replace('(s.motion?9:1)','1')
  assert.notEqual(code,old)
  const {Trip,DriveChecks}=new Function(old+';return createSimulation')()(routes[11])
  const s=Trip.create({...options,weather:'drizzle'}),audit=createAudit(DriveChecks.sizes)
  for(let i=0;i<=1306;i++){
    if(i)Trip.step(s)
    audit.add({p:Trip.pose(s),actors:s.actors.concat(s.life.outside),mode:s.mode,cfg:s.cfg})
  }
  assert.deepEqual(audit.report().findings.map(r=>[r.tick,...r.ids]),[[1305,'对向车24','自车']])
})
