import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit,searchTurn,auditFootprint,oppositeOverlap,holdShifts} from '../dist/replay.mjs'

const {createRelay}=core(),route={...fixedRoutes()[0],continuous:true}
const source=JSON.parse(read('docs/envelope.json'))
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')

// Use the nearer of the two finite road axes for StreetLife queries only.
// At a hairpin this coordinate may switch abruptly. It is never an odometer.
function project(N,p){
  return N.roads.slice(-2).map(e=>{
    const from=e.marks.at(-2),a=N.sample(e,e.len)
    const dx=p.x-a.x,dz=p.z-a.z,c=Math.cos(a.ang),s=Math.sin(a.ang)
    const d=Math.max(from,Math.min(e.len,e.len+dx*c+dz*s))
    const lat=dz*c-dx*s
    return {e,d,lat,error:Math.hypot(lat,e.len+dx*c+dz*s-d)}
  }).sort((a,b)=>a.error-b.error)[0]
}

function replay(r,best,width,grip,hold,challenge){
  const {Network:N,StreetLife:life,DriveChecks:checks}=r
  const s=structuredClone(r.state),start=Math.round(s.t*5)
  const entry=N.roads.at(-2),exit=N.roads.at(-1),section=exit.sections[0]
  assert.ok(entry.sections.at(-1).one&&!section.one&&section.count===2&&exit.sections.length===1)
  const to=N.roads.reduce((m,e)=>m+e.len,0),from=to-exit.len
  if(challenge?.type==='car'){
    s.life.users.push({type:'car',d:to+4*challenge.delay,oncoming:{from,to},phase:0})
  }else if(challenge?.type==='ped'){
    s.life.users.push({type:'ped',roadside:4.8,d:from+challenge.offset,v:1,phase:challenge.phase})
  }
  const strip={...N.sample(exit,0),len:exit.len,half:section.width/2}
  const audit=createAudit(checks.sizes),samples=[],segments=[],passes=[],requests=[]
  const lines=life.signals.map(q=>{
    const origin=N.roads.slice(0,q.edge.index).reduce((a,e)=>a+e.len,0)
    return {forward:origin+q.d,reverse:origin+q.reverse,offset:q.offset}
  })
  const nearLines=life.signals.filter(q=>q.edge.id===exit.id||q.edge.id===entry.id&&q.d>=s.d-5)
  const previous=new Map()
  let forward=0,reverse=0,switches=0,opposite=0,firstOpposite=null,maxStationStep=0
  const relative=()=>s.id===exit.id?s.d:s.d-entry.len
  function sample(stage){
    const tick=start+samples.length,p=r.Trip.pose(s),actors=s.actors.concat(s.life.outside)
    assert.ok(Math.abs(s.t*5-tick)<1e-7)
    audit.add({p,actors,cfg:s.cfg,mode:stage})
    samples.push({p,t:s.t,id:exit.id,d:0})
    if(segments.at(-1)?.stage!==stage)
      segments.push({stage,from:tick,to:tick,opposite:0,close:0,yields:0,nearest:null})
    const part=segments.at(-1)
    part.to=tick
    if(oppositeOverlap(p,width,strip)){
      part.opposite++
      opposite++
      firstOpposite??=tick
    }
    for(const a of actors){
      const distance=Math.hypot(p.x-a.x,p.z-a.pz)
      if(distance<=10)part.close++
      if(!part.nearest||distance<part.nearest.metres)part.nearest={id:a.id,tick,metres:distance}
      if(a.target==='自车'||a.crossWait==='自车'||a.yieldTo==='自车')part.yields++
      const old=previous.get(a.id)
      if(!old)continue
      if(a.direction){
        const dir=a.direction,half=checks.sizes[a.type][0]/2
        for(const line of lines){
          const station=dir>0?line.forward:line.reverse
          if(dir*(station-old.origin-old.d)>half&&dir*(station-a.origin-a.d)<=half)
            passes.push({tick,id:a.id,color:life.phase(s.t,line.offset).color})
        }
      }else if(a.cross!==undefined&&old.progress< -2.2&&a.progress>=-2.2){
        passes.push({tick,id:a.id,color:a.color})
      }
    }
    previous.clear()
    for(const a of actors)previous.set(a.id,a)
  }
  function advance(frame,stage){
    const prior=s.actors,station=relative()
    s.actors=[]
    s.t=+(s.t+.2).toFixed(1)
    s.siren=null
    // Existing follower model assumes forward speed. Give no forward
    // braking credit while reversing. The audit still uses actual poses.
    if(s.gear==='R')s.v=0
    const note=(value,action)=>requests.push({tick:Math.round(s.t*5),value,action})
    life.apply(s,N.byId[s.id],{stop:note,limit:note},s.lat,prior,grip)
    const {v,steer,...p}=frame.state
    const {e,d,lat}=project(N,p)
    Object.assign(s,{id:e.id,d,lat,v,steer,gear:frame.direction===1?'D':'R'})
    s.motion.p={h:0,...p}
    maxStationStep=Math.max(maxStationStep,Math.abs(relative()-station))
    sample(stage)
  }
  sample('approach')
  const path=holdShifts(best.frames,hold)
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i]
    if(a.direction!==b.direction){
      assert.equal(a.state.v,0)
      switches++
    }
    const distance=b.distance-a.distance
    assert.ok(distance>=0)
    if(b.direction<0)reverse+=distance
    else forward+=distance
    const stage=b.waiting?(b.direction>0?'waitR':'waitD'):
      distance>0?(b.direction<0?'reverse':'forward'):
      Math.abs(b.state.steer-a.state.steer)>1e-9?'steer'+(b.direction<0?'R':'D'):'stop'
    advance(b,stage)
  }
  assert.equal(s.v,0)
  assert.ok(Math.abs(s.steer)<1e-8)
  assert.equal(switches,2)
  assert.ok(Math.abs(reverse-best.reversed)<1e-8)
  assert.equal(s.km,r.state.km)
  // Keep the audit window at the corner for the entire manoeuvre.
  const sweep=auditFootprint(N.roads,life.signals,life.phase,samples,width)
  const {frames,steps,jumps,unknown,findings}=audit.report()
  assert.equal(frames,best.frames.length+hold*switches)
  assert.deepEqual(unknown,[])
  return {hold,frames,steps,forward,reverse,maxStationStep,opposite,firstOpposite,
    localSignals:nearLines.length,egoCorners:sweep.corners,egoRed:sweep.red,egoYellow:sweep.yellow,passes,requests,
    rejected:s.life.rejected-r.state.life.rejected,findings,jumps,segments}
}

function fork(row){
  const {weather,body,drive,inside}=row
  const input={...config,weather,body,drive,meeting:'priority',motion:'terminal'}
  const relay=createRelay(route,input),r={}
  relay.install(r,0)
  r.state=r.Trip.create(input)
  for(let i=0;i<inside.tick;i++){
    assert.ok(!r.state.done)
    r.Trip.step(r.state)
    relay.advance(r)
  }
  const {Network:N,Trip,state:s}=r,exit=N.roads.at(-1)
  const width=body==='sedan'?1.92:2.05,up=1.8*({front:.93,rear:.86,all:1}[drive])
  const grip=Trip.climates[weather][2],down=4.6*grip*(body==='suv'?.92:1)
  const first={p:Trip.pose(s),d:s.d,id:s.id,steer:s.steer,v:s.v}
  const {best}=searchTurn(N.roads,[first],N.drivingPoint(exit,exit.len),width,up,down)
  assert.equal(digest(best.frames),inside.sha256)
  const before=structuredClone(s)
  const runs=[0,5].map(hold=>replay(r,best,width,grip,hold))
  const challenges=[]
  if(weather==='soft'&&body==='sedan'&&drive==='front'){
    // Synthetic users are not part of the original fixture or counted as baseline runs.
    for(const user of [{type:'car',delay:20},{type:'ped',offset:-3,phase:11},{type:'ped',offset:5,phase:10}]){
      const trials=[0,5].map(hold=>replay(r,best,width,grip,hold,user))
      challenges.push({user,trials})
      console.error(user,trials.map(t=>[t.findings,t.segments.reduce((n,p)=>n+p.yields,0)]))
    }
    assert.ok(challenges[0].trials.every(t=>t.segments.some(p=>p.yields)))
    const hit=challenges[1].trials[1].findings[0]
    assert.ok(hit.ids.includes('自车')&&hit.types.includes('ped')&&!hit.jump&&hit.tick===102)
  }
  assert.deepEqual(s,before)
  console.error(body,drive,weather,inside.tick,runs.map(x=>[x.frames,x.opposite,x.findings.length,x.requests.length]))
  return {body,drive,weather,tick:inside.tick,runs,challenges}
}
assert.equal(source.rows[0].inside.tick,3502)
const rows=source.rows.map(fork)
assert.equal(rows.length,36)
const result={route:0,input:source.input,rightOfWay:null,rows}
if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,2))
else assert.deepEqual(result,JSON.parse(read('docs/turn-traffic.json')))
