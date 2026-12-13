import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache,version} from './site.mjs'
import {config,route,longRoute} from './fixture.mjs'

// Continuous offline playback interleaved with route changes, audio and context loss.
// Keep weak identities only, so the instrumentation can't retain discarded scenes.
const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  const ctx=await browser.newContext(),page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(/WebGL: (INVALID|too many)/.test(m.text()))errors.push(m.text())})
  await page.addInitScript(({route,config})=>{
    sessionStorage.setItem('drive.route',JSON.stringify(route))
    sessionStorage.setItem('drive.config',JSON.stringify(config))
    const active=new Set(),seen=new WeakSet()
    const stats=window.contextStats={created:0,closed:0,webgl:0,active:0,lost:0,restored:0}
    const native=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(...args){
      const context=native.apply(this,args)
      if(context&&/webgl/.test(args[0])&&!seen.has(context)){
        seen.add(context)
        stats.webgl++
        this.addEventListener('webglcontextlost',()=>stats.lost++)
        this.addEventListener('webglcontextrestored',()=>stats.restored++)
      }
      return context
    }
    window.AudioContext=class extends AudioContext{
      constructor(...args){
        super(...args)
        stats.created++
        active.add(this)
        stats.active=active.size
      }
      async close(){
        await super.close()
        if(this.state==='closed'&&active.delete(this))stats.closed++
        stats.active=active.size
      }
    }
  },{route,config})
  await page.goto(url)
  await checkCache(page)
  await ctx.setOffline(true)
  const cdp=await ctx.newCDPSession(page)
  await page.evaluate(async()=>{
    await tripReady
    document.querySelector('[data-view=driver]').click()
    window.initialGL=scene.renderer.getContext()
  })
  const samples=[],start=Date.now()
  let cycle=0
  do{
    cycle++
    const state=await page.evaluate(async({cycle,route,seed})=>{
      const delay=ms=>new Promise(r=>setTimeout(r,ms))
      const gl=window.initialGL,canvas=$('world')
      const event=name=>new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error(name+' timeout')),10000)
        canvas.addEventListener(name,()=>{clearTimeout(timer);resolve()},{once:true})
      })
      if(!await activateRoute(route,0,false,seed,0,{play:false}))throw Error('trip not ready')
      jump(30)
      await $('sound').onclick()
      start()
      await delay(1800)
      if(cycle%10===0){
        const ext=gl.getExtension('WEBGL_lose_context')
        const lost=event('webglcontextlost')
        ext.loseContext()
        await lost
        await delay(250)
        const restored=event('webglcontextrestored')
        ext.restoreContext()
        await restored
      }
      pause()
      await $('sound').onclick()
      const tick=playback.tick
      jump(30)
      if(tick<=30||gl!==scene.renderer.getContext()||gl.isContextLost()||gl.getError()||!$('err').hidden)
        throw Error('playback / context failure at cycle '+cycle)
      return {tick,...window.contextStats,...scene.renderer.info.memory}
    },{cycle,route:cycle%2?longRoute:route,seed:config.seed})
    assert.equal(state.created,cycle)
    assert.equal(state.active,0)
    assert.equal(state.closed,cycle)
    assert.equal(state.webgl,1)
    assert.equal(state.restored,Math.floor(cycle/10))
    assert.equal(state.lost,state.restored)
    if(cycle%10===0||cycle===2){
      await cdp.send('HeapProfiler.collectGarbage')
      const {usedSize}=await cdp.send('Runtime.getHeapUsage')
      samples.push({cycle,ms:Date.now()-start,usedSize,...state})
      console.error(samples.at(-1))
    }
  }while(Date.now()-start<300000||cycle<100||cycle%10)
  assert.deepEqual(errors,[])
  const last=samples.at(-1)
  console.log(JSON.stringify({version,browser:browser.version(),samples,
    leakedContexts:last.active+last.webgl-1,errors},null,2))
}finally{await browser.close();server.close()}
