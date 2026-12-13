import assert from 'node:assert/strict'
import test from 'node:test'
import {core,config} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {auditFootprint,laneFollower} from '../dist/replay.mjs'

const road={id:'e',index:0,len:20,marks:[0,20],pts:[[0,0],[20,0]],sections:[{one:true,count:1,width:4}]}
const frame=(x,z,ang=0,t=0)=>({id:'e',d:x,p:{x,z,ang},t})
const audit=frames=>auditFootprint([road],[{edge:road,d:10,offset:0}],t=>({color:t===.2?'红':'绿'}),frames)

test('stop bar is finite, checks each leading corner at the step-end phase',()=>{
  const a=audit([frame(7,0),frame(8,0,0,.2)])
  assert.equal(a.corners,2)
  assert.deepEqual(a.red.map(r=>[r.side,r.k,r.tick]),[[-.96,3,1],[.96,3,1]])
  const b=audit([frame(7,1.2),frame(8,1.2,0,.2)])
  assert.equal(b.corners,1)
  assert.equal(b.first.side,.96)
  const c=audit([frame(7,4),frame(8,4,0,.2)])
  assert.deepEqual(c.missed,[0])
  assert.equal(c.corners,0)
})
test('end cuts are separate from lateral excursions including intermediate rotation',()=>{
  const a=audit([frame(0,0),frame(20,0)])
  assert.equal(a.caps,2)
  assert.equal(a.outside,0)
  const b=audit([frame(5,0),frame(5,0,Math.PI)])
  assert.equal(b.outside,1)
  assert.equal(b.first.k,1)
  assert.throws(()=>audit([frame(NaN,0)]))
  assert.throws(()=>audit([frame(6,0),frame(5,0)]))
})
test('terminal arc uses measured vehicle motion and restores from full lock',()=>{
  const route={...fixedRoutes()[0],continuous:true}
  const {createRun,Network}=core(route)
  assert.equal(laneFollower(Network).terminal.side,1)
  const run=createRun()
  run.reset({route,runId:'bend',config:{...config,meeting:'priority',motion:'terminal'}})
  for(let t=0;t<3530;t++)assert.ok(run.step())
  const point=run.checkpoint()
  assert.ok(point.state.motion.remaining>0)
  function finish(){
    let prev=run.snapshot().frame
    while(run.step()){
      const f=run.snapshot().frame
      assert.ok(Math.hypot(f.p.x-prev.p.x,f.p.z-prev.p.z)<=.105*(prev.v+f.v)+1e-6)
      prev=f
    }
    return run.checkpoint()
  }
  const result=finish()
  assert.ok(result.state.done&&result.state.gear==='P'&&result.state.v===0)
  const e=Network.roads.at(-1),q=Network.drivingPoint(e,e.len),p=result.state.motion.p
  assert.ok(Math.hypot(p.x-q.x,p.z-q.z)<.02)
  run.restore(point)
  assert.deepEqual(finish(),result)
  run.dispose()
})

test('short entrance in heavy rain: reproduce both red corners and check earlier braking',()=>{
  const route={...fixedRoutes()[0],continuous:true}
  const {createSimulation}=core()
  for(const motion of ['integrated','terminal']){
    const {Trip,Network,StreetLife}=createSimulation(route)
    const state=Trip.create({...config,meeting:'priority',drive:'all',weather:'storm',motion})
    const frames=[]
    let braking=false
    for(let i=0;i<=1550;i++){
      const {id,d,t,reason}=state
      frames.push({id,d,t,p:Trip.pose(state)})
      if(id==='net4'&&reason?.includes('后续路段'))braking=true
      Trip.step(state)
    }
    const report=auditFootprint(Network.roads,StreetLife.signals,StreetLife.phase,frames)
    if(motion==='integrated')assert.deepEqual(report.red.map(q=>[q.id,q.tick,q.k,q.side]),[[0,1408,3,-.96],[0,1408,3,.96]])
    else {
      assert.ok(braking)
      assert.ok(report.lines>=1)
      assert.deepEqual(report.red,[])
    }
  }
})
