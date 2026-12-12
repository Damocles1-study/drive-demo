import assert from 'node:assert/strict'
import test from 'node:test'
import {core,config} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation}=core()
const route={...fixedRoutes()[0],continuous:true}
const {StreetLife:life,Network}=createSimulation(route)
const ego={at:-100,v:0}
const car=(d,patch={})=>({id:'A',origin:0,d,speed:6,direction:1,cruise:6,type:'car',...patch})

test('both signal directions use the front edge, with bounded braking',()=>{
  const q=life.signals[0]
  const origin=Network.roads.slice(0,q.edge.index).reduce((n,e)=>n+e.len,0)
  for(const direction of [1,-1]){
    const line=origin+(direction===1?q.d:q.reverse)
    const a=car(line-direction*6,{direction,speed:6*direction})
    const stop=life.driverPlan(a,[],ego,25-q.offset,1,17)
    assert.equal(stop.action,'等灯')
    assert.equal(stop.next,5.2)
    assert.equal(life.driverPlan(a,[],ego,4-q.offset,1,17).next,6)
  }
})

test('prior-state following ignores names and array order, including stopped leaders',()=>{
  const a=Object.freeze(car(0))
  const lead=Object.freeze(car(9,{speed:0,id:'对向车9'}))
  const other=Object.freeze(car(7,{id:'B',direction:-1,speed:-4}))
  const plan=life.driverPlan(a,Object.freeze([a,lead,other]),ego,0,1,12)
  assert.equal(plan.action,'跟驰')
  assert.equal(plan.target,'对向车9')
  assert.equal(plan.next,5.2)
  assert.deepEqual(life.driverPlan(a,[other,lead,a],ego,0,1,12),plan)
  assert.equal(life.driverPlan(a,[other],ego,0,1,12).next,6)
})

test('waiting outside one lane must not give the next driver permission to enter an occupied lane',()=>{
  const edge=Network.roads[0],d=8,z=Network.section(edge,d).center
  const ped={id:'P',type:'ped',origin:0,d,z,speed:0,crossWait:'B',ang:0}
  const plan=p=>life.driverPlan(car(0),[p],ego,0,1,12)
  assert.equal(plan(ped).action,'让行人')
  assert.equal(plan({...ped,z:z+3}).next,6)
})

test('no numerical drift from changing the input order of previous agents',()=>{
  const run=flip=>{
    const {Trip}=createSimulation(route)
    const s=Trip.create({...config,meeting:'traffic'})
    const trace=[]
    for(let tick=0;tick<2000;tick++){
      if(flip)s.actors.reverse()
      Trip.step(s)
      trace.push(s.actors.map(a=>[a.id,a.x,a.pz,a.speed,a.action,a.crossWait]))
    }
    return trace
  }
  assert.deepEqual(run(false),run(true))
})
