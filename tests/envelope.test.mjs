import assert from 'node:assert/strict'
import test from 'node:test'
import {insideTurn,searchTurn,holdShifts,oppositeOverlap} from '../dist/replay.mjs'
import {core,config} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'

test('a gap between two rectangles fails even with all four corners supported',()=>{
  const a={x:-4,z:0,ang:0,len:3,half:1},b={...a,x:1}
  const p={x:0,z:0,ang:0}
  assert.equal(insideTurn(p,1.92,a,b,0),false)
  assert.equal(insideTurn(p,1.92,{...a,len:4.1},{...b,x:-.1},0),true)
  assert.equal(insideTurn(p,1.92,{...a,len:4.1},{...b,x:-.1},.05),false)
})
test('left and right turns use mirrored steering, brake before reverse and never write to the input',()=>{
  const {Trip,Network}=core({...fixedRoutes()[0],continuous:true})
  const state=Trip.create({...config,meeting:'priority',motion:'terminal'})
  for(let i=0;i<3502;i++)Trip.step(state)
  const end=Network.roads.at(-1),q=Network.drivingPoint(end,end.len)
  const sample={p:Trip.pose(state),v:state.v,steer:state.steer,id:state.id,d:state.d}
  const mirror=p=>({...p,z:-p.z,ang:-p.ang})
  const left=Network.roads.map(r=>({...r,pts:r.pts.map(([x,z])=>[x,-z])}))
  const snapshot=structuredClone(sample)
  const a=searchTurn(Network.roads,[sample],q,1.92,1.674,4.6)
  const b=searchTurn(left,[{...sample,p:mirror(sample.p),steer:-sample.steer}],mirror(q),1.92,1.674,4.6)
  assert.deepEqual(sample,snapshot)
  assert.ok(a.stats.accepted>0)
  assert.deepEqual(a.stats,b.stats)
  assert.ok(Math.abs(a.best.reversed-b.best.reversed)<1e-8)
  assert.ok(a.best.frames.some(f=>f.direction===-1&&f.state.v>0))
  assert.ok(a.best.entrySteer===-b.best.entrySteer)
  const narrow=left.map(r=>({...r,sections:r.sections.map(q=>({...q,width:1.5}))}))
  const fail=searchTurn(narrow,[{...sample,p:mirror(sample.p),steer:-sample.steer}],mirror(q),1.92,1.674,4.6)
  assert.equal(fail.stats.accepted,0)
  assert.equal(fail.best,undefined)
  assert.ok(fail.stats.road>0)
  assert.equal(searchTurn([],[],q,1.92,1.674,4.6),undefined)
  assert.throws(()=>searchTurn(left,[],q,NaN,1.674,4.6))
})

test('gear holds stay at rest, opposite half has finite length and full body contact counts',()=>{
  const a={state:{v:0},direction:1,distance:3},b={...a,direction:-1}
  const path=holdShifts([a,b],5)
  assert.equal(path.length,7)
  assert.ok(path.slice(1,6).every(f=>f.waiting&&f.direction===1&&f.distance===3))
  assert.equal(a.waiting,undefined)
  assert.throws(()=>holdShifts([{...a,state:{v:.001}},b],5),/moving/)
  const exit={x:0,z:0,len:10,half:3,ang:0}
  const hit=(x,z,ang=0)=>oppositeOverlap({x,z,ang},2,exit)
  assert.ok(hit(5,1)&&!hit(5,1.01)&&hit(5,2,Math.PI/2))
  assert.ok(!hit(12.3,-1)&&!hit(-2.3,-1)&&!hit(3,-4.01))
})
