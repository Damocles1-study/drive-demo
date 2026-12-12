import assert from 'node:assert/strict'
import test from 'node:test'
import {bodyContact,compare,createLaneGraph,reserve,sweptContact} from '../dist/replay.mjs'
import {maps} from './fixture.mjs'
import {fixedRoutes,pieces,signals} from './routes.mjs'

const graph=createLaneGraph(maps.surveySegments(),[],signals)
const node=graph.intersection('-993.51,694.92')
const {ids,phases}=compare(node,'1579+/0>1580+/0')
test('rectangle reaches beyond disc, rotated and between-step collisions',()=>{
  const p=(x,y=0,angle=0)=>({point:[x,y],angle})
  assert.ok(bodyContact(p(0),p(4.3)))
  assert.ok(!bodyContact(p(0),p(4.41)))
  assert.ok(bodyContact(p(0),p(0,3,Math.PI/2)))
  assert.ok(!bodyContact(p(0),p(0,3.2,Math.PI/2)))
  assert.ok(sweptContact(p(-7),p(7),p(0),p(0)))
  assert.ok(!sweptContact(p(-7,3),p(7,3),p(0),p(0)))
})
test('shared narrow road: no inferred waiting space, limited visibility, clearance and release',()=>{
  assert.equal(reserve(node,ids,phases).reason,'缺少避让空间')
  assert.equal(reserve(node,ids,phases,{strip:true,visibility:8}).reason,'视距不足')
  assert.equal(reserve(node,ids,phases,{strip:true,depth:3}).reason,'可用路段不足')
  const trial=reserve(node,ids,phases,{strip:true})
  assert.ok(trial.completed)
  assert.deepEqual(trial.events.map(e=>e.kind),['授权','绿','释放','授权','绿','释放'])
  assert.equal(trial.frames[1][0].v,0)
  assert.ok(trial.frames[2][0].v>0)
  const released=trial.frames[trial.events[2].tick][0]
  const path=node.paths.find(p=>p.id===ids[0])
  assert.ok(released.d>=path.length+trial.setback+4.4)
  assert.throws(()=>reserve(node,ids,[],{}))
  assert.throws(()=>reserve(node,ids,phases,{depth:4}))
  assert.throws(()=>reserve(node,['bogus'],phases))
})
test('all 363 movements, both strip assumptions, 1–3 cars per approach',t=>{
  const stats=[{strip:false,depth:1},{strip:true,depth:1},{strip:true,depth:2},{strip:true,depth:3}]
    .map(o=>({...o,complete:0,short:0,noBay:0,timeout:0,agents:0,exits:0,priorHitsCompleted:0,priorDeadlocksCompleted:0}))
  const models=new Map()
  for(const r of fixedRoutes())for(const j of graph.inspect(pieces(maps.stages(r))).junctions){
    if(!models.has(j.node))models.set(j.node,graph.intersection(j.node))
    const m=models.get(j.node),base=compare(m,j.pairs[0].join('>'))
    for(const row of stats){
      const out=reserve(m,base.ids,base.phases,row)
      row.agents+=out.frames[0].length
      if(out.completed){
        row.complete++
        if(!base.guarded.completed)row.priorDeadlocksCompleted++
        if(base.separate.events.some(e=>e.kind==='接触'))row.priorHitsCompleted++
      }else if(out.reason==='可用路段不足')row.short++
      else if(out.reason==='缺少避让空间')row.noBay++
      else row.timeout++
      let owner
      for(const e of out.events){
        if(e.kind==='授权'){assert.equal(owner,undefined);owner=e.id}
        else if(e.kind==='释放'){assert.equal(e.id,owner);owner=undefined;row.exits++}
        else{assert.equal(e.kind,'绿');assert.equal(e.id,owner)}
      }
      if(out.completed)assert.equal(out.events.filter(e=>e.kind==='绿').length,out.frames[0].length)
      for(let i=1;i<out.frames.length;i++)for(const [n,c] of out.frames[i].entries()){
        const prev=out.frames[i-1][n]
        assert.ok(Math.hypot(c.point[0]-prev.point[0],c.point[1]-prev.point[1])<=.801)
        assert.ok(c.v<=4&&Math.abs(c.v-prev.v)<=.400001)
        if(c.granted&&c.row>0)assert.ok(out.frames[i].filter(q=>q.approach===c.approach&&q.row<c.row).every(q=>q.cleared))
      }
    }
  }
  t.diagnostic(JSON.stringify(stats))
  for(const row of stats){
    assert.equal(row.agents,row.depth*700)
    assert.equal(row.complete+row.short+row.noBay,363)
  }
  assert.deepEqual(stats.map(r=>r.complete),[119,135,88,81])
  assert.equal(stats[1].priorHitsCompleted,11)
  assert.equal(stats[1].priorDeadlocksCompleted,6)
})
