import assert from 'node:assert/strict'
import test from 'node:test'
import {createLaneGraph} from '../dist/replay.mjs'
import {maps,route} from './fixture.mjs'

const pieces=stages=>stages.flatMap(stage=>stage.flatMap(e=>e.coords.slice(1).map((b,i)=>({
  id:e.ids[i],a:maps.project(e.coords[i]),b:maps.project(b),name:e.name
}))))

test('Shanghai directed links are reciprocal, with unknown permissions preserved',t=>{
  const segments=maps.surveySegments(),graph=createLaneGraph(segments)
  for(const [id,{prev,next}] of graph.links){
    for(const target of next)assert.ok(graph.links.get(target).prev.includes(id))
    for(const origin of prev)assert.ok(graph.links.get(origin).next.includes(id))
  }
  for(const segment of segments){
    assert.equal(graph.links.has(segment.id+'-/0'),!segment.one)
  }
  const result=graph.inspect(pieces(maps.stages(route)))
  assert.equal(result.junctions.length,16)
  assert.ok(result.junctions.every(j=>j.legal==='unknown'&&j.pairs.length))
  assert.deepEqual(result.issues,[])
  t.diagnostic(JSON.stringify({segments:segments.length,arcs:graph.arcCount,lanes:graph.links.size}))
})

test('12 fixed offline routes, including all stage seams, without discarding failures',t=>{
  const graph=createLaneGraph(maps.surveySegments())
  const nodes=new Set(),seams=new Set()
  let visits=0
  for(let i=0;i<12;i++){
    const r=maps.offline([121.456,31.220+i*.0012],[121.477,31.234-i*.0012])
    const stages=maps.stages(r)
    for(let j=1;j<stages.length;j++){
      const start=stages[j][0].coords[0]
      assert.deepEqual(stages[j-1].at(-1).coords.at(-1),start)
      seams.add(start.join(','))
    }
    const report=graph.inspect(pieces(stages))
    assert.deepEqual(report.issues,[],'route '+i)
    for(const turn of report.junctions){
      nodes.add(turn.node)
      visits++
      assert.equal(turn.legal,'unknown')
      assert.ok(turn.entry&&turn.exit&&turn.pairs.length)
    }
  }
  assert.ok(nodes.size>=12&&seams.size>=10)
  t.diagnostic(JSON.stringify({visits,nodes:nodes.size,geometrySeams:seams.size}))
})

test('synthetic no/only rules remove links, detect wrong way, gap and missing IDs',()=>{
  const a={id:0,a:[-10,0],b:[0,0],count:2,one:true}
  const right={id:1,a:[0,0],b:[0,10],count:2,one:false}
  const left={id:2,a:[0,0],b:[0,-10],count:1,one:true}
  const segments=[a,right,left]
  const graph=createLaneGraph(segments)
  assert.equal(graph.inspect([a,right]).junctions[0].movement,'右转')
  assert.equal(graph.inspect([a,left]).junctions[0].movement,'左转')
  assert.equal(graph.inspect([a,right]).junctions[0].pairs.length,2)
  for(const rule of [{kind:'no',from:'0+',to:'1+'},{kind:'only',from:'0+',to:'2+'}]){
    const g=createLaneGraph(segments,[rule])
    assert.equal(g.inspect([a,right]).issues[0].reason,'forbidden')
    assert.deepEqual(g.inspect([a,left]).issues,[])
    assert.deepEqual(g.links.get('1+/0').prev.filter(k=>k.startsWith('0+')),[])
  }
  assert.throws(()=>createLaneGraph(segments,[{kind:'no',from:'0-',to:'1+'}]),/Disconnected/)
  assert.equal(graph.inspect([{...a,a:a.b,b:a.a}]).issues[0].reason,'wrongWay')
  assert.equal(graph.inspect([a,{...right,a:[0,1]}]).issues[0].reason,'gap')
  assert.equal(graph.inspect([{...a,id:99}]).issues[0].reason,'unknown')
  assert.equal(graph.inspect([{...a,b:[0,1]}]).issues[0].reason,'geometry')
})
