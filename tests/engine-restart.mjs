import assert from 'node:assert/strict'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {chromium} from 'playwright'
import {launch} from '../engines/launch.mjs'
import {route} from './fixture.mjs'
import {checkCache} from './site.mjs'

let child,exit,browser
async function boot(){
  child=launch()
  exit=once(child,'exit')
  const lines=createInterface({input:child.stdout})
  const [url]=await Promise.race([once(lines,'line'),exit.then(()=>{throw Error('bridge stopped')})])
  return url
}
try{
  const url=await boot()
  browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(r=>sessionStorage.setItem('drive.route',JSON.stringify(r)),route)
  await page.goto(url)
  await checkCache(page)
  await page.evaluate(async()=>{
    await tripReady
    pause()
    const {Session,request}=DriveEngine
    window.dropRelease=false
    window.s=new Session('python',async data=>{
      const result=await request(data)
      if(data.action==='dispose'&&window.dropRelease){
        window.dropRelease=false
        throw Error('release reply lost')
      }
      return result
    })
    await s.reset()
    for(let i=0;i<8;i++)await s.step(25)
    s.pause()
    window.dropRelease=true
  })
  const original=await page.evaluate(()=>s.snapshot())
  const retry=()=>page.evaluate(()=>s.reconnect())
  const paused=async()=>{
    assert.deepEqual(await page.evaluate(()=>s.snapshot()),original)
    assert.equal(await page.evaluate(()=>s.status),'paused')
  }
  await assert.rejects(retry(),/release reply lost/)
  await paused()
  console.log('Lost dispose acknowledgement at 200, paused.')
  let cut
  await page.route('**/drive-demo/engine',async r=>{
    const d=r.request().postDataJSON()
    if(!cut&&d.action==='step'&&d.tick===76){
      const res=await r.fetch()
      cut=(await res.json()).at(-1).tick
      await page.context().setOffline(true)
      return r.abort('connectionreset')
    }
    await r.continue()
  })
  await assert.rejects(retry(),/Failed to fetch/)
  assert.equal(cut,100)
  await paused()
  await page.context().setOffline(false)
  await page.unroute('**/drive-demo/engine')
  console.log('Replay interrupted at 100, still confirmed 200.')
  await retry()
  const recovered=await page.evaluate(()=>s.snapshot())
  assert.notEqual(recovered.runId,original.runId)
  assert.deepEqual({...recovered,runId:original.runId},original)
  child.kill('SIGKILL')
  await exit
  await assert.rejects(page.evaluate(()=>s.step(5)),/Failed to fetch/)
  assert.deepEqual(await page.evaluate(()=>s.snapshot()),recovered)
  process.env.DRIVE_PORT=new URL(url).port
  assert.equal(await boot(),url)
  await retry()
  const result=await page.evaluate(async()=>{
    const {Session,request}=DriveEngine
    const events=s.report().events.map(e=>e.action)
    const old=s.runId
    const path=await s.step(25)
    await s.dispose()
    const control=new Session('python')
    await control.reset()
    for(const action of ['step','dispose','snapshot']){
      let blocked=false
      try{await request({runId:old,action,tick:1,commands:[[8,0]]})}catch(e){blocked=e.message==='Unknown run'}
      if(!blocked)throw Error('stale '+action)
    }
    const state=f=>JSON.stringify({...f,runId:null})
    for(let i=0;i<8;i++)await control.step(25)
    const expected=await control.step(25)
    await control.dispose()
    if(!path.every((f,i)=>state(f)===state(expected[i])))throw Error('drift')
    return {events,oldRequestsRejected:3,end:path.at(-1).tick}
  })
  assert.equal(result.end,225)
  assert.deepEqual(errors,[])
  console.log(result)
}finally{
  child?.kill()
  await browser?.close()
  await exit
}
