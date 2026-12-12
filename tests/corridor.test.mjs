import assert from 'node:assert/strict'
import test from 'node:test'
import {compare,createLaneGraph,reserve} from '../dist/replay.mjs'
import {maps,read} from './fixture.mjs'
import {fixedRoutes,pieces,signals} from './routes.mjs'

test('trace only within a continuous source polyline, in either direction',()=>{
  const segment=(id,a,b,patch={})=>({id,a,b,way:1,part:id,count:2,one:false,...patch})
  const a=segment(1,[0,0],[8,0]),b=segment(2,[8,0],[18,2])
  const trace=(arcs,rules=[])=>createLaneGraph(arcs,rules).trace('1+/0',false)
  assert.deepEqual(trace([a,b]).points,[[0,0],[8,0],[18,2]])
  assert.deepEqual(createLaneGraph([a,b]).trace('2+/0',true).ids,['2+','1+'])
  assert.deepEqual(createLaneGraph([a,b]).trace('2-/0',false).ids,['2-','1-'])
  for(const patch of [{part:3},{way:2},{count:4},{one:true},{a:[8.1,0]},{b:[8,8]}]){
    assert.equal(trace([a,{...b,...patch}]).ids.length,1)
  }
  assert.equal(trace([a,b,segment(3,[8,0],[8,-1])]).reason,'相邻路口')
  const ban=[{kind:'no',from:'1+',to:'2+'}]
  assert.equal(trace([a,b],ban).reason,'禁止转向')
  assert.equal(createLaneGraph([a,b],ban).trace('2+/0',true).reason,'禁止转向')
})

test('same 363 movements and the original 27 collisions',t=>{
  const graph=createLaneGraph(maps.surveySegments(),[],signals)
  const stats=[[false,1],[true,1],[true,2],[true,3]].map(([strip,depth])=>({
    strip,depth,short:0,noBay:0,complete:0,edge:0,hits:0,clean:0,recovered:0,hardClean:0,reasons:{}
  }))
  const hard=[],extra=[]
  for(const [route,r] of fixedRoutes().entries())for(const j of graph.inspect(pieces(maps.stages(r))).junctions){
    const model=graph.intersection(j.node),base=compare(model,j.pairs[0].join('>'))
    const problem=base.separate.events.find(e=>e.kind==='接触')
    for(const row of stats){
      const out=reserve(model,base.ids,base.phases,{...row,search:graph.trace})
      const edge=out.events.some(e=>e.kind==='越出路缘'),hit=out.events.some(e=>e.kind==='接触')
      assert.ok(!out.events.some(e=>e.kind==='待核查'))
      const clean=out.completed&&!edge&&!hit
      if(out.completed){
        row.complete++
        assert.equal(out.events.filter(e=>e.kind==='绿').length,row.depth*base.ids.length)
        if(edge)row.edge++
        if(hit)row.hits++
        if(clean)row.clean++
        if(problem&&clean)row.hardClean++
        if(clean&&reserve(model,base.ids,base.phases,row).reason==='可用路段不足'){
          row.recovered++
          if(row.strip&&row.depth===1)extra.push([route,j.node,base.ids,out.extensions])
        }
      }else if(out.reason.startsWith('可用路段不足')){
        row.short++
        const stop=out.reason.split(' · ')[1]?.split('，')[0]??'宽度'
        row.reasons[stop]=(row.reasons[stop]||0)+1
      }else{
        assert.equal(out.reason,'缺少避让空间')
        row.noBay++
      }
      if(problem&&row.strip&&row.depth===1)hard.push({route,node:j.node,ids:base.ids,tick:problem.tick,
        guardedComplete:base.guarded.completed,extensions:out.extensions,reason:out.reason,edge,hit})
      for(let i=1;i<out.frames.length;i++)for(const [n,c] of out.frames[i].entries()){
        const prev=out.frames[i-1][n]
        assert.ok(Math.hypot(c.point[0]-prev.point[0],c.point[1]-prev.point[1])<=.801,j.node)
        if(c.granted)assert.ok(out.frames[i].every(q=>q.approach!==c.approach||q.row>=c.row||q.cleared))
      }
    }
  }
  t.diagnostic(JSON.stringify(stats))
  t.diagnostic(JSON.stringify(extra.slice(0,3)))
  assert.deepEqual(hard.map(({route,node,ids,tick,guardedComplete})=>({route,node,ids,tick,guardedComplete})),JSON.parse(read('docs/junction-failures.json')))
  if(process.env.COLLECT)console.log(JSON.stringify({stats,hard,extra}))
  else assert.deepEqual({stats,hard,extra},JSON.parse(read('docs/corridor.json')))
})
