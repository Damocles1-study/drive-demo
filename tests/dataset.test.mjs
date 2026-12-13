import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {manifest,load,checkRights,verify,clean,audit} from './ngsim.mjs'
import {history,forecast,freeze} from './forecast.mjs'

const base='.private/ngsim-v1/'
const {clips}=load()
test('reject missing rights, site substitution and changed bytes',()=>{
  const meta=JSON.parse(readFileSync(base+'meta.json'))
  assert.throws(()=>checkRights({...manifest,licenseId:null},meta))
  assert.throws(()=>checkRights(manifest,{...meta,license:{}}))
  const source=manifest.sources[0],csv=readFileSync(base+source.site+'.csv','utf8')
  assert.throws(()=>verify(csv+' ',source),/source drift/)
  assert.throws(()=>clean(csv.replace('us-101','i-80'),source))
  assert.throws(()=>clean(csv.replace(/"\d+\.\d+"/,'"NaN"'),source))
  const [,row]=csv.split('\n')
  const damaged=clean(csv.trimEnd()+'\n'+row,source)
  assert.ok(damaged.summary.rejected.partial>clean(csv,source).summary.rejected.partial)
})
test('detect split reuse, repeated frames, copied paths and unlicensed clips',()=>{
  const a=clips[0],b=clips.at(-1)
  assert.ok(audit([a,{...a,role:'test'}]).splitOverlap)
  assert.ok(audit([a,{...b,points:a.points}]).splitOverlap)
  assert.ok(audit([a,{...a,id:0,key:'other',points:a.points.map(p=>({...p,x:p.x+1}))}]).splitOverlap)
  assert.equal(audit([{...a,license:''}]).unlicensed,1)
  assert.equal(audit([{...a,source:b.source}]).unlicensed,1)
})
test('test futures cannot select parameters or affect the forecast',()=>{
  const original=freeze(clips),altered=structuredClone(clips)
  for(const c of altered.filter(c=>c.role==='test'))for(const p of c.points.slice(21))p.x+=1000
  const changed=freeze(altered)
  assert.notDeepEqual(original.split,changed.split)
  assert.deepEqual(original.model,changed.model)
  assert.deepEqual(original.candidates,changed.candidates)
  assert.deepEqual(original.calibration,changed.calibration)
  assert.deepEqual(forecast(history(clips.at(-1)),original.model),forecast(history(altered.at(-1)),changed.model))
})
test('two-second extrapolation preserves constant speed and units',()=>{
  const h=Array.from({length:21},(_,i)=>({x:i*2,z:-i}))
  assert.deepEqual(forecast(h,{n:7,scale:1}).at(-1),{x:60,z:-30})
  assert.throws(()=>forecast([...h,h[0]],{n:7,scale:1}))
})
