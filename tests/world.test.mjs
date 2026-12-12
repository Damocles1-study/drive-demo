import assert from 'node:assert/strict'
import test from 'node:test'
import {createAudit} from '../dist/replay.mjs'
import {config,core} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation,createRun}=core()
const routes=fixedRoutes().map(route=>({...route,continuous:true}))

test('original entry and displacement failures remain independently reproducible',()=>{
  for(const [route,weather,tick,mode] of [[1,'storm',1286,'近距出现保护'],[1,'fog',1286,'近距出现保护'],
    [9,'storm',3552,'近距出现保护'],[11,'soft',2740,null]]){
    const {Trip}=createSimulation(routes[route])
    const s=Trip.create({...config,meeting:'traffic',weather})
    for(let i=1;i<tick;i++)Trip.step(s)
    const p=Trip.pose(s),d=s.d
    Trip.step(s)
    if(mode)assert.equal(s.mode,mode)
    else{
      assert.ok(s.d-d<=2)
      assert.equal(Math.hypot(Trip.pose(s).x-p.x,Trip.pose(s).z-p.z).toFixed(5),'2.05919')
    }
    if(route===9)assert.equal(s.life.rejected,1)
  }
})

test('route 9 keeps both participants active before entering the view',()=>{
  const {Trip}=createSimulation(routes[9])
  const s=Trip.create({...config,meeting:'world',weather:'glare'})
  const ids=['对向车35','过街行人21']
  let previous=new Map(),warm=new Set()
  for(let i=0;i<2000;i++){
    Trip.step(s)
    const all=new Map([...s.actors,...s.life.outside].map(a=>[a.id,a]))
    for(const id of ids){
      const a=all.get(id)
      assert.ok(a)
      if(!i)assert.ok(s.life.outside.includes(a))
      if(s.actors.includes(a)&&!warm.has(id)){
        const p=previous.get(id)
        assert.ok(Math.hypot(a.x-p.x,a.pz-p.pz)<=2.05)
        warm.add(id)
      }
    }
    previous=all
  }
  assert.equal(warm.size,2)
})

test('same crossing goals and cone positions, bounded speed and a positive control beyond view',()=>{
  const {Trip,DriveChecks}=createSimulation(routes[3])
  const s=Trip.create({...config,meeting:'world'})
  const old=Trip.create({...config,meeting:'traffic'})
  const walker=s.life.users[21],route=walker.bypass
  assert.ok(route.length>route.original)
  assert.equal(walker.d,old.life.users[21].d)
  for(const sign of [-1,1])assert.ok(route.path.some(q=>Math.abs(q.z-sign*(walker.roadside+.9))<.001&&Math.abs(q.d-walker.d)<.03))
  assert.equal(s.life.users.find(u=>u.type==='works').d,old.life.users.find(u=>u.type==='works').d)
  const audit=createAudit(DriveChecks.sizes)
  let prev
  for(let i=0;i<200;i++){
    Trip.step(s)
    const a=s.life.outside.find(a=>a.id==='过街行人22')
    const cones=s.life.outside.filter(a=>a.type==='cone')
    assert.equal(cones.length,4)
    if(prev)assert.ok(Math.hypot(a.x-prev.x,a.pz-prev.pz)<=walker.v*Trip.dt+.0001)
    prev=a
    const actors=s.actors.concat(s.life.outside)
    if(i===199)actors.push({...cones[0],id:'重叠正例'})
    audit.add({p:Trip.pose(s),actors,cfg:s.cfg,mode:s.mode})
  }
  assert.deepEqual(audit.report().findings.map(f=>[f.tick,f.ids]),[[199,['施工锥桶0','重叠正例']]])
})

test('audit includes offscreen records only on request and replays the same checkpoint',()=>{
  const run=createRun()
  run.reset({runId:'world',route:routes[3],config:{...config,meeting:'world'}})
  for(let i=0;i<128;i++)run.step()
  const point=run.checkpoint()
  assert.equal(run.snapshot().frame.outside,undefined)
  function advance(){
    for(let i=0;i<110;i++)run.step()
    return run.snapshot(true).frame
  }
  const frame=advance()
  assert.ok(frame.outside.some(a=>a.extra>0))
  run.restore(point)
  assert.deepEqual(advance(),frame)
  run.dispose()
})
