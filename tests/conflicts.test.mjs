import assert from 'node:assert/strict'
import test from 'node:test'
import {createLaneGraph,checkPhases,light,trial,contact,crossing,overlaps,compare} from '../dist/replay.mjs'
import {maps,read} from './fixture.mjs'
import {fixedRoutes,pieces,signals} from './routes.mjs'

const arms=[[-30,0],[0,-30],[30,0],[0,30]].map((a,id)=>({id,a,b:[0,0],one:false,count:2}))
const cross=createLaneGraph(arms,[],[[1,2]]).intersection('0,0')
const east='0+/0>2-/0',south='1+/0>3-/0',west='2+/0>0-/0'
const has=(a,b)=>cross.zones.some(z=>[z.a,z.b].includes(a)&&[z.a,z.b].includes(b))
test('crossing, opposing, merging, restrictions and independent signal evidence',()=>{
  assert.equal(cross.paths.length,12)
  assert.equal(cross.signal,true)
  assert.equal(createLaneGraph(arms,[],[[6,0]]).intersection('0,0').signal,false)
  assert.ok(has(east,south)&&has(east,'1+/0>2-/0')&&!has(east,west))
  assert.ok(overlaps([-5,0],[5,0],[0,-5],[0,5]))
  assert.ok(overlaps([-5,0],[5,0],[-5,2],[5,2]))
  assert.ok(!overlaps([-5,0],[5,0],[-5,2.001],[5,2.001]))
  const p=cross.paths.find(p=>p.id===east)
  assert.deepEqual(p.line,[[-7.5,0],[-7.5,3.5]])
  assert.equal(p.length,15)
  const blocked=createLaneGraph(arms,[{kind:'no',from:'0+',to:'2-'}])
  const plan=blocked.intersection('0,0')
  assert.ok(!plan.paths.some(p=>p.id===east))
  assert.ok(checkPhases(plan.paths,plan.zones,[...plan.phases,[east]]).includes('unknown '+east))
  assert.equal(compare(plan,east),undefined)
})
test('green, yellow, all red, cycle boundary, simultaneous release and missing or duplicate movements',()=>{
  const groups=[[east,west],[south]]
  assert.deepEqual([0,39,40,49,50,59,60,119,120].map(t=>light(groups,east,t)),
    ['绿','绿','黄','黄','红','红','红','红','绿'])
  assert.equal(light(groups,south,60),'绿')
  assert.throws(()=>light(groups,east,-1))
  assert.deepEqual(checkPhases(cross.paths,cross.zones,cross.phases),[])
  const issues=checkPhases(cross.paths,cross.zones,[[east,south,east]])
  for(const key of ['conflict','missing','duplicate'])assert.ok(issues.some(x=>x.startsWith(key)))
})
test('two independent starts, red crossing and between-step contact probes',()=>{
  assert.equal(crossing(-2,-1,'红'),null)
  assert.equal(crossing(-1,0,'红'),'红')
  assert.equal(contact([-5,0],[5,0],[0,-5],[0,5]),true)
  assert.equal(contact([-5,0],[5,0],[0,-15],[0,-5]),false)
  const ids=[east,'3+/0>1-/0']
  const good=trial(cross,ids,[[east],[ids[1]]]),bad=trial(cross,ids,[ids])
  assert.deepEqual(good.events.map(e=>e.kind),['绿','绿'])
  assert.ok(good.completed&&good.frames[5][0].v>0&&good.frames[5][1].v===0)
  assert.ok(bad.events.some(e=>e.kind==='接触'))
  assert.equal(trial(cross,ids,[[east]]).completed,false)
  assert.throws(()=>trial(cross,[east,east]))
})
test('all Shanghai route movements, including short approaches and missing signal points',t=>{
  const g=createLaneGraph(maps.surveySegments(),[],signals),nodes=new Map()
  const totals={visits:0,signals:0,paths:0,zones:0,short:0,phases:0,pairs:0,agents:0,green:0,
    guardedContacts:0,unfinished:0,contacts:0,simultaneousContacts:0,unsupported:0}
  const failures=[]
  for(const [route,r] of fixedRoutes().entries()){
    const result=g.inspect(pieces(maps.stages(r)))
    assert.deepEqual(result.issues,[])
    for(const j of result.junctions){
      totals.visits++
      if(!nodes.has(j.node)){
        const model=g.intersection(j.node)
        nodes.set(j.node,model)
        totals.signals+=Number(model.signal)
        totals.paths+=model.paths.length
        totals.zones+=model.zones.length
        totals.short+=model.paths.filter(p=>p.short).length
        totals.phases+=model.phases.length
        assert.deepEqual(checkPhases(model.paths,model.zones,model.phases),[],j.node)
        for(const p of model.paths){
          assert.ok(p.length>0&&p.marks.every((m,i)=>!i||m>p.marks[i-1]))
          assert.ok(g.links.get(p.from).next.includes(p.to))
        }
      }
      assert.equal(j.legal,'unknown')
      const model=nodes.get(j.node),id=j.pairs[0].join('>')
      const sample=compare(model,id)
      if(!sample){totals.unsupported++;continue}
      const {ids,separate,together,guarded}=sample
      totals.pairs+=Number(ids.length===2)
      totals.agents+=ids.length
      assert.ok(separate.completed&&together.completed)
      totals.green+=separate.events.filter(e=>e.kind==='绿').length
      for(const [i,f] of separate.frames.entries())for(const [k,car] of f.entries()){
        if(!i)continue
        const prev=separate.frames[i-1][k]
        assert.ok(Math.hypot(...car.point.map((v,h)=>v-prev.point[h]))<=1+1e-8)
        assert.ok(car.v<=5&&Math.abs(car.v-prev.v)<=.8+1e-8)
      }
      for(const evt of separate.events)if(evt.kind==='接触'){
        if(!totals.contacts)t.diagnostic(JSON.stringify({node:j.node,ids,evt}))
        totals.contacts++
      }
      totals.guardedContacts+=guarded.events.filter(e=>e.kind==='接触').length
      totals.unfinished+=Number(!guarded.completed)
      assert.ok(!guarded.events.some(e=>e.kind==='红'||e.kind==='黄'))
      const collision=separate.events.find(e=>e.kind==='接触')
      if(collision||!guarded.completed||guarded.events.some(e=>e.kind==='接触'))
        failures.push({route,node:j.node,ids,tick:collision?.tick,guardedComplete:guarded.completed,
          guardedContact:guarded.events.find(e=>e.kind==='接触')?.tick})
      totals.simultaneousContacts+=together.events.filter(e=>e.kind==='接触').length
    }
  }
  t.diagnostic(JSON.stringify({nodes:nodes.size,...totals}))

  assert.deepEqual(JSON.parse(JSON.stringify(failures)),JSON.parse(read('docs/junction-failures.json')))
  assert.equal(totals.guardedContacts,0)
  assert.equal(totals.unfinished,18)
  assert.equal(totals.contacts,27)
  assert.equal(totals.simultaneousContacts,204)
  assert.equal(nodes.size,153)
  assert.equal(totals.visits,363)
  assert.equal(totals.green,totals.agents)
  assert.equal(totals.unsupported,0)
  assert.equal(totals.agents,700)
})
