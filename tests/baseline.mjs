import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {read,config,route,worker,core} from './fixture.mjs'

const {Trip,Network,DriveChecks,StreetLife,MotorTracking}=core()
const rows=worker({route,config,stage:0})
assert.ok(rows.pop().finished)
assert.equal(rows.length,12)
assert.equal(Trip.dt,.2)
assert.equal(Network.stages.length,1)
const round=x=>+x.toFixed(5)
const stats=a=>a.length?{n:a.length,mean:round(a.reduce((x,y)=>x+y,0)/a.length),p95:round(a.toSorted((a,b)=>a-b)[Math.ceil(a.length*.95)-1]),max:round(Math.max(...a))}:null
const fde=[],ade=[],times=[],interventions=[]
let total=0, straight=0, guard=0, switches=0, matches=0, truncated=0, hard=0, signalPasses=0
function run(c,measure) {
  const s=Trip.create(c), history=[], ids=new Map(), hash=createHash('sha256')
  const t0=performance.now()
  while(!s.done&&s.t<1500){
    const v=s.v,id=s.id,d=s.d
    Trip.step(s)
    const p=Trip.pose(s)
    assert.equal(Math.round(s.t*10),(history.length+1)*2)
    assert.ok([s.v,s.d,p.x,p.z,p.ang,s.energy].every(Number.isFinite))
    history.push({tracks:s.tracks,actors:s.actors})
    hash.update(JSON.stringify([s.id,s.t,s.d,s.v,p,s.energy,s.mode,s.actors,s.tracks,s.rules]))
    if(!measure)continue
    total++
    straight+=Number(DriveChecks.laneEnvelope(Network.byId[s.id],s.d,p,c.body).straight)
    guard+=Number(s.mode==='近场占用停车')
    hard+=Number((v-s.v)/Trip.dt>4.6*Trip.climates[c.weather][2]*(c.body==='suv'?.92:1)+1e-6)
    if(s.mode==='近场占用停车'||(v-s.v)/Trip.dt>4.6*Trip.climates[c.weather][2]*(c.body==='suv'?.92:1)+1e-6)
      interventions.push({seed:c.seed,t:s.t,id:s.id,mode:s.mode,decel:round((v-s.v)/Trip.dt)})
    signalPasses+=StreetLife.signals.filter(q=>q.edge.id===id&&q.d>d+2.25&&s.id===id&&s.d+2.25>=q.d).length
    for(const a of s.tracks.filter(MotorTracking.motor)){
      if(ids.has(a.id)&&ids.get(a.id)!==a.trackKey)switches++
      ids.set(a.id,a.trackKey)
    }
    matches+=s.motorTracks.filter(t=>t.match?.at===s.t).length
  }
  if(measure){
    times.push(round(performance.now()-t0))
    // Future truth is only used here, after the simulation has ended.
    for(const [i,f] of history.entries())for(const a of f.tracks){
      if(!a.trackKey||!Number.isFinite(a.vx))continue
      const errors=[]
      for(let j=1;j<=10;j++){
        const b=history[i+j]?.actors.find(x=>x.id===a.id)
        if(!b)break
        errors.push(Math.hypot(a.x+a.vx*j*Trip.dt-b.x,a.pz+a.vz*j*Trip.dt-b.pz))
      }
      if(errors.length<10){truncated++;continue}
      fde.push(errors[9]);ade.push(errors.reduce((x,y)=>x+y,0)/10)
    }
  }
  return {t:s.t,done:s.done,digest:hash.digest('hex')}
}
for(const r of rows){
  const first=run(r.c,true)
  assert.deepEqual(run(r.c,false),first)
  assert.equal(first.t,r.t)
  assert.equal(first.done,r.done)
  r.digest=first.digest
  r.visible=round(r.visible)
  r.minMargin=r.minMargin===null?null:round(r.minMargin)
}
const probes=Object.fromEntries(['brake','junction','fleet','impact','dirty','sensor','visibility','surface'].map(probe=>{
  const [{rows}]=worker({route,config,probe})
  assert.equal(rows.length,2)
  return [probe,rows]
}))
// Positive controls keep collision and failing legacy scenarios observable.
const {Bench,Traffic,Journey}=new Function(['model','traffic','journey-model'].map(f=>read(f+'.js')).join('\n;')+';return {Bench,Traffic,Journey}')()
const impact=Journey.create({stress:'impact'})
while(!impact.done)Journey.step(impact)
const legacy={open:Bench.run('open',50,.4).phase,blocked:Bench.run('blocked',50,.4).phase,
  junction:Traffic.run('clear','predict','normal').mode,impact:impact.contact}
assert.equal(legacy.blocked,'触及施工线')
assert.ok(legacy.impact)
const car={type:'car',ang:0,x:0,y:0,pz:0}
assert.ok(DriveChecks.contact({x:0,z:0,h:0,ang:1},car,1.92))
assert.ok(!DriveChecks.contact({x:10,z:0,h:0,ang:1},car,1.92))
const summary={total,straight,guard,hard,signals:StreetLife.signals.length,signalPasses,switches,matches,truncated,ade:stats(ade),fde:stats(fde),legacy}
const result={summary,rows,probes,interventions}
console.log(JSON.stringify({...result,ms:stats(times)},null,2))
if(process.argv.includes('--check'))assert.deepEqual(result,JSON.parse(read('docs/baseline.json')).node)
assert.ok(straight&&signalPasses&&fde.length)
assert.ok(rows.every(r=>r.done&&!r.contacts.length&&!r.red&&!r.laneFrames))
