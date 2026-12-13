import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit,auditFootprint,laneFollower,vehicle} from '../dist/replay.mjs'

const {createRelay,Trip}=core()
const routes=fixedRoutes()
const hash=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const paired=process.argv.includes('--turns')
const input={...config,meeting:'priority',motion:paired?'terminal':'integrated'}

function measure(route,index,weather,setup=input){
  const options={...setup,weather},relay=createRelay({...route,continuous:true},options),r={}
  relay.install(r,0)
  r.state=r.Trip.create(options)
  const {DriveChecks,Network,StreetLife}=r,audit=createAudit(DriveChecks.sizes)
  const braking=4.6*Trip.climates[weather][2]*(setup.body==='suv'?.92:1)
  const acceleration=1.8*({front:.93,rear:.86,all:1}[setup.drive??'front'])
  const width=setup.body==='suv'?2.05:1.92
  const frames=[]
  const limits=[],red=[],guards=[],seams=[],trace=[],crossed=new Set()
  let squares=0,peak=0,peakTick=0,maxStep=0,steps=0,maxRate=0,maxBrake=0,maxAccel=0
  let maxDistance=0,over=0,firstOver,prior,station=0
  const origins=Network.roads.map(e=>{const start=station;station+=e.len;return start})
  const signals=StreetLife.signals.map(q=>({offset:q.offset,line:origins[q.edge.index]+q.d}))
  for(;;){
    const s=r.state,p=r.Trip.pose(s),tick=Math.round(s.t*5)
    const e=Network.byId[s.id],q=Network.drivingPoint(e,s.d),steer=s.steer||0
    const error=Math.abs((p.z-q.z)*Math.cos(q.ang)-(p.x-q.x)*Math.sin(q.ang))
    const distance=Math.hypot(p.x-q.x,p.z-q.z)
    const front=origins[e.index]+s.d+2.25
    assert.ok([s.v,steer,error,front,p.ang].every(Number.isFinite))
    assert.ok(s.motion)
    audit.add({p,cfg:s.cfg,actors:s.actors.concat(s.life.outside),mode:s.mode})
    if(paired)frames.push({id:s.id,d:s.d,t:s.t,p,arc:s.motion.arc,remaining:s.motion.remaining??null})
    trace.push([s.id,s.d,s.v,p,steer,s.mode])
    if(prior){
      steps++
      const accel=(s.v-prior.v)/.2,rate=Math.abs(steer-prior.steer)/.2
      const step=Math.hypot(p.x-prior.p.x,p.z-prior.p.z)
      assert.equal(tick,steps)
      if(accel>acceleration+1e-6||accel< -braking-1e-6||rate>.450001||Math.abs(steer)>.520001)
        limits.push({tick,accel,rate,steer})
      if(s.mode==='近场占用制动')guards.push(tick)
      for(const signal of signals){
        if(prior.front<signal.line&&front>=signal.line){
          assert.ok(!crossed.has(signal))
          crossed.add(signal)
          if(StreetLife.phase(s.t,signal.offset).color==='红')red.push(tick)
        }
      }
      if(s.transfers?.at(-1)?.tick===tick)seams.push({tick,step,accel,rate,error})
      maxRate=Math.max(maxRate,rate)
      maxBrake=Math.max(maxBrake,-accel)
      maxAccel=Math.max(maxAccel,accel)
      maxStep=Math.max(maxStep,step)
      maxDistance=Math.max(maxDistance,distance)
      squares+=error**2
      if(error>peak){peak=error;peakTick=tick}
      if(error>.3){over++;firstOver??=tick}
    }
    if(s.done||s.t>=1500)break
    prior={p,v:s.v,steer,front}
    r.Trip.step(s)
    relay.advance(r)
  }
  const {findings,jumps,unknown,guards:brakingFrames}=audit.report()
  assert.deepEqual(brakingFrames,guards)
  assert.deepEqual(unknown,[])
  const s=r.state,p=r.Trip.pose(s),end=Network.roads.at(-1),dest=Network.drivingPoint(end,end.len)
  const gap=Math.hypot(p.x-dest.x,p.z-dest.z)
  const row={index,weather,sha256:hash(trace),steps,done:s.done,gear:s.gear,v:s.v,gap,
    rms:Math.sqrt(squares/steps),peak,peakTick,over,firstOver:firstOver??null,maxDistance,
    maxStep,maxRate,maxAccel,maxBrake,limits,guards,seams,lines:crossed.size,red,findings,jumps}
  if(paired){
    const path=laneFollower(Network),lock=frames.findIndex(f=>f.remaining!=null)
    const angle=p.ang-dest.ang
    row.headingError=Math.atan2(Math.sin(angle),Math.cos(angle))
    row.sweep=auditFootprint(Network.roads,StreetLife.signals,StreetLife.phase,frames,width)
    row.lock=lock<0?null:lock
    if(path.terminal){
      const start=frames.findIndex(f=>path.end-f.arc<path.terminal.approach)
      row.bend=auditFootprint(Network.roads,[],StreetLife.phase,frames.slice(start),width)
      row.bend.start=start
      row.bend.peakSample=frames[peakTick]
      row.bend.endArc=path.end
      const vertex=path.starts.at(-1),a=path.at(vertex-4,'station'),b=path.at(vertex+4,'station')
      row.bend.delta=Math.abs(Math.atan2(Math.sin(b.ang-a.ang),Math.cos(b.ang-a.ang)))
      row.bend.laneLength=b.arc-a.arc
      row.bend.minRearDistance=row.bend.delta*vehicle.wheelbase/Math.tan(vehicle.angle)
    }
  }
  return row
}

const climates=Object.keys(Trip.climates)
const rows=[],original=[],baseline=JSON.parse(read('docs/motion.json'))
for(const weather of climates){
  for(const [i,route] of routes.entries()){
    const row=measure(route,i,weather)
    if(paired){
      const before=baseline.rows[rows.length]
      if(row.sha256!==before.sha256){
        const old=measure(route,i,weather,baseline.input)
        assert.equal(old.sha256,before.sha256)
        original.push(old)
      }
    }
    rows.push(row)
    if(!row.done||row.rms>.3||row.findings.length||row.guards.length||row.jumps.length||row.red.length)
      console.error(i,weather,row.rms,row.done,row.guards.length,row.findings.slice(0,3),row.red,row.jumps.length)
  }
  console.error(weather,rows.length)
}
const sum=f=>rows.reduce((n,r)=>n+f(r),0),steps=sum(r=>r.steps)
const summary={steps,stopped:sum(r=>Number(r.done&&r.gear==='P'&&r.v===0)),rms:Math.sqrt(sum(r=>r.rms**2*r.steps)/steps),
  over:sum(r=>r.over),peak:Math.max(...rows.map(r=>r.peak)),maxGap:Math.max(...rows.map(r=>r.gap)),
  seams:sum(r=>r.seams.length),limits:sum(r=>r.limits.length),guards:sum(r=>r.guards.length),
  lines:sum(r=>r.lines),red:sum(r=>r.red.length),contacts:sum(r=>r.findings.length),jumps:sum(r=>r.jumps.length)}
const variants=[]
if(paired){
  for(const body of ['sedan','suv'])for(const drive of ['front','rear','all']){
    if(body==='sedan'&&drive==='front')continue
    for(const weather of climates){
      const row=measure(routes[0],0,weather,{...input,body,drive})
      variants.push({body,drive,...row})
      console.error(body,drive,weather,row.done,row.gap,row.rms,row.limits.length,row.findings,row.guards,row.red)
    }
  }
}
const result={input,sha256:hash({routes,climates,input}),summary,rows,...(paired?{original,variants}:{})}
console.error(summary)
if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,2))
else {
  assert.equal(rows.length,72)
  assert.equal(summary.stopped,72)
  assert.equal(summary.seams,114)
  assert.equal(summary.lines,996)
  assert.ok(rows.every(r=>r.rms<=.30))
  for(const key of ['limits','guards','red','contacts','jumps'])assert.equal(summary[key],0,key)
  if(paired){
    assert.equal(original.filter(r=>r.bend).length,6)
    assert.equal(variants.length,30)
    for(const r of variants){
      assert.ok(r.done&&r.gear==='P'&&r.v===0&&r.gap<.08&&r.rms<=.3)
      assert.equal(r.sweep.corners,r.lines*2)
      for(const issues of [r.limits,r.guards,r.red,r.sweep.red,r.findings,r.jumps])assert.deepEqual(issues,[])
    }
    assert.ok(rows.every(r=>r.sweep.lines===r.lines&&r.sweep.corners===2*r.lines&&!r.sweep.red.length))
    assert.ok(original.filter(r=>r.bend).every(r=>r.gap>1.7&&r.bend.outside>0))
    assert.ok(rows.filter(r=>r.lock!=null).every(r=>r.bend.outside>0&&r.bend.minRearDistance>r.bend.laneLength))
    assert.ok(rows.every(r=>r.gap<.08))
    assert.deepEqual(result,JSON.parse(read('docs/turns.json')))
  }else assert.deepEqual(result,baseline)
}
