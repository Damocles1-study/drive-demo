import test from 'node:test'
import assert from 'node:assert/strict'
import {core, config, route, longRoute, worker} from './fixture.mjs'

// A short off-survey corridor exercises the per-network generated wall catalog.
const corridor={source:'仿真',steps:[{name:'测试路',coords:[[120,30],[120.003,30]]}]}
const cases=[
  {runId:'city',route,stage:0,config},
  {runId:'stage2',route:longRoute,stage:1,config:{...config,seed:71,weather:'fog',elapsed:254.4}},
  {runId:'works',route:corridor,stage:0,config:{...config,seed:35,trip:'works'}},
  {runId:'imagery',route:{...corridor,imagery:true},stage:0,config:{...config,seed:35,trip:'works'}}
]

// Standalone reference: fresh script scope, raw Trip calls, no lifecycle wrapper.
function standalone(input){
  const {Network,Trip,serializeSnapshot}=core(input.route,input.stage)
  const state=Trip.create(input.config),frames=[]
  do{
    if(frames.length)Trip.step(state)
    frames.push(serializeSnapshot(Network,Trip,state))
    assert.ok(frames.length<=7501)
  }while(!state.done)
  return frames
}

test('interleaved runs in ONE script scope match standalone full snapshots',t=>{
  const {createRun}=core()
  const runs=cases.map(input=>{
    const expected=standalone(input),run=createRun()
    run.reset(input)
    return {run,expected,input,tick:0}
  })
  assert.ok(runs[2].expected.some(f=>f.sight?.faces.some(b=>b.id.startsWith('S'))))
  assert.ok(!runs[3].expected.some(f=>f.sight?.faces.some(b=>b.id.startsWith('S'))))
  let live=runs.length
  while(live){
    for(const job of runs){
      const {run,expected,input,tick}=job
      if(tick===expected.length)continue
      const {runId,stage,frame,tick:actual}=run.snapshot()
      assert.deepEqual([runId,stage,actual],[input.runId,input.stage,tick])
      assert.deepEqual(frame,expected[tick],runId+'/'+stage+'/'+tick)
      job.tick++
      const more=job.tick<expected.length
      assert.equal(run.step(),more)
      if(!more){
        assert.deepEqual(run.snapshot().frame,expected.at(-1))
        run.dispose()
        live--
      }
    }
  }
  t.diagnostic(runs.map(j=>j.input.runId+'='+j.tick).join(' '))
})

test('reset replaces a live run atomically, with no input, output or clock aliasing',()=>{
  const {createRun}=core(),run=createRun()
  assert.throws(()=>run.step(),/not initialized/)
  assert.throws(()=>run.snapshot(),/not initialized/)
  const input=structuredClone(cases[0])
  run.reset(input)
  input.route.steps.length=0
  input.config.seed=0
  for(let i=0;i<56;i++)run.step()
  const old=run.snapshot(),ref=structuredClone(old)
  old.frame.cfg.seed=0
  old.frame.p.x=Infinity
  old.frame.path.length=0
  old.frame.actors.push({id:'external'})
  assert.throws(()=>{old.frame.preview.profile.samples[0].x=1},TypeError)
  assert.deepEqual(run.snapshot(),ref)
  assert.throws(()=>run.reset(cases[0]),/reused/)
  assert.throws(()=>run.reset({...cases[1],stage:99}),/Invalid stage/)
  assert.throws(()=>run.reset({...cases[1],config:{seed:-1}}),/Invalid seed/)
  assert.throws(()=>run.reset({...cases[1],config:{weather:'unknown'}}),/Invalid driving/)
  assert.deepEqual(run.snapshot(),ref)
  run.reset(cases[1])
  const expected=standalone(cases[1])
  for(let i=0;i<80;i++){
    assert.deepEqual(run.snapshot(),{runId:'stage2',stage:1,tick:i,frame:expected[i]})
    run.step()
  }
  assert.throws(()=>run.reset(cases[0]),/reused/)
  run.dispose()
  run.dispose()
  for(const op of [run.step,run.snapshot,()=>run.reset(cases[2])])assert.throws(op,/disposed/)
})

test('mutating another network, signals or catalog leaves the running scene intact',()=>{
  const {createSimulation}=core()
  const a=createSimulation(route),b=createSimulation(corridor)
  const first=a.Network.roads[0],signals=a.StreetLife.signals.slice()
  assert.ok(signals.length)
  b.Network.install(longRoute,1)
  b.StreetLife.reset()
  b.SceneSensing.catalog.clear()
  assert.equal(a.Network.roads[0],first)
  assert.ok(a.SceneSensing.catalog.size>0)
  assert.deepEqual(a.StreetLife.signals,signals)
  assert.notEqual(a.MotorTracking,b.MotorTracking)
})

test('task identity survives worker errors and probe responses',()=>{
  const input={...cases[0],probe:'visibility'}
  const [ok]=worker(input)
  assert.equal(ok.runId,input.runId)
  assert.equal(ok.rows.length,2)
  assert.throws(()=>worker({...input,probe:'invalid'}),e=>e.cause?.runId===input.runId)
})
