import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit,searchTurn,auditFootprint,oppositeOverlap,holdShifts,integrate} from '../dist/replay.mjs'

import {pedestrianMemory} from './turn-memory.mjs'
import {giveWay} from './turn-yield.mjs'
const clips=process.argv.includes('--clips')?[]:null
const mode=['cooperate','yield','walk'].find(name=>process.argv.includes('--'+name))??'original'
const parked=process.argv.includes('--parked')
const clearance=process.argv.includes('--clearance')
const memory=process.argv.includes('--memory')
const extended=memory||process.argv.includes('--after-stop')||clearance||parked
if(extended)assert.equal(mode,'cooperate')
const guarded=mode==='yield'||mode==='cooperate'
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
  const previous=new Map(),interventions=[]
  const begin=s.d-entry.len
  const ratio=(exit.len-2.35-begin)/(best.frames.at(-1).distance-2*best.reversed)
  if(mode!=='original')s.life.turnYield=true
  function locate(p){
    if(mode==='original')return project(N,p)
    const station=begin+ratio*(forward-reverse)
    const e=station<0?entry:exit,d=station<0?entry.len+station:station
    assert.ok(d>=0&&d<=e.len)
    const q=N.sample(e,d)
    return {e,d,lat:(p.z-q.z)*Math.cos(q.ang)-(p.x-q.x)*Math.sin(q.ang)}
  }
  let forward=0,reverse=0,switches=0,opposite=0,firstOpposite=null,maxStationStep=0
  const relative=()=>s.id===exit.id?s.d:s.d-entry.len
  const trace=[]
  const target='对向车'+s.life.users.length+'·1'
  let tracked,hiddenSteps=0
  const estimate=challenge?.retention?pedestrianMemory(challenge.retention):null
  let predictions=0,extraWait=0
  function sample(stage){
    const tick=start+samples.length,p=r.Trip.pose(s),actors=s.actors.concat(s.life.outside)
    assert.ok(Math.abs(s.t*5-tick)<1e-7)
    if(extended&&challenge?.type==='car'){
      const car=actors.find(a=>a.id===target)
      if(car)tracked=car.d+car.origin-from
    }
    audit.add({p,actors,cfg:s.cfg,mode:stage})
    if(clips&&hold===5&&challenge?.type==='ped'){
      const a=actors.find(a=>a.id==='过街行人43')
      const pos=(x,z)=>[+(x-strip.x).toFixed(3),+(z-strip.z).toFixed(3)]
      trace.push([...pos(p.x,p.z),+p.ang.toFixed(4),stage,...(a?pos(a.x,a.pz):[])])
    }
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
    if(mode==='cooperate'){
      if(stage==='yield')assert.equal(frame.state.v,0)
      s.life.heldForPed=stage==='yield'
    }
    life.apply(s,N.byId[s.id],{stop:note,limit:note},s.lat,prior,grip)
    const {v,steer,...p}=frame.state
    const {e,d,lat}=locate(p)
    Object.assign(s,{id:e.id,d,lat,v,steer,gear:frame.direction===1?'D':'R'})
    s.motion.p={h:0,...p}
    maxStationStep=Math.max(maxStationStep,Math.abs(relative()-station))
    sample(stage)
  }
  sample('approach')
  const path=holdShifts(best.frames,hold)
  let waits=0
  const up=1.8*({front:.93,rear:.86,all:1}[s.cfg.drive]),down=4.6*grip*(s.cfg.body==='suv'?.92:1)
  for(let i=1;i<path.length;i++){
    if(guarded){
      const visible=challenge?.blind?s.actors.filter(a=>{
        if(a.type!=='ped'||Math.hypot(a.x-s.motion.p.x,a.pz-s.motion.p.z)>5)return true
        hiddenSteps++
        return false
      }):s.actors
      const predicted=estimate?.(visible,samples.length)??[]
      predictions+=predicted.length
      // Test a bounded pause only at rest. A moving vehicle must still integrate braking.
      const pose=path[i-1].state
      const holdStart=challenge?.pause&&extraWait<5&&pose.v===0&&path[i].distance>path[i-1].distance&&
        predicted.some(a=>Math.hypot(a.x-pose.x,a.pz-pose.z)<=6)
      if(holdStart)extraWait++
      const event=holdStart?{action:'wait',id:'缺测起步等待'}:giveWay(path,i,visible.concat(predicted),width,up,down)
      if(event){
        const tick=start+samples.length
        interventions.push({tick,...event,direction:path[i].direction})
        if(event.action==='wait'){
          if(++waits>100){interventions.pop();break}
          advance(path[i-1],'yield')
          i--
          continue
        }
      }
    }
    const a=path[i-1],b=path[i]
    if(a.direction!==b.direction){
      assert.equal(a.state.v,0)
      switches++
    }
    if(guarded){
      const actual=integrate(a.state,{direction:b.direction,grade:0,angle:b.state.steer,target:b.state.v},up,down)
      for(const k of ['x','z','ang','steer','v'])assert.ok(Math.abs(actual.state[k]-b.state[k])<.0001,k)
      assert.ok(Math.abs(b.distance-a.distance-actual.distance)<1e-7)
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
  if(waits<=100){
    assert.ok(Math.abs(s.steer)<1e-8)
    assert.equal(switches,2)
    assert.ok(Math.abs(reverse-best.reversed)<1e-8)
    assert.ok(Math.abs(forward+reverse-best.frames.at(-1).distance)<1e-8)
  }
  if(extended){
    const stoppedAt=samples.length,atStop=tracked
    if(challenge.type==='car'){
      const final=path.at(-1)
      assert.equal(final.state.v,0)
      if(parked)s.life.parkedTurn={id:target,from,to}
      for(let k=0;k<150;k++)advance(final,'parked')
    }
    if(clearance){
      const a=s.actors.find(a=>a.id===target)
      assert.ok(a)
      const parked=r.Trip.pose(s)
      let first=null
      for(let station=from+tracked;station>=from;station-=.1){
        const point=life.motorPoint(station,true,to,s.life.requests)
        const other={type:'car',x:point.x,pz:point.z,y:point.h,ang:point.ang+Math.PI}
        if(checks.contact(parked,other,width)){
          first=station-from
          break
        }
      }
      return {hold,action:a.action,target:a.target,first,atStop,last:tracked}
    }
    const report=audit.report()
    return {hold,stoppedAt,...(estimate?{predictions,extraWait}:{}),...(challenge.type==='car'?{atStop,last:tracked}:{}),departed:s.life.users.at(-1).arrivals>1,hiddenSteps,timeout:waits>100,
      contact:report.findings[0]??null,jumps:report.jumps.length,rejected:s.life.rejected-r.state.life.rejected}
  }
  assert.equal(s.km,r.state.km)
  // Keep the audit window at the corner for the entire manoeuvre.
  const sweep=auditFootprint(N.roads,life.signals,life.phase,samples,width)
  const {frames,steps,jumps,unknown,findings}=audit.report()
  if(trace.length){
    const ref=JSON.parse(read(mode==='original'?'docs/turn-traffic.json':'docs/turn-'+mode+'.json'))
      .rows.find(row=>row.body===s.cfg.body&&row.drive===s.cfg.drive&&row.weather===s.cfg.weather)
      .challenges.find(c=>c.user.offset===challenge.offset).trials[1]
    assert.equal(frames,ref.frames)
    assert.deepEqual(findings,ref.findings)
    assert.equal(waits>100,!!ref.timeout)
    const road=N.sample(entry,entry.len)
    clips.push({mode,body:s.cfg.body,offset:challenge.offset,start,width,trace,
      roads:[[road.ang,-entry.len,entry.sections.at(-1).width],[strip.ang,exit.len,section.width]],
      hit:findings[0]?.tick,timeout:waits>100})
  }
  if(!guarded)assert.equal(frames,best.frames.length+hold*switches)
  assert.deepEqual(unknown,[])
  return {...(mode==='original'?{}:{interventions,timeout:waits>100}),hold,frames,steps,forward,reverse,maxStationStep,opposite,firstOpposite,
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
  if(extended){
    const cases=[{type:'car',delay:20},{type:'ped',offset:-3,phase:11},{type:'ped',offset:5,phase:10}]
    if(memory){
      const rows=[]
      for(const user of cases.slice(1))for(const hold of [0,5]){
        const sample={...user,blind:true}
        const trials=[{},{retention:10},{retention:25},{retention:25,pause:true}].map(test=>
          replay(r,best,width,grip,hold,{...sample,...test}))
        rows.push({user,hold,trials})
      }
      assert.deepEqual(s,before)
      return {body,drive,weather,rows}
    }
    if(clearance||parked)cases.length=1
    const trials=cases.flatMap(user=>[0,5].map(hold=>({user,...replay(r,best,width,grip,hold,{...user,blind:user.type==='ped'})})))
    assert.deepEqual(s,before)
    return {weather,body,drive,trials}
  }
  const runs=[0,5].map(hold=>replay(r,best,width,grip,hold))
  const challenges=[]
  if(mode!=='original'||weather==='soft'&&body==='sedan'&&drive==='front'){
    // Synthetic users are not part of the original fixture or counted as baseline runs.
    for(const user of [{type:'car',delay:20},{type:'ped',offset:-3,phase:11},{type:'ped',offset:5,phase:10}]){
      const trials=[0,5].map(hold=>replay(r,best,width,grip,hold,user))
      challenges.push({user,trials})
      console.error(user,trials.map(t=>[t.findings,t.segments.reduce((n,p)=>n+p.yields,0)]))
    }
    if(mode==='original')assert.ok(challenges[0].trials.every(t=>t.segments.some(p=>p.yields)))
    const hit=challenges[1].trials[1].findings[0]
    if(mode==='original')assert.ok(hit.ids.includes('自车')&&hit.types.includes('ped')&&!hit.jump&&hit.tick===102)
  }
  assert.deepEqual(s,before)
  console.error(body,drive,weather,inside.tick,runs.map(x=>[x.frames,x.opposite,x.findings.length,x.requests.length]))
  return {body,drive,weather,tick:inside.tick,runs,challenges}
}
assert.equal(source.rows[0].inside.tick,3502)
if(memory){
  const baseline=JSON.parse(read('docs/turn-after-35.json')).rows
  const samples=source.rows.flatMap((sample,i)=>{
    const {body,drive,weather,rows}=fork(sample)
    const original=baseline[i]
    assert.deepEqual([body,drive,weather],[original.body,original.drive,original.weather])
    return rows.map(({user,hold,trials})=>{
      assert.deepEqual({user,...trials[0]},original.trials.find(t=>t.user.offset===user.offset&&t.hold===hold))
      return {body,drive,weather,offset:user.offset,hold,trials}
    })
  })
  assert.equal(samples.length,144)
  const summary=['blind','2s','5s','5s+wait'].map((name,i)=>{
    const count=fn=>samples.filter(s=>fn(s.trials[i],s.trials[0])).length
    return {name,contacts:count(t=>t.contact),newContacts:count((t,old)=>t.contact&&!old.contact),
      timeout:count(t=>t.timeout),jumps:count(t=>t.jumps),rejected:count(t=>t.rejected),
      predicted:count(t=>t.predictions),waited:count(t=>t.extraWait)}
  })
  assert.equal(summary[0].contacts,20)
  console.error(summary)
  const report={summary,samples}
  if(process.argv.includes('--collect'))console.log(JSON.stringify(report))
  else assert.deepEqual(report,JSON.parse(read('docs/turn-memory-38.json')))
}else if(extended){
  const rows=source.rows.map(fork),all=rows.flatMap(r=>r.trials)
  const car=all.filter(t=>t.user.type==='car'),ped=all.filter(t=>t.user.type==='ped')
  assert.equal(car.length,72)
  assert.ok(car.every(t=>Number.isFinite(t.atStop)&&Number.isFinite(t.last)))
  const summary=clearance?{car:car.length,obstructed:car.filter(t=>t.first!==null).length,stationary:car.filter(t=>t.atStop===t.last).length}:
    {car:car.length,cleared:car.filter(t=>t.departed).length,
    carContacts:car.filter(t=>t.contact).length,ped:ped.length,masked:ped.filter(t=>t.hiddenSteps).length,
    pedContacts:ped.filter(t=>t.contact).length,timeout:all.filter(t=>t.timeout).length,
    jumps:all.filter(t=>t.jumps).length,rejected:all.reduce((n,t)=>n+t.rejected,0)}
  console.error(summary)
  if(parked){
    assert.equal(summary.cleared,72)
    assert.ok(car.every(t=>!t.contact&&!t.jumps&&!t.rejected&&t.last<t.atStop))
  }
  const report={summary,rows}
  if(process.argv.includes('--collect'))console.log(JSON.stringify(report,null,2))
  else assert.deepEqual(report,JSON.parse(read(parked?'docs/turn-parked-35.json':clearance?'docs/turn-clearance-35.json':'docs/turn-after-35.json')))
}else if(clips){
  for(const r of source.rows){
    if(r.weather==='soft'&&(r.body==='sedan'&&r.drive==='front'&&mode!=='yield'||
       r.body==='suv'&&r.drive==='all'&&mode!=='original'))fork(r)
  }
  console.log(JSON.stringify(clips))
}else verify()

function verify(){
  const rows=source.rows.map(fork)
  assert.equal(rows.length,36)
  if(mode!=='original'){
    for(const row of rows){
      for(const t of [...row.runs,...row.challenges.flatMap(c=>c.trials)]){
        // Keep detailed phase traces for the initial examples and all failures.
        if(mode==='cooperate'){
          assert.ok(!t.timeout&&t.maxStationStep<=2.05)
          assert.deepEqual(t.findings,[])
          assert.deepEqual(t.jumps,[])
          assert.equal(t.rejected,0)
        }
        if(row!==rows[0]&&!t.findings.length&&!t.jumps.length&&!t.timeout){
          t.yields=t.segments.reduce((n,s)=>n+s.yields,0)
          delete t.segments
          const events=t.interventions
          t.interventions=events.filter(e=>e.action==='brake')
          t.waits=events.filter(e=>e.action==='wait').length
        }
      }
    }
  }
  const result={route:0,input:source.input,rightOfWay:null,rows}
  if(mode!=='original'){
    const trials=rows.flatMap(r=>r.challenges.slice(1).flatMap(c=>c.trials))
    const stats={mode,trials:trials.length,contacts:trials.filter(t=>t.findings.length).length,
      timeouts:trials.filter(t=>t.timeout).length,jumps:trials.filter(t=>t.jumps.length).length,
      reverseBrakes:trials.filter(t=>t.interventions.some(e=>e.action==='brake'&&e.direction<0)).length}
    if(mode==='cooperate')assert.ok(stats.reverseBrakes>0)
    console.error(stats)
    result.summary=stats
  }
  if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,mode==='original'?2:0))
  else assert.deepEqual(result,JSON.parse(read(mode==='original'?'docs/turn-traffic.json':'docs/turn-'+mode+'.json')))
}
