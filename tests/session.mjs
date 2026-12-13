import {mkdtempSync,rmSync,readFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {compareReports} from './session-reports.mjs'
import {chromium} from 'playwright'
import {serve,checkCache,files,version} from './site.mjs'
import {route,config,read} from './fixture.mjs'

const faults=process.argv.includes('--faults')
const reload=process.argv.includes('--reload')
const {server,url}=await serve()
const temp=mkdtempSync(join(tmpdir(),'drive-test-')),contexts=[]
const local=Object.fromEntries(files.map(f=>[f,createHash('sha256').update(read(f)).digest('hex')]))
const errors=[],metrics={devices:1,offlineStarts:0,reconnects:0,ticks:0,hashMismatches:0,lostCommands:0,cacheMixes:0}
async function report(page){
  const download=downloads.get(page)?.()??page.waitForEvent('download').then(d=>d.path())
  await click(page,'peerSave')
  const raw=readFileSync(await download,'utf8')
  assert.doesNotMatch(raw,/"(?:sdp|session|attempt)"|candidate:|127\.0\.0\.1/)
  const data=JSON.parse(raw)
  assert.equal(data.version,version)
  assert.equal(data.launch.offline,true)
  assert.equal(data.launch.viaWorker,true)
  assert.equal(data.launch.standalone,false)
  assert.equal(data.engine,'worker')
  assert.equal(data.cache.files,files.length)
  assert.equal(data.cache.release,read('offline-worker.js').match(/const release='(.+?)'/)[1])
  return data
}
const launches=new Map(),downloads=new Map()
async function setup(width){
  const native=width===390&&process.argv.includes('--resume')&&!process.argv.includes('--focus-control')
  const receiver=native?await (await import('./session-resume.mjs')).nativeReceiver(temp,contexts):{}
  const ctx=receiver.ctx??
    await chromium.launchPersistentContext(join(temp,String(width)),{channel:process.env.CHANNEL||'chrome',viewport:{width,height:844},hasTouch:width===390})
  if(!native)contexts.push(ctx)
  const page=await ctx.newPage()
  if(native){downloads.set(page,receiver.download);await page.setViewportSize({width,height:844})}
  launches.set(page,[])
  page.on('requestfailed',r=>{if(r.url().startsWith(url))console.error('request failed',r.url(),r.failure())})
  page.on('response',r=>{if(r.url().startsWith(url)&&r.status()>=400)console.error('unexpected response',r.url(),r.status())})
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(({route,config})=>{
    if(location.protocol==='about:')return
    sessionStorage.setItem('drive.route',JSON.stringify(route))
    sessionStorage.setItem('drive.config',JSON.stringify(config))
  },{route,config})
  await page.goto(url)
  await checkCache(page)
  const cdp=await ctx.newCDPSession(page)
  const check=await cdp.send('Page.getInstallabilityErrors')
  console.log(width,check)
  assert.deepEqual(check.installabilityErrors,[])
  await cdp.detach()
  await ctx.setOffline(true)
  for(let i=0;i<3;i++){
    if(!reload)await page.goto('about:blank')
    const response=reload?await page.reload():await page.goto(url)
    assert.ok(response.fromServiceWorker())
    await checkCache(page)
    const actual=await page.evaluate(async version=>{
      await tripReady
      if(!run?.done||$('runTag').dataset.engine!=='worker'||$('projectLog').open||navigator.onLine)
        throw Error('Failed offline startup '+JSON.stringify([run?.done,$('runTag').dataset.engine,$('projectLog').open,navigator.onLine]))
      const cache=await caches.open(version),hashes={}
      for(const req of await cache.keys()){
        const data=await (await cache.match(req)).arrayBuffer()
        hashes[req.url.split('/drive-demo/')[1]]=new Uint8Array(await crypto.subtle.digest('SHA-256',data)).toHex()
      }
      return hashes
    },version)
    const mixed=files.filter(f=>actual[f]!==local[f])
    metrics.cacheMixes+=mixed.length
    assert.deepEqual(mixed,[])
    const record=await report(page)
    assert.equal(record.sync,undefined)
    launches.get(page).push(record)
    metrics.offlineStarts++
  }
  await ctx.setOffline(false)
  await page.evaluate(()=>{
    document.querySelector('[data-panel=config]').click()
    $('peerLab').open=true
    $('peerDemo').click()
  })
  await page.waitForFunction(()=>!$('peerControls').hidden)
  console.log(width,await page.locator('#peerState').innerText())
  return page
}
const click=(p,id)=>p.evaluate(id=>$(id).click(),id)
const wait=(p,key,value)=>p.waitForFunction(([k,v])=>$('peerState').dataset[k]===String(v),[key,value],{timeout:12000})
async function exchange(from,to,button){
  await click(from,button)
  await from.waitForFunction(()=>$('peerOutput').value.length>0)
  await to.locator('#peerInput').fill(await from.locator('#peerOutput').inputValue())
}
const ticks=page=>page.evaluate(()=>frames.map(f=>JSON.stringify([f.t,f.id,f.p,f.v,f.gear,f.energy,f.mode,
  f.steer,f.actual,f.actors.map(a=>[a.id,a.x,a.pz,a.ang])])))
let a,b
try{
  a=await setup(1440)
  b=await setup(390)
  const x=await ticks(a),y=await ticks(b)
  assert.equal(x.length,y.length)
  metrics.ticks=x.length-1
  assert.ok(metrics.ticks>=1000)
  metrics.hashMismatches=x.filter((f,i)=>f!==y[i]).length
  assert.equal(metrics.hashMismatches,0)
  await a.evaluate(()=>{jump(123);$('peerStamp').click()})
  const stamp=await a.locator('#peerOutput').inputValue()
  await b.locator('#peerInput').fill(stamp.replace(version,'stale'))
  await click(b,'peerRead')
  assert.equal(await b.evaluate(()=>playback.tick),0)
  await b.locator('#peerInput').fill(stamp)
  await click(b,'peerRead')
  assert.equal(await b.evaluate(()=>playback.tick),123)
  await b.evaluate(()=>{
    // Observe actual cursor changes, including the unseen suffix on reconnect.
    const seek=playback.seek.bind(playback)
    window.appliedTicks=[]
    playback.seek=(...args)=>{
      seek(...args)
      if(playback.tick&&appliedTicks.at(-1)!==playback.tick)appliedTicks.push(playback.tick)
    }
  })
  console.log('Offline position verified')
  let previousAnswer
  const issued=[]
  async function send(tick){
    issued.push(tick)
    await a.evaluate(t=>{jump(t);$('peerSend').click()},tick)
  }
  for(let cycle=0;cycle<4;cycle++){
    if(cycle){
      await click(a,'peerClose')
      await b.waitForFunction(()=>$('peerClose').disabled)
      await send(260*cycle)
      await send(260*cycle+1)
    }
    await exchange(a,b,'peerOffer')
    if(!cycle){
      const input=b.locator('#peerInput'),code=await input.inputValue()
      await input.fill(code.replace(version,'wrong-version'))
      await click(b,'peerAnswer')
      assert.match(await b.locator('#peerState').innerText(),/检查连接码/)
      await input.fill(code)
    }
    await exchange(b,a,'peerAnswer')
    const answer=await a.locator('#peerInput').inputValue()
    if(cycle&&faults){
      await a.locator('#peerInput').fill(previousAnswer)
      await click(a,'peerAccept')
      assert.match(await a.locator('#peerState').innerText(),/应答已过期/)
      await a.locator('#peerInput').fill(answer)
    }
    previousAnswer=answer
    await click(a,'peerAccept')
    await wait(a,'ack',issued.length)
    if(cycle)metrics.reconnects++
    if(cycle)assert.equal(await b.evaluate(()=>playback.tick),issued.at(-1))
    await send(250*(cycle+1))
    await wait(a,'ack',issued.length)
    await wait(b,'received',issued.length)
    const got=await b.evaluate(()=>playback.tick)
    metrics.lostCommands+=Number(got!==issued.at(-1))
    console.log('sync',cycle,issued.length,got)
  }
  const applied=await b.evaluate(()=>appliedTicks)
  metrics.lostCommands+=issued.filter((t,i)=>t!==applied[i]).length
  assert.deepEqual(applied,issued)
  assert.equal(metrics.lostCommands,0)
  const sender=await report(a),receiver=await report(b)
  assert.deepEqual(sender.example,receiver.example)
  assert.equal(sender.example.ticks,metrics.ticks)
  assert.equal(sender.sync.pair,receiver.sync.pair)
  assert.match(sender.sync.pair,/^[a-f0-9]{64}$/)
  for(const {sync} of [sender,receiver]){
    assert.deepEqual(sync.commands,issued)
    assert.equal(sync.confirmed,issued.length)
    assert.deepEqual(sync.connections.map(c=>[c.first,c.last]),[[0,1],[3,4],[6,7],[9,10]])
  }
  const left=[...launches.get(a),sender],right=[...launches.get(b),receiver]
  assert.deepEqual(compareReports(left,right),{version,offlineStarts:6,standaloneStarts:0,ticks:metrics.ticks,commands:10,reconnects:3})
  assert.throws(()=>compareReports(left,[left[0],...right.slice(1)]),/重复启动记录/)
  for(const mutate of [
    r=>r.cache.release='stale', r=>r.sync.commands.pop(), r=>r.example.digest='wrong',
    r=>r.sync.pair='wrong', r=>r.sync.connections.pop(), r=>r.sync.confirmed--
  ]){
    const copy=structuredClone(right)
    mutate(copy.at(-1))
    assert.throws(()=>compareReports(left,copy),assert.AssertionError)
  }
  if(process.argv.includes('--resume')){
    assert.ok(!faults,'Run --resume and --faults separately')
    const {resumeTest}=await import('./session-resume.mjs')
    await resumeTest({a,b,click,wait,exchange,send,issued,report})
  }
  if(faults){
    // Drop receipts after applying the command, without closing the real WebRTC channel.
    await b.evaluate(()=>{
      const send=RTCDataChannel.prototype.send
      window.drop=1
      RTCDataChannel.prototype.send=function(data){
        if(window.drop>0&&JSON.parse(data).ack!=null){window.drop--;return}
        return send.call(this,data)
      }
    })
    await send(1010)
    await wait(b,'received',11)
    await b.evaluate(()=>jump(1011))
    await wait(a,'ack',11)
    assert.equal(await b.evaluate(()=>playback.tick),1011)
    assert.equal((await report(a)).sync.resends,sender.sync.resends+1)
    await b.evaluate(()=>window.drop=4)
    await send(1012)
    await a.waitForFunction(()=>$('peerState').textContent.includes('确认超时'),null,{timeout:12000})
    assert.equal((await report(a)).sync.resends,sender.sync.resends+4)
    assert.equal(await a.locator('#peerAnswer').isDisabled(),true)
    await send(1013)
    await exchange(a,b,'peerOffer')
    await exchange(b,a,'peerAnswer')
    await click(a,'peerAccept')
    await wait(a,'ack',13)
    const recovered=(await report(b)).sync
    assert.deepEqual(recovered.commands,issued)
    assert.equal(recovered.confirmed,13)
    assert.deepEqual(await b.evaluate(()=>appliedTicks.slice(-4)),[1010,1011,1012,1013])
    console.log('Stale answers rejected, 5 receipts dropped, local cursor retained, timeout and re-pair verified')
    await b.evaluate(async version=>{
      const cache=await caches.open(version)
      await cache.put('session-link.js',new Response('old version'))
      $('peerAudit').open=true
      $('peerCheck').click()
    },version)
    await b.waitForFunction(()=>!$('peerCheck').disabled)
    assert.match(await b.locator('#peerReport').innerText(),/与发布版本不符/)
    console.log('Modified cached bytes detected')
  }
  assert.deepEqual(errors,[])
  assert.equal(await b.evaluate(()=>$('config').scrollWidth-$('config').clientWidth),0)
  console.log(JSON.stringify({version,reload,metrics,issued:sender.sync.commands,chrome:await a.evaluate(()=>navigator.userAgent)}))
}catch(error){
  for(const p of [a,b])if(p)console.log(await p.locator('#peerState').innerText())
  console.log(errors)
  throw error
}finally{for(const ctx of contexts)await ctx.close()
  rmSync(temp,{recursive:true,force:true})
  server.close()}
