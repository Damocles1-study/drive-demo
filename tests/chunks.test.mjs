import test from 'node:test'
import assert from 'node:assert/strict'
import {worker as runWorker,route,config} from './fixture.mjs'
import {loadReplay} from '../dist/replay.mjs'

const jobs=[]
globalThis.Worker=class {
  sent=[]
  constructor(){jobs.push(this)}
  terminate(){this.closed=true}
  postMessage(data){this.sent.push(data)}
  deliver(data){this.onmessage({data})}
}
const input={runId:'live',stage:0,route:{},config:{seed:71}}
const key={runId:input.runId,stage:input.stage}
const sample=i=>({t:i*.2,done:false,cfg:input.config,km:0,energy:74})
const batch={...key,tick:0,count:128,finished:false,frames:Array.from({length:128},(_,i)=>sample(i))}
const last={...sample(128),done:true}
const end={...key,tick:128,count:1,finished:true,frames:[last],state:{...last,events:[],history:[],waits:{}}}
function start(){
  const controller=new AbortController(),seen=[]
  const result=loadReplay(input,controller.signal,n=>seen.push(n))
  return {controller,seen,result,worker:jobs.at(-1)}
}

test('abort discards partial output, late replies and errors cannot resume a closed reader',async()=>{
  const old=start()
  old.worker.deliver(batch)
  old.controller.abort()
  await assert.rejects(old.result,{name:'AbortError'})
  assert.ok(old.worker.closed)
  const live=start()
  old.worker.deliver(end)
  old.worker.onerror({message:'late'})
  live.worker.deliver({...batch,runId:'old',error:'late'})
  live.worker.deliver({...batch,stage:1})
  assert.deepEqual(live.seen,[])
  assert.deepEqual(old.seen,[128])
  live.worker.deliver(batch)
  assert.deepEqual(live.worker.sent[1],{...key,action:'next',tick:128})
  live.worker.deliver(end)
  const result=await live.result
  assert.deepEqual(live.seen,[128,129])
  assert.equal(result.frames.length,129)
  assert.equal(result.state,end.state)
  assert.ok(live.worker.closed)
})

test('reject skipped, repeated, oversized, short, mistimed or prematurely finished batches',async()=>{
  for(const [message,pattern] of [
    [{...batch,tick:1},/tick/],
    [{...batch,count:127},/size/],
    [{...batch,count:0,frames:[]},/size/],
    [{...batch,count:129,frames:[...batch.frames,last]},/size/],
    [{...batch,count:1,frames:[sample(0)]},/size/],
    [{...batch,frames:batch.frames.toReversed()},/sample/],
    [{...batch,finished:true},/final sample/],
    [{...batch,state:end.state},/completion/]
  ]){
    const {worker,result,seen}=start()
    worker.deliver(message)
    await assert.rejects(result,pattern)
    assert.ok(worker.closed)
    assert.deepEqual(seen,[])
  }
  for(const [message,pattern] of [
    [batch,/tick/],
    [{...end,state:null},/completion/],
    [{...end,state:{...end.state,km:123}},/final state/]
  ]){
    const {worker,result,seen}=start()
    worker.deliver(batch)
    worker.deliver(message)
    await assert.rejects(result,pattern)
    assert.ok(worker.closed)
    assert.deepEqual(seen,[128])
  }
})

test('transport errors terminate the active worker',async()=>{
  for(const fault of ['onerror','onmessageerror']){
    const {worker,result}=start()
    worker[fault]({message:'startup failed'})
    await assert.rejects(result,/startup failed|Unreadable/)
    assert.ok(worker.closed)
  }
})

test('legacy replay still streams without next messages, including the short tail',()=>{
  const messages=runWorker({route,config,replay:'legacy'})
  assert.equal(messages.length,10)
  for(const [i,m] of messages.entries()){
    assert.equal(m.runId,'legacy')
    assert.equal(m.stage,0)
    assert.equal(m.tick,128*i)
    assert.equal(m.frames.length,i===9?52:128)
    assert.equal(m.finished,i===9)
  }
  assert.equal(messages.at(-1).frames.at(-1).done,true)
})
