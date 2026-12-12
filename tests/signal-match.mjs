import {core,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import assert from 'node:assert/strict'

const {createSimulation}=core()
const rows=[]
for(const [route,r] of fixedRoutes().entries()){
  const {Roadside,StreetLife}=createSimulation({...r,continuous:true})
  const excluded=[]
  assert.deepEqual(Roadside.planSignals(excluded),StreetLife.signals)
  for(const q of StreetLife.junctions().rows){
    if(q.reason!=='主行程未设对应灯')continue
    const found=excluded.find(e=>e.node===q.node&&Math.abs(e.station-q.station)<.05)
    rows.push({route,node:q.node,reason:found?.reason??'未匹配道路投影'})
  }
}
assert.equal(rows.length,37)
console.error(Object.entries(Object.groupBy(rows,q=>q.reason)).map(([k,a])=>[k,a.length]))
if(process.argv.includes('--collect'))console.log(JSON.stringify(rows,null,2))
else assert.deepEqual(rows,JSON.parse(read('docs/signal-match.json')))
