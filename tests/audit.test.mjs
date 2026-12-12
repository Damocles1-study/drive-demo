import test from 'node:test'
import assert from 'node:assert/strict'
import {sweep,createAudit} from '../dist/replay.mjs'
import {core} from './fixture.mjs'

const {StreetLife,DriveChecks}=core()
const q=(x,z=0,ang=0,h=0)=>({x,z,ang,h,l:2.2,w:.96})
test('swept boxes detect translation, rotation and height changes, preserve near misses',()=>{
  const a=q(0)
  assert.equal(sweep(a,a,q(4.39),q(4.39)),'endpoint')
  assert.equal(sweep(a,a,q(-13),q(7)),'between')
  assert.equal(sweep(a,a,q(-10,1.921),q(10,1.921)),'clear')
  assert.equal(sweep(a,a,q(0,2.5,-1),q(0,2.5,1)),'endpoint')
  assert.equal(sweep(a,a,q(0,2.8,0),q(0,2.8,Math.PI)),'between')
  assert.equal(sweep(a,a,q(0,2.8,3.13),q(0,2.8,-3.13)),'clear')
  assert.equal(sweep(a,a,q(0,0,0,2),q(0,0,0,2)),'clear')
  assert.equal(sweep(a,a,q(0,0,0,2),q(0,0,0,-3)),'between')
})
test('all pairs include spawns, skip missing intervals and retain first hit by ID',()=>{
  const audit=createAudit(DriveChecks.sizes)
  const actor=(id,x,type='car')=>({x,pz:0,y:0,ang:0,id,type})
  const frame=(...actors)=>audit.add({p:q(-40),actors,mode:'',cfg:{}})
  const walker=actor('P',0,'ped'),a=actor('A',-8),b=actor('B',-7)
  frame(walker,a,b)
  frame(walker,actor('A',8))
  frame(walker,actor('B',8))
  frame(actor('A',0),walker,actor('B',8),actor('X',10,'unknown'))
  const r=audit.report()
  assert.deepEqual(r.findings.map(f=>[f.tick,f.ids,f.kind]),[[0,['A','B'],'endpoint'],[1,['A','P'],'between']])
  assert.equal(r.findings[1].jump,true)
  assert.deepEqual(r.unknown,['unknown'])
  assert.throws(()=>frame(a,a))
})
test('mutual view excludes rear, distant and occluded traffic',()=>{
  const p=q(3000),a={id:'A',x:3020,pz:0,ang:Math.PI,type:'car'}
  assert.equal(StreetLife.mutualView(p,a,[a],30),'互见')
  assert.equal(StreetLife.mutualView(p,a,[],18),'距离')
  assert.equal(StreetLife.mutualView(p,{...a,ang:0},[],30),'视角')
  assert.equal(StreetLife.mutualView(p,a,[a,{...a,id:'B',x:3010}],30),'车辆')
})
test('opposing speed ramps stay within 2 m/s² traction and weather braking bounds',()=>{
  for(const b of [2.32,4])for(const target of [4,7]){
    let v=target,d=18
    for(let tick=0;tick<60;tick++){
      const w=StreetLife.approachSpeed(v,target,b,d)
      assert.ok(w>=0&&w<=target&&w>=v-b*.2-1e-9&&w<=v+.4+1e-9)
      d-=(w+v)*.1;v=w
    }
    assert.equal(v,0)
    assert.ok(Math.abs(d)<.025)
    assert.equal(StreetLife.approachSpeed(v,target,b,Infinity),.4)
  }
})
