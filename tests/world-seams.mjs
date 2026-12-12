// Cross original stage boundaries without changing projection. Replay the
// transition from a cloned pre-step state in an independent simulation.
import assert from 'node:assert/strict'
import {core,config,maps,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'

const {createSimulation,Trip:base}=core()
const crosswalk=process.argv.includes('--crosswalk')
const junction=process.argv.includes('--junction')
const results=[]
for(const [index,r] of fixedRoutes().entries()){
  const route={...r,continuous:true},parts=maps.stages(r)
  const seams=parts.slice(1).map((_,i)=>parts.slice(0,i+1).flat().length)
  for(const weather of Object.keys(base.climates)){
    const {Trip,Network}=createSimulation(route),other=createSimulation(route)
    const s=Trip.create({...config,weather,meeting:crosswalk?'crosswalk':junction?'junction':'world'})
    const row={index,weather,initial:0,returning:0,unexpected:[],crossings:[]}
    let oldAll=new Map(),oldView=new Set()
    while(!s.done&&s.t<1500){
      const {id,d,t,v,tracks}=s,p=Trip.pose(s),e=Network.byId[id]
      const check=seams.includes(e.index+1)&&e.len-d<=2.051?structuredClone(s):null
      Trip.step(s)
      const tick=Math.round(s.t/Trip.dt)
      const all=new Map(s.actors.concat(s.life.outside).map(a=>[a.id,a]))
      for(const a of s.actors){
        if(!(a.type==='ped'||a.direction)||oldView.has(a.id)||oldAll.has(a.id))continue
        if(tick===1)row.initial++
        else if(a.approach!==undefined)row.returning++
        else row.unexpected.push([tick,a.id])
      }
      if(id!==s.id&&seams.includes(Network.byId[s.id].index)){
        assert.ok(check)
        other.Trip.step(check)
        assert.deepEqual(check,s)
        const q=Trip.pose(s),step=Math.hypot(q.x-p.x,q.z-p.z)
        const common=[...all.values()].filter(a=>oldAll.has(a.id))
        const maxStep=Math.max(0,...common.map(a=>{
          const b=oldAll.get(a.id)
          return Math.hypot(a.x-b.x,a.pz-b.pz)
        }))
        const keys=[]
        for(const a of tracks)if(a.trackKey){
          const next=s.tracks.find(b=>b.id===a.id)
          if(next)keys.push([a.id,a.trackKey,next.trackKey])
        }
        assert.ok(s.v>0&&s.gear==='D'&&Math.abs(s.t-t-.2)<1e-6)
        row.crossings.push({tick,id:s.id,step,dv:s.v-v,common:common.length,maxStep,keys})
      }
      oldAll=all
      oldView=new Set(s.actors.map(a=>a.id))
    }
    assert.ok(s.done)
    assert.equal(row.crossings.length,seams.length)
    results.push(row)
  }
}
const json='[\n'+results.map(row=>JSON.stringify(row,(k,v)=>typeof v==='number'?+v.toFixed(5):v)).join(',\n')+'\n]\n'
const seams=results.flatMap(r=>r.crossings),keys=seams.flatMap(q=>q.keys)
console.error({initial:results.reduce((n,r)=>n+r.initial,0),returning:results.reduce((n,r)=>n+r.returning,0),
  unexpected:results.flatMap(r=>r.unexpected),seams:seams.length,maxEgo:Math.max(...seams.map(q=>q.step)),
  maxSpeedChange:Math.max(...seams.map(q=>Math.abs(q.dv))),common:seams.reduce((n,q)=>n+q.common,0),
  maxActor:Math.max(...seams.map(q=>q.maxStep)),keys:keys.length,changed:keys.filter(([,a,b])=>a!==b).length})
if(process.argv.includes('--collect'))process.stdout.write(json)
else assert.deepEqual(JSON.parse(json),JSON.parse(read(crosswalk?'docs/crosswalk-seams.json':junction?'docs/integration-seams.json':'docs/world-seams.json')))
