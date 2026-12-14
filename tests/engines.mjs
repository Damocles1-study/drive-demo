import {execFileSync} from 'node:child_process'
import {launch,python} from '../engines/launch.mjs'
import {chromium} from 'playwright'
import {once} from 'node:events'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {checkCache} from './site.mjs'
import {route} from './fixture.mjs'
import {liveControls,offlineControls} from './engine-ui.mjs'

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex')
const SAMPLE=415
async function session(page,name){
  const frames=await page.evaluate(async name=>{
    const session=new DriveEngine.Session(name)
    const frames=[await session.reset()]
    try{
      for(let i=0;i<40;i++)frames.push(...await session.step(25))
      const snap=await DriveEngine.request({action:'snapshot',runId:session.runId})
      if(JSON.stringify(snap)!==JSON.stringify(session.snapshot()))throw Error('snapshot diverged')
      return frames
    }finally{await session.dispose()}
  },name)
  assert.equal(frames.length,1001)
  const id=frames[0].runId
  let error=0,minGap=Infinity,referenceDrift=0,clockErrors=0
  for(const [tick,f] of frames.entries()){
    if(f.simUs!==200000*tick||f.tick!==tick)clockErrors++
    assert.equal(f.simUs,200000*tick)
    assert.equal(f.tick,tick)
    assert.equal(f.runId,id)
    assert.equal(f.backend,name)
    for(const [i,c] of f.cars.entries()){
      const [x,y,a]=c.native
      const front=name==='sumo'?2.3:0
      const d=Math.hypot(x-(37.25+c.x+front*Math.cos(c.ang)),y-(42.75-c.z-front*Math.sin(c.ang)))
      assert.ok(d<=.01&&Math.abs(a+c.ang)<1e-10,`projection ${name} ${tick}`)
      error=Math.max(d,error)
      if(name==='carla'){
        const w=c.world
        assert.equal(w.frame,frames[0].cars[0].world.frame+tick*4)
        assert.equal(w.imuFrame,w.frame)
        assert.equal(w.imu.length,6)
        assert.ok(w.imu.every(Number.isFinite))
        error=Math.max(error,Math.hypot(c.x+37.25-w.xyz[0],c.z-42.75-w.xyz[1]))
        assert.ok(error<=.01)
      }
      if(i)minGap=Math.min(minGap,f.cars[i-1].x-c.x-4.6)
      if(tick)assert.ok(Math.hypot(c.x-frames[tick-1].cars[i].x,c.z-frames[tick-1].cars[i].z)<=4.01)
    }
  }
  assert.ok(minGap>0)
  if(name==='python'){
    const js=await page.evaluate(first=>{
      const path=[first]
      for(let i=1;i<=1000;i++)path.push(DriveEngine.advance(path.at(-1),'python'))
      return path.map(f=>f.cars[0])
    },frames[0])
    for(const [tick,c] of js.entries()){
      const p=frames[tick].cars[0]
      referenceDrift=Math.max(referenceDrift,Math.hypot(p.x-c.x,p.z-c.z))
      assert.ok(Math.abs(p.ang-c.ang)<1e-9&&Math.abs(p.v-c.v)<1e-9&&referenceDrift<1e-6,'Python '+tick)
    }
    assert.ok(js.some(c=>Math.abs(c.z)>5))
  }else if(name==='carla'){
    const a=frames[0].cars[0],b=frames.at(-1).cars[0]
    assert.ok(Math.hypot(b.x-a.x,b.z-a.z)>1,'CARLA stationary')
  }else{
    assert.ok(minGap<20&&frames.some(f=>Math.abs(f.cars[3].v-f.cars[0].v)>1))
    assert.ok(frames.at(-1).cars[3].x>1000)
  }
  const normalized=frames.map(({runId,...f})=>f)
  const sample={...normalized[SAMPLE],runId:'recorded-'+name}
  const future=frames.slice(SAMPLE,SAMPLE+51).map(f=>f.cars.at(-1).v)
  return {sample:{frame:sample,future},stats:{backend:name,version:frames[0].version,ticks:frames.length-1,
    sha256:hash(normalized),cars:frames[0].cars.length,roundTripErrorM:error,clockErrors,
    ...(name==='python'?{referenceDriftM:referenceDrift}:name==='sumo'?{minGapM:minGap}:{worldSteps:4000,imuCheckpoints:1001})}}
}
async function interrupt(page,name,tick,lostReply){
  await page.evaluate(async({name,tick})=>{
    const s=window.bench=new DriveEngine.Session(name)
    await s.reset()
    for(let i=0;i<tick;i+=25)await s.step(Math.min(25,tick-i))
  },{name,tick})
  const before=await page.evaluate(()=>bench.snapshot())
  let localEnd
  if(lostReply){
    await page.route('**/drive-demo/engine',async route=>{
      const res=await route.fetch()
      assert.equal(res.status(),200)
      await route.abort('connectionreset')
    },{times:1})
  }else await page.context().setOffline(true)
  try{
    const result=await page.evaluate(async()=>{
      let failed=false,blocked=false
      try{await bench.step(5)}catch{failed=true}
      try{bench.localStep()}catch{blocked=true}
      if(!failed||!blocked||bench.status!=='paused')throw Error('did not pause')
      const resume=bench.resumeLocal()
      const path=[]
      for(let i=0;i<50;i++)path.push(bench.localStep())
      return {resume,path}
    })
    assert.deepEqual(result.resume,before)
    let previous=before
    for(const [i,f] of result.path.entries()){
      assert.equal(f.tick,tick+i+1)
      assert.equal(f.simUs,f.tick*200000)
      assert.equal(f.backend,'browser')
      assert.equal(f.runId,before.runId)
      assert.equal(f.cars.length,before.cars.length)
      for(const [k,c] of f.cars.entries()){
        const p=previous.cars[k]
        assert.equal(c.id,p.id)
        assert.ok(!c.native&&Number.isFinite(c.v)&&Math.hypot(p.x-c.x,p.z-c.z)<4.01)
        if(k)assert.ok(f.cars[k-1].x-c.x>4.6)
      }
      previous=f
    }
    localEnd=previous.tick
    assert.ok(Math.hypot(previous.cars[0].x-before.cars[0].x,previous.cars[0].z-before.cars[0].z)>1)
  }finally{await page.context().setOffline(false)}
  const external=await page.evaluate(async()=>{
    const f=await DriveEngine.request({action:'snapshot',runId:bench.runId})
    await bench.dispose()
    return f.tick
  })
  assert.equal(external,tick+(lostReply?5:0))
  return {backend:name,confirmed:tick,external,localEnd,lostReply}
}
async function negative(page){
  const checks=await page.evaluate(async()=>{
    const {Session,request,validate}=DriveEngine
    const s=new Session('python'),start=await s.reset()
    let n=0
    async function reject(test){try{await test()}catch{n++;return}throw Error('negative check accepted')}
    const command={action:'step',runId:s.runId,tick:1,commands:[[8,0]]}
    await reject(()=>request({...command,tick:2}))
    await reject(()=>request({...command,commands:[[8,0],[99,0]]}))
    await reject(()=>request({...command,commands:[[true,0]]}))
    if((await request({action:'snapshot',runId:s.runId})).tick!==0)throw Error('Partial invalid batch')
    await reject(()=>request({...command,runId:crypto.randomUUID()}))
    await s.step()
    await reject(()=>request(command))
    const snap=await request({action:'snapshot',runId:s.runId})
    if(snap.tick!==1)throw Error('negative case moved clock')
    await s.dispose()
    await reject(()=>request(command))
    const check=f=>validate(f,'python',s.runId,0)
    await reject(()=>check({...start,simUs:1}))
    await reject(()=>check({...start,cars:[{...start.cars[0],x:1}]}))
    await reject(()=>check({...start,cars:[{...start.cars[0],v:NaN}]}))
    const car={...start.cars[0],world:{epoch:40,frame:40,imuFrame:40,xyz:[37.25,-42.75,1],yawDeg:0,imu:[0,0,9.81,0,0,0]}}
    const testWorld=patch=>validate({...start,backend:'carla',cars:[{...car,world:{...car.world,...patch}}]},'carla',s.runId,0)
    testWorld({})
    await reject(()=>testWorld({imuFrame:39}))
    await reject(()=>testWorld({xyz:[38,-42.75,1]}))
    await reject(()=>testWorld({imu:[0]}))
    await reject(()=>s.step())
    return n
  })
  assert.equal(checks,13)
  return checks
}
export async function collect(){
  execFileSync(python,['-B','tests/engine-contract.py','-v'],{stdio:'inherit'})
  const child=launch(),exit=once(child,'exit')
  let browser
  try{
    const lines=createInterface({input:child.stdout})
    const [url]=await Promise.race([once(lines,'line'),exit.then(()=>{throw Error('Bridge stopped')})])
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\/drive-demo\//)
    browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
    const page=await browser.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(r=>sessionStorage.setItem('drive.route',JSON.stringify(r)),route)
    if(process.env.ENGINE_DEBUG){
      page.on('console',m=>console.error(m.text().slice(0,200)))
      page.on('requestfailed',r=>console.error(r.url(),r.failure()))
      page.on('response',r=>{if(!r.ok())console.error(r.status(),r.url())})
      page.context().on('serviceworker',sw=>sw.on('console',m=>console.error('SW',m.text())))
    }
    await page.goto(url)

    await checkCache(page)
    await page.evaluate(async()=>{await tripReady;pause()})
    const caps=await page.evaluate(()=>DriveEngine.request({action:'capabilities'}))
    const negativeChecks=await negative(page)
    const runs=[],samples={},interruptions=[]
    for(const name of ['python','sumo']){
      if(!caps[name])continue
      const a=await session(page,name),b=await session(page,name)
      assert.deepEqual(a,b,'non-deterministic '+name)
      runs.push(a.stats)
      samples[name]=a.sample
      console.log(a.stats)
      interruptions.push(await interrupt(page,name,name==='python'?317:615,false))
      if(name==='sumo')interruptions.push(await interrupt(page,name,903,true))
    }
    if(caps.carla){
      const result=await session(page,'carla')
      runs.push(result.stats)
      console.log(result.stats)
      interruptions.push(await interrupt(page,'carla',150,false))
    }
    await liveControls(page)
    assert.deepEqual(errors,[])
    const inputs=Object.fromEntries(['src/engine.ts','src/vehicle.ts','engines/bridge.py','engines/carla_world.py','engines/requirements.txt'].map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))
    const report={scenario:'bench-1',seed:20261213,dtUs:200000,browser:browser.version(),caps,inputs,
      negativeChecks,runs,interruptions,metrics:{backends:runs.length,ticksPerBackend:Math.min(...runs.map(r=>r.ticks)),
        roundTripErrorM:Math.max(...runs.map(r=>r.roundTripErrorM)),clockErrors:runs.reduce((s,r)=>s+r.clockErrors,0),
        disconnects:interruptions.length,fallbackFailures:interruptions.filter(r=>r.localEnd!==r.confirmed+50).length}}
    console.log({caps,interruptions,metrics:report.metrics})
    if(process.argv.includes('--publish-report')){
      assert.equal(runs.length,2)
      assert.equal(readFileSync('engine-samples.js','utf8'),'// Awaiting measured samples.\n','Existing samples are immutable')
      writeFileSync('docs/engines-v1.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'})
      writeFileSync('engine-samples.js','// Generated by tests/engines.mjs --publish-report\nconst engineSamples = '+JSON.stringify(samples,null,2)+';\n')
    }
    if(!process.argv.includes('--publish-report')){
      const published=await page.evaluate(()=>engineSamples)
      for(const [name,sample] of Object.entries(samples)){
        const expected=published[name]
        if(expected.frame.version!==sample.frame.version){
          console.warn('Different runtime, preserving original fixture',name,expected.frame.version,sample.frame.version)
          continue
        }
        for(const [i,v] of sample.future.entries())assert.ok(Math.abs(v-expected.future[i])<1e-8)
        for(const [i,c] of sample.frame.cars.entries()){
          for(const key of ['x','z','v','ang','steer'])assert.ok(Math.abs(c[key]-expected.frame.cars[i][key])<1e-8)
        }
      }
    }
    if(process.argv.includes('--save-run'))
      writeFileSync('docs/engines-20261214.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'})
    return report
  }finally{
    child.kill()
    await browser?.close()
    await exit
  }
}
if(import.meta.main&&process.argv.includes('--cases')){
  execFileSync(python,['-B','tests/engine-junction.py'],{stdio:'inherit'})
  execFileSync(python,['-B','tests/engine-yield.py'],{stdio:'inherit'})
  await import('./engine-recovery.mjs')
  await import('./engine-restart.mjs')
  await offlineControls()
}else if(import.meta.main){
  const {caps}=await collect()
  if(!caps.sumo)throw Error('Install engines/requirements.txt first')
  if(!process.argv.includes('--publish-report'))await offlineControls()
}
