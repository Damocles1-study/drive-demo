// Shadow evaluation only. Keep the legacy trip in control and verify its digest.
import assert from 'node:assert/strict'
import vm from 'node:vm'
import {createHash} from 'node:crypto'
import {writeFileSync} from 'node:fs'
import {core,read} from './fixture.mjs'

const {Trip,MotorTracking}=core()
const base=JSON.parse(read('docs/baseline.json')).node
const code=read('perception.js')
const empty=()=>({eligible:0,windows:0,truncated:0,switches:0,turn:0,slow:0,topADE:0,cvADE:0,minADE:0,topFDE:0,cvFDE:0,minFDE:0})
function run({c,digest}){
  const decide=vm.runInNewContext(code+';DrivePerception.controller()')
  const state=Trip.create(c),hash=createHash('sha256')
  const history=[],ids=new Map(),stats=empty()
  let seed=c.seed,worst=null
  const noise=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**31-1)*Math.sqrt(3)*.06
  while(!state.done&&state.t<1500){
    Trip.step(state)
    const {id,t,d,v,energy,mode,actors,tracks,rules}=state,p=Trip.pose(state)
    hash.update(JSON.stringify([id,t,d,v,p,energy,mode,actors,tracks,rules]))
    const visible=tracks.filter(MotorTracking.motor)
    const tick=history.length,prior=history.at(-1)
    const points=visible.map(a=>({x:a.x+noise(),z:a.pz+noise(),sigma:.06,pedestrian:.06}))
    const {estimates}=decide({tick,ego:{x:p.x,v},line:null,scan:prior?.scan??null})
    history.push({actors,ids:visible.map(a=>a.id),estimates,scan:{points,capture:tick,available:tick+1,light:null}})
  }
  assert.equal(hash.digest('hex'),digest)
  for(let i=1;i<history.length;i++){
    const f=history[i],observed=history[i-1].ids
    stats.eligible+=observed.length
    for(const tr of f.estimates){
      if(tr.index<0)continue
      const id=observed[tr.index]
      if(ids.has(id)&&ids.get(id)!==tr.key)stats.switches++
      ids.set(id,tr.key)
      if(tr.hits<2)continue
      const actual=Array.from({length:10},(_,j)=>history[i+j+1]?.actors.find(a=>a.id===id))
      if(actual.some(a=>!a)){stats.truncated++;continue}
      const errors=tr.modes.map(m=>{
        const ds=m.path.map((p,j)=>Math.hypot(p.x-actual[j].x,p.z-actual[j].pz))
        return {ADE:ds.reduce((a,b)=>a+b,0)/10,FDE:ds[9]}
      })
      stats.windows++
      stats.slow+=Number(tr.top===1);stats.turn+=Number(tr.top===2)
      for(const name of ['ADE','FDE']){
        stats['top'+name]+=errors[tr.top][name]
        stats['cv'+name]+=errors[0][name]
        stats['min'+name]+=Math.min(...errors.map(m=>m[name]))
      }
      const loss=errors[tr.top].FDE-errors[0].FDE
      if(!worst||loss>worst.loss)worst={tick:i+1,id,loss,errors}
    }
  }
  return {input:c,digest,stats,worst}
}
const rows=base.rows.map(run),total=empty()
for(const {stats} of rows)for(const k of Object.keys(stats))total[k]+=stats[k]
assert.ok(total.windows>0)
const average=Object.fromEntries(Object.entries(total).filter(([k])=>k.endsWith('DE')).map(([k,v])=>[k,v/total.windows]))
const result={noiseM:.06,delayMs:200,total,average,rows}
console.log({total,average})
const path=process.argv.includes('--first')?'docs/perception-city-first.json':'docs/perception-city.json'
if(process.argv.includes('--write'))writeFileSync(path,JSON.stringify(result,null,2)+'\n')
else assert.deepEqual(structuredClone(result),JSON.parse(read(path)))
