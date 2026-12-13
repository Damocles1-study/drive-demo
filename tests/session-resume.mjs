import assert from 'node:assert/strict'

import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {join} from 'node:path'
import {chromium} from 'playwright'

// Playwright normally forces focus on every page. Use a fresh Chrome profile
// without that override to exercise the browser's actual freeze/resume events.
export async function nativeReceiver(temp,contexts){
  const profile=join(temp,'receiver')
  const binary=process.env.CHROME_BIN||(process.env.CHANNEL==='chromium'?chromium.executablePath():
    process.platform==='darwin'?'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome':'google-chrome')
  const child=spawn(binary,['--headless','--no-first-run','--no-default-browser-check',
    '--user-data-dir='+profile,'--remote-debugging-port=0','about:blank'],{stdio:['ignore','ignore','pipe']})
  let browser
  const exited=once(child,'exit').catch(()=>{})
  contexts.push({async close(){
    await browser?.close()
    child.kill()
    await exited
  }})
  const endpoint=await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('Chrome startup timeout')),15000)
    child.once('error',reject)
    child.stderr.on('data',chunk=>{
      const url=chunk.toString().match(/DevTools listening on (ws:\/\/127\.0\.0\.1:\S+)/)
      if(url){clearTimeout(timer);resolve(url[1])}
    })
  })
  browser=await chromium.connectOverCDP(endpoint,{noDefaults:true,isLocal:true,artifactsDir:temp})
  const control=await browser.newBrowserCDPSession()
  await control.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:temp,eventsEnabled:true})
  // With noDefaults Playwright does not own downloads. Observe Chrome's final file.
  const download=()=>new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{control.off('Browser.downloadProgress',progress);reject(Error('Download timeout'))},15000)
    function progress(event){
      if(event.state==='inProgress')return
      clearTimeout(timer)
      control.off('Browser.downloadProgress',progress)
      if(event.state==='completed')resolve(join(temp,event.guid))
      else reject(Error(event.state))
    }
    control.on('Browser.downloadProgress',progress)
  })
  return {ctx:browser.contexts()[0],download}
}

// Run against the live pair after the normal ten-command check.
export async function resumeTest({a,b,click,wait,exchange,send,issued,report}){
  const saved=p=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('drive.sync.v1')))
  const reopen=async(p,button)=>{
    assert.ok((await p.reload()).fromServiceWorker())
    await p.evaluate(async()=>{
      await tripReady
      if($('projectLog').open||!$('peerControls').hidden)throw Error('unexpected auto-resume')
      document.querySelector('[data-panel=config]').click()
      $('peerLab').open=true
    })
    if(button){
      assert.equal(await p.locator('#'+button).isVisible(),true)
      await click(p,button)
    }
  }
  const pair=async()=>{
    await exchange(a,b,'peerOffer')
    await exchange(b,a,'peerAnswer')
    await click(a,'peerAccept')
    await wait(a,'ack',issued.length)
    await wait(b,'received',issued.length)
  }
  const old=(await report(a)).sync.pair
  for(const p of [a,b]){
    assert.equal(await saved(p),null)
    await click(p,'peerKeep')
    const row=await saved(p)
    assert.deepEqual(Object.keys(row).sort(),['count','digest','host','log','session','version'])
    assert.deepEqual(row.log,issued)
  }
  const cdp=await b.context().newCDPSession(b)
  await b.evaluate(()=>{
    window.lifecycle=[]
    for(const type of ['freeze','resume'])document.addEventListener(type,()=>lifecycle.push(type))
  })
  const foreground=await b.context().newPage()
  await foreground.bringToFront()
  if(!process.argv.includes('--focus-control'))assert.equal(await b.evaluate(()=>document.visibilityState),'hidden')
  try{
    await cdp.send('Page.setWebLifecycleState',{state:'frozen'})
    await a.waitForFunction(()=>$('peerClose').disabled,null,{timeout:12000})
    await a.context().setOffline(true)
    await a.waitForFunction(()=>!navigator.onLine)
    await send(1010)
    await send(1011)
  }finally{
    await cdp.send('Page.setWebLifecycleState',{state:'active'})
    await cdp.detach()
    await b.bringToFront()
    await foreground.close()
    console.log("Lifecycle probe",await b.evaluate(()=>[lifecycle,document.visibilityState,$("peerState").textContent]))
  }
  assert.deepEqual(await b.evaluate(()=>lifecycle),['freeze','resume'])
  assert.equal((await saved(a)).count,10)
  await a.context().setOffline(false)
  await a.waitForFunction(()=>$('peerState').textContent.includes('已联网'))
  await pair()
  assert.equal(await b.evaluate(()=>playback.tick),1011)
  console.log('Freeze and resume observed, offline queue caught up to 12')

  await click(a,'peerClose')
  await b.waitForFunction(()=>$('peerClose').disabled)
  await send(1020)
  await exchange(a,b,'peerOffer')
  await exchange(b,a,'peerAnswer')
  const stale=await a.locator('#peerInput').inputValue()
  // Neither endpoint has applied this negotiation. Reload both before accepting.
  for(const p of [a,b]){
    await p.context().setOffline(true)
    await reopen(p,'peerResume')
    await p.waitForFunction(()=>!$('peerControls').hidden)
    assert.equal(await p.locator('#peerInput').inputValue(),'')
    assert.equal(await p.locator('#peerOutput').inputValue(),'')
    assert.equal(await p.locator('#peerClose').isDisabled(),true)
    assert.equal(await p.evaluate(()=>playback.tick),p===a?1020:1011)
    const {sync}=await report(p)
    assert.equal(sync.resumed,true)
    assert.equal(sync.pair,old)
    assert.equal(sync.confirmed,12)
    assert.deepEqual(sync.connections,[])
    await p.context().setOffline(false)
  }
  await send(1021)
  await exchange(a,b,'peerOffer')
  await a.locator('#peerInput').fill(stale)
  await click(a,'peerAccept')
  assert.match(await a.locator('#peerState').innerText(),/应答已过期/)
  await exchange(b,a,'peerAnswer')
  await click(a,'peerAccept')
  await wait(a,'ack',14)
  await wait(b,'received',14)
  assert.equal(await b.evaluate(()=>playback.tick),1021)
  for(const p of [a,b]){
    const {sync}=await report(p)
    assert.deepEqual(sync.commands,issued)
    assert.equal(sync.confirmed,14)
    assert.equal(sync.connections.length,1)
  }
  console.log('Reload during handshake, stale answer refused, both queues aligned at 14')
  await click(b,'peerKeep')
  assert.equal(await saved(b),null)
  await b.evaluate(()=>{
    const original=Storage.prototype.setItem
    Storage.prototype.setItem=function(k,v){
      if(k==='drive.sync.v1')throw new DOMException('Full','QuotaExceededError')
      return original.call(this,k,v)
    }
    $('peerKeep').click()
    Storage.prototype.setItem=original
  })
  assert.match(await b.locator('#peerKeepNote').innerText(),/暂存失败/)
  await send(1030)
  await wait(a,'ack',15)
  await b.evaluate(()=>{
    const send=RTCDataChannel.prototype.send
    RTCDataChannel.prototype.send=function(data){
      if(JSON.parse(data).ack===16){
        RTCDataChannel.prototype.send=send
        return
      }
      return send.call(this,data)
    }
  })
  await a.context().setOffline(true)
  await a.waitForFunction(()=>!navigator.onLine)
  await send(1031)
  await wait(b,'received',16)
  await a.context().setOffline(false)
  await wait(a,'ack',16)
  const final=(await report(a)).sync
  assert.equal(final.connections.length,1)
  assert.equal(final.resends,0)
  assert.deepEqual((await report(b)).sync.commands,issued)
  console.log('Online transition delivered the missing receipt on the open channel at 16')
  await click(b,'peerKeep')
  await b.evaluate(()=>$('randomize').click())
  assert.equal(await saved(b),null)
  const row=await saved(a)
  for(const change of [{digest:'0'.repeat(64)},{log:[...issued,99999]},{count:999},{version:'old'}]){
    await a.evaluate(value=>sessionStorage.setItem('drive.sync.v1',JSON.stringify(value)),{...row,...change})
    await reopen(a)
    if(await a.locator('#peerResume').isVisible()){
      await click(a,'peerResume')
      await a.waitForFunction(()=>$('peerState').textContent.includes('不符'))
    }
    assert.equal(await a.locator('#peerControls').isHidden(),true)
    assert.equal(await saved(a),null)
  }
  console.log('Quota failure left live sync working at 15, four invalid checkpoints refused')
}
