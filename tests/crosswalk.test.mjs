import test from 'node:test'
import assert from 'node:assert/strict'
import {core,config,maps,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createEdgeAudit} from '../dist/replay.mjs'

const routes=fixedRoutes().map(r=>({...r,continuous:true}))
const {createSimulation}=core()
const before=JSON.parse(read('docs/integration.json')).rows
const after=JSON.parse(read('docs/crosswalk.json')).rows

test('place only before departure, preserve walking intent and do not force an infeasible crossing',()=>{
  for(const [route,index,shift] of [[5,16,-3.5],[11,8,5.5]]){
    const {Trip,StreetLife}=createSimulation(routes[route])
    const start=meeting=>Trip.create({...config,meeting}).life.users
    const original=start('junction'),changed=start('crosswalk')
    const {placement,d,...rest}=changed[index]
    assert.equal(placement.shift,shift)
    assert.equal(d,original[index].d+shift)
    assert.equal(placement.from,original[index].d)
    assert.deepEqual({...rest,d:placement.from},original[index])
    assert.deepEqual(changed.filter((_,i)=>i!==index),original.filter((_,i)=>i!==index))
    const plan=StreetLife.junctions().plans.find(p=>p.node===placement.node)
    plan.nearSide=()=>true
    const fallback=start('crosswalk')[index]
    assert.equal(fallback.d,placement.from)
    assert.equal(fallback.placement.shift,0)
    for(const r of after.filter(r=>r.route===route)){
      const old=before.find(b=>b.route===route&&b.weather===r.weather)
      const request=b=>b.crossings.find(c=>c.node===placement.node)
      assert.equal(request(old).grant,undefined)
      assert.equal(request(old).firstBlock.target,r.placements[0].id)
      assert.ok(request(r).clear&&r.placements[0].passes>0)
    }
  }
})

test('end-of-trip observations never count as arrivals in the primary run',()=>{
  const cut=after.filter(r=>r.tail)
  assert.deepEqual(cut.map(r=>[r.route,r.weather,r.tail.ticks]),[[1,'drizzle',32],[1,'storm',8],[1,'fog',13]])
  for(const r of cut){
    const [late]=r.tail.requests
    assert.equal(r.crossings.find(c=>c.node===late.node).clear,undefined)
    assert.equal(late.clear,r.frames-1+r.tail.ticks)
    assert.deepEqual(r.tail.contacts,[])
    assert.deepEqual(r.tail.movement,[])
  }
})

test('flat ends, internal joins and a displaced body remain distinct',()=>{
  const {StreetLife,Network,DriveChecks}=createSimulation(routes[0])
  const plans=StreetLife.junctions().plans
  const check=createEdgeAudit(plans,Network.roads,DriveChecks.sizes)
  const cases=after[0].edges
  assert.deepEqual(cases.map(e=>[e.first.tick,e.covered.segment,e.join.tick,e.join.join,e.outside]),
    [[924,1673,926,1268,undefined],[1360,1673,1361,1268,undefined]])
  check.add({id:'net0',d:plans[0].station,cfg:{body:'suv'},actors:[],p:{x:1000,z:1000,ang:0}},0)
  const [event]=check.report()
  assert.ok(event.outside)
  assert.equal(event.samples,9)
  assert.equal(event.first.y,-1.025)
})

// Independently reconstruct the witness and check all finite source strips,
// including roads outside the route. Do not infer legal access from proximity.
test('replay every remaining first miss against the complete Shanghai segment list',()=>{
  const segments=maps.surveySegments()
  const cases=[]
  for(const r of after)for(const e of r.edges)if(e.outside){
    const {id,tick,k,x,y,q}=e.outside
    const {Trip}=createSimulation(routes[r.route])
    const s=Trip.create({...config,meeting:'crosswalk',weather:r.weather})
    const actor=()=>s.actors.concat(s.life.outside).find(a=>a.id===id)
    for(let i=1;i<tick;i++)Trip.step(s)
    const a=actor()
    Trip.step(s)
    const b=actor(),f=k/4,delta=b.ang-a.ang
    const angle=a.ang+f*Math.atan2(Math.sin(delta),Math.cos(delta))
    const east=a.x+f*(b.x-a.x)+x*Math.cos(angle)-y*Math.sin(angle)
    const south=a.pz+f*(b.pz-a.pz)+x*Math.sin(angle)+y*Math.cos(angle)
    assert.ok(Math.hypot(q[0]-east,q[1]-south)<.00001)
    let excess=Infinity,segment
    for(const road of segments){
      const [u,v]=road.a,dx=road.b[0]-u,dz=road.b[1]-v
      const dot=(east-u)*dx+(south-v)*dz
      if(dot<0||dot>dx*dx+dz*dz)continue
      const gap=Math.abs((east-u)*dz-(south-v)*dx)/Math.hypot(dx,dz)-road.width/2
      if(gap<excess){excess=gap;segment=road.id}
    }
    cases.push({route:r.route,weather:r.weather,id,tick,segment,excess,entry:b.approach!==undefined})
    assert.ok(excess>0)
  }
  console.table(cases)
  assert.deepEqual(cases.map(c=>c.segment),[...Array(6).fill(8),...Array(6).fill(837),2062])
  assert.equal(cases.filter(c=>c.entry).length,6)
})
