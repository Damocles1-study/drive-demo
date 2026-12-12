import {execFileSync} from 'node:child_process'
import {core,route,read} from './fixture.mjs'
import assert from 'node:assert/strict'
// Optional full-field comparison against the pinned pre-migration Git objects.
const revision='c636bbdb435f9c96447e38800865dba3490b5471'
const old=file=>execFileSync('git',['show',revision+':'+file],{encoding:'utf8',maxBuffer:20e6})
const files=[...old('test-worker.js').match(/importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
const original=new Function('self',files.map(old).join('\n;')+';return {Network,Trip,serializeSnapshot}')({workerRoute:route})
const {createRun}=core()
const {Trip,Network,serializeSnapshot}=original
const {rows:out,summary}=JSON.parse(read("docs/baseline.json")).node
assert.equal(out.length,12)
let total=0
const runner=createRun()
for(const {c} of out){
 const s=Trip.create(c)
 runner.reset({runId:String(c.seed),route,config:c})
 let tick=0
 do{
   if(tick){Trip.step(s);assert.equal(runner.step(),true)}
   assert.deepEqual(runner.snapshot().frame,serializeSnapshot(Network,Trip,s),c.seed+'/'+tick)
   tick++
 }while(!s.done&&s.t<1500)
 assert.equal(runner.step(),false)
 console.log(c.seed,tick)
 total+=tick
}
runner.dispose()
assert.equal(total,summary.total+out.length)
console.log('matched',total)
