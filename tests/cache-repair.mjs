import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {read,route,config} from './fixture.mjs'
import {checkCache,files,serve,version} from './site.mjs'

let wrong=false
const requests=[]
const {server,url}=await serve(path=>{
  requests.push(path)
  // Retain the previous stream-cloning path to reproduce intermittent Chrome aborts.
  if(path==='offline-worker.js'&&process.argv.includes('--stream-control')){
    return read(path).replace('const bytes=await response.arrayBuffer();',
      'const bytes=await response.clone().arrayBuffer();').replace('return new Response(bytes,{headers});','return response;')
  }
  return wrong&&path==='session-link.js'?read(path)+'\n// other release':read(path)
})
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  const ctx=await browser.newContext({viewport:{width:390,height:844},hasTouch:true})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.on('requestfailed',r=>{
    if(r.url().startsWith(url)&&r.resourceType()==='script'){
      console.error(r.url(),r.failure())
      errors.push(r.url()+' '+r.failure()?.errorText)
    }
  })
  await p.addInitScript(({route,config})=>{
    sessionStorage.setItem('drive.route',JSON.stringify(route))
    sessionStorage.setItem('drive.config',JSON.stringify(config))
  },{route,config})
  await p.goto(url)
  await checkCache(p)
  await p.evaluate(async()=>{
    await tripReady
    document.querySelector('[data-panel=config]').click()
    $('peerLab').open=$('peerAudit').open=true
  })
  async function check(pattern,button='peerRepair'){
    await p.locator('#'+button).click()
    await p.waitForFunction(()=>!$('peerRepair').disabled)
    const message=await p.locator('#peerReport').innerText()
    console.log(message)
    assert.match(message,pattern)
  }
  const remove=path=>p.evaluate(async({version,path})=>(await caches.open(version)).delete(path),{version,path})
  const fetchStatus=path=>p.evaluate(async path=>(await fetch(path)).status,path)
  const offline=async value=>{
    await ctx.setOffline(value)
    await p.waitForFunction(value=>navigator.onLine!==value,value)
  }
  await check(new RegExp(files.length+' 项离线文件校验通过'),'peerCheck')
  assert.ok(await remove('session-link.js'))
  await offline(true)
  await check(/文件数量异常/,'peerCheck')
  await check(/当前离线/)
  await offline(false)
  wrong=true
  assert.equal(await fetchStatus('session-link.js'),503)
  await check(/服务器文件与当前版本不符/)
  assert.equal(await remove('session-link.js'),false)
  await p.evaluate(async v=>(await caches.open(v)).put('session-link.js',new Response('bad script')),version)
  assert.equal(await fetchStatus('session-link.js'),503)
  wrong=false
  assert.equal(await fetchStatus('session-link.js'),200)
  await checkCache(p)
  await p.evaluate(async v=>(await caches.open(v)).put('drive-192.png',new Response('wrong')),version)
  assert.ok(await remove('drive-512.png'))
  requests.length=0
  await check(/已修复 2 项/)
  assert.deepEqual(requests.filter(r=>files.includes(r)),['drive-192.png','drive-512.png'])
  assert.ok(await p.evaluate(v=>caches.delete(v),version))
  await check(/离线版本缺失/,'peerCheck')
  const cdp=await ctx.newCDPSession(p)
  const origin=new URL(url).origin
  try{
    await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:1024})
    await check(/存储空间不足/)
    assert.equal(await fetchStatus('session-link.js'),200)
  }finally{
    await cdp.send('Storage.overrideQuotaForOrigin',{origin})
    await cdp.detach()
  }
  await p.evaluate(v=>caches.delete(v),version)
  await check(new RegExp('已修复 '+files.length+' 项'))
  await checkCache(p)
  assert.equal(await p.evaluate(()=>$('config').scrollWidth-$('config').clientWidth),0)
  await offline(true)
  const repeats=process.argv.includes('--stress')?12:1
  for(let i=0;i<repeats;i++){
    assert.ok((await p.reload()).fromServiceWorker())
    assert.deepEqual(errors,[])
    assert.ok(await p.evaluate(async()=>await tripReady&&run.done&&$('runTag').dataset.engine==='worker'&&!$('projectLog').open))
    assert.deepEqual(errors,[])
    console.log('Verified offline reload',i+1)
  }
  console.log('Full cache restored, offline Worker playback verified')
}finally{await browser.close();server.close()}
