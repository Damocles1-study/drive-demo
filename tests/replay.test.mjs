import test from 'node:test'
import assert from 'node:assert/strict'
import {core,read,config} from './fixture.mjs'
import {readFrame} from '../dist/replay.mjs'

const {Trip,Network}=core()
// Exercise the page's real serializer without initializing WebGL or the DOM.
const ui=read('atlas-ui.js')
const snapshot=new Function('N','Tp',ui.slice(ui.indexOf('function snapshot('),ui.indexOf('function pause('))+';return snapshot')(Network,Trip)
const context={runId:'test',stage:0,tick:0}
test('default route projects every original snapshot into detached, frozen telemetry',()=>{
  const s=Trip.create(config)
  let tick=0
  do {
    if(tick)Trip.step(s)
    const f=snapshot(s)
    const out=readFrame(f,{...context,tick})
    assert.equal(out.simMs,tick*200)
    assert.equal(out.ego.speedMps,f.v)
    assert.equal(out.ego.southM,f.p.z)
    assert.equal(out.observations.length,f.tracks.length)
    assert.ok(!('actors' in out))
    assert.ok([out,out.ego,out.tracks,out.observations,...out.tracks,...out.observations].every(Object.isFrozen))
    f.tracks.forEach((a,i)=>{
      assert.deepEqual(out.observations[i],{source:a.source,eastM:a.x,southM:a.pz})
    })
    assert.ok(++tick<=7501)
  }while(!s.done)
  assert.equal(tick,1204)
})
test('carry elapsed time and reject mismatched clocks, non-finite data and invalid indices',()=>{
  const f=snapshot(Trip.create({...config,elapsed:240.6}))
  const out=readFrame(f,{...context,stage:1})
  assert.equal(out.simMs,240600)
  f.p.x=NaN
  assert.ok(Number.isFinite(out.ego.eastM))
  assert.throws(()=>readFrame(f,context),/Non-finite/)
  assert.throws(()=>readFrame(f,{...context,tick:1}),/clock/)
  assert.throws(()=>readFrame(f,{...context,tick:-1}),/index/)
})
