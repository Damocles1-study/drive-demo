import test from 'node:test'
import assert from 'node:assert/strict'
import {core,route,config,read} from './fixture.mjs'
import {ReplayWindow} from '../dist/replay.mjs'

const {createRun,Trip,Network,serializeSnapshot}=core()
const input={runId:'window',stage:0,route,config}

test('restore isolates state, preserves internal aliases and rejects mismatched points atomically',()=>{
  const run=createRun()
  run.reset(input)
  for(let i=0;i<128;i++)run.step()
  const point=run.checkpoint(),at=run.snapshot()
  assert.equal(point.state.profilePath,point.state.path)
  assert.ok(point.state.life.positions instanceof Map)
  run.step()
  const next=run.snapshot()
  for(const changed of [{version:2},{runId:'elsewhere'},{stage:1},{tick:1},{state:{...point.state,id:'absent'}},
    {state:{...point.state,life:{}}},{state:{...point.state,cfg:{seed:3}}}]){
    assert.throws(()=>run.restore({...point,...changed}),/checkpoint/)
    assert.deepEqual(run.snapshot(),next)
  }
  run.restore(point)
  point.state.life.positions.clear()
  point.state.path.length=0
  assert.deepEqual(run.snapshot(),at)
  run.step()
  assert.deepEqual(run.snapshot(),next)
  run.dispose()
  assert.throws(()=>run.restore(point),/disposed/)
})

test('12 original cases: seek in reverse block order, evict and reconstruct every tick',t=>{
  const {rows,summary}=JSON.parse(read('docs/baseline.json')).node
  let count=0,points=0,peak=0
  for(const {c} of rows){
    const request={...input,runId:'seed-'+c.seed,config:c}
    const raw=Trip.create(c),expected=[],source=createRun()
    source.reset(request)
    const store=new ReplayWindow(request,createRun,f=>f.t)
    let point,batch=[]
    for(;;){
      if(!batch.length)point=source.checkpoint()
      expected.push(serializeSnapshot(Network,Trip,raw))
      batch.push(source.snapshot().frame)
      if(batch.length===128||raw.done||raw.t>=1500){
        store.append(batch,point)
        batch=[]
      }
      if(raw.done||raw.t>=1500)break
      Trip.step(raw)
      assert.equal(source.step(),true)
    }
    source.dispose()
    assert.equal(store.frames.length,expected.length)
    assert.equal(store.index.length,expected.length)
    const n=Math.ceil(expected.length/128)
    assert.equal(store.stats.checkpoints,n)
    // A peek into the far end replaces block 0 before it is compared.
    for(let block=n-1;block>=0;block--){
      for(let i=block*128;i<Math.min(expected.length,(block+1)*128);i++){
        assert.deepEqual(store.frames[i],expected[i],c.seed+'/'+i)
        assert.equal(store.index[i],expected[i].t)
        peak=Math.max(peak,store.stats.cached)
        count++
      }
    }
    assert.equal(store.stats.restores,n)
    assert.equal(store.stats.steps,expected.length-n)
    for(const i of [127,128,255,256,98,100,expected.length-1,1,129,0]){
      const before=store.stats.steps
      assert.deepEqual(store.frames[i],expected[i])
      assert.ok(store.stats.steps-before<=127)
      assert.ok(Object.isFrozen(store.frames[i].p))
    }
    points+=n
  }
  assert.equal(rows.length,12)
  assert.equal(count,summary.total+rows.length)
  assert.equal(peak,256)
  t.diagnostic(JSON.stringify({count,points,peak}))
})
