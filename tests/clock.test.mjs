import test from 'node:test'
import assert from 'node:assert/strict'
import {PlaybackClock,displayFrame} from '../dist/replay.mjs'

const create=(options={})=>new PlaybackClock({runId:'clock',stage:0,lastTick:7500,elapsedMs:0,...options})

test('integer time telescopes at 60Hz at every rate, without a carry error',()=>{
  for(const rate of [1,4,12,24]){
    const clock=create()
    clock.start(0)
    for(let i=1;i<=3600;i++)clock.advance(i*1000/60,rate)
    assert.equal(clock.tick,300*rate)
    assert.equal(clock.cursor.alpha,0)
    assert.equal(clock.cursor.simMs,60_000*rate)
  }
})

test('pause keeps sub-tick time, seek resets it, restart and rebuild get separate clocks',()=>{
  const clock=create()
  clock.start(100)
  clock.advance(175,4)
  const held=clock.cursor
  assert.ok(Object.isFrozen(held))
  assert.deepEqual(held,{runId:'clock',stage:0,tick:1,nextTick:2,alpha:.5,localMs:300,simMs:300})
  clock.pause()
  clock.advance(2000,12)
  assert.deepEqual(clock.cursor,held)
  clock.start(5000)
  clock.advance(5100,1)
  assert.equal(clock.tick,2)
  clock.seek(1,100_000)
  assert.deepEqual(clock.cursor,held)
  assert.throws(()=>clock.seek(1,200_000),/phase/)
  clock.seek(135)
  assert.equal(clock.playing,false)
  assert.equal(clock.cursor.alpha,0)
  clock.seek(-3)
  assert.equal(clock.tick,0)
  clock.seek(9900)
  assert.equal(clock.cursor.nextTick,7500)
  clock.start(6000)
  assert.equal(clock.tick,0)
  const next=create({runId:'new'})
  assert.notEqual(next.cursor.runId,held.runId)
  assert.equal(next.cursor.simMs,0)
  assert.throws(()=>clock.seek(1.5),/tick/)
  assert.throws(()=>clock.advance(7000,0),/rate/)
  assert.throws(()=>create({stage:-1}),/timeline/)
})

test('dropped and stale callbacks, stage boundary, overshoot and single-frame runs',()=>{
  const clock=create({lastTick:43})
  clock.start(10)
  clock.advance(1010,24)
  assert.equal(clock.cursor.localMs,8400)
  clock.advance(1000,24)
  assert.equal(clock.cursor.localMs,8400)
  const {overflowUs}=clock.advance(1035,12)
  assert.equal(overflowUs,100_000)
  assert.equal(clock.playing,false)
  assert.equal(clock.cursor.alpha,0)
  const next=create({stage:1,elapsedMs:clock.cursor.simMs})
  assert.equal(next.cursor.simMs,8600)
  next.start(4000)
  next.consume(overflowUs)
  assert.equal(next.cursor.simMs,8700)
  assert.equal(next.simSeconds(.1),8.7)
  assert.equal(next.cursor.alpha,.5)
  const one=create({lastTick:0})
  one.start(0)
  assert.equal(one.playing,false)
})

test('display projection preserves source samples, short yaw arc, identities and discrete evidence',()=>{
  const clock=create({lastTick:1})
  const a={id:'net0',t:0,p:{x:1,h:1,z:0,ang:3},v:2,d:50,steer:0,pitch:0,km:0,energy:75,
    actors:[{id:'a',x:1,y:2,pz:3,ang:3},{id:'lost'}],mode:'hold',tracks:[]}
  const b={...a,t:.2,id:'net1',d:1,v:6,km:.002,energy:73,p:{...a.p,x:5,ang:-3},mode:'go',
    actors:[{id:'new'},{id:'a',x:5,y:0,pz:1,ang:-3}],tracks:[{id:'future'}]}
  const frames=[a,b],before=structuredClone(frames)
  assert.equal(displayFrame(frames,clock.cursor),a)
  clock.start(0)
  clock.advance(100,1)
  const view=displayFrame(frames,clock.cursor)
  assert.deepEqual([view.p.x,view.p.ang,view.v,view.km,view.energy,view.d,view.mode],[3,Math.PI,4,.001,74,51,'hold'])
  assert.deepEqual(view.actors,[{id:'a',x:3,y:1,pz:2,ang:Math.PI},{id:'lost'}])
  assert.equal(view.tracks,a.tracks)
  assert.deepEqual(frames,before)
  clock.advance(200,1)
  assert.equal(displayFrame(frames,clock.cursor),b)
  assert.throws(()=>displayFrame([a],clock.cursor),/frame pair/)
})
