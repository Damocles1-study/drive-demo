import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve,checkCache} from './site.mjs'
import {config,route,longRoute} from './fixture.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  const ctx=await browser.newContext()
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',msg=>{if(/WebGL: (INVALID|too many)/.test(msg.text()))errors.push(msg.text())})
  await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
  await page.goto(url)
  await checkCache(page)
  await ctx.setOffline(true)
  const result=await page.evaluate(async({route,longRoute,config})=>{
    await tripReady
    document.querySelector('[data-view=driver]').click()
    const canvas=$('world'),renderer=scene.renderer,gl=renderer.getContext()
    const wait=event=>new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error(event+' timeout')),10000)
      canvas.addEventListener(event,()=>{clearTimeout(timer);resolve()},{once:true})
    })
    const check=(ok,message)=>{if(!ok)throw Error(message)}
    const counts=[]
    for(let i=0;i<3;i++){
      await activateRoute(i%2?longRoute:route,0,false,config.seed,0,{play:false})
      jump(30+i)
      if(i===1)start()
      const extension=gl.getExtension('WEBGL_lose_context')
      check(extension,'No loss injection available')
      const lost=wait('webglcontextlost')
      extension.loseContext()
      await lost
      check(!playback.playing&&!$('err').hidden&&gl.isContextLost(),'loss handling')
      const tick=playback.tick,runId=tripInput.runId
      const render=renderer.render
      const mirrors=new Set()
      renderer.render=function(graph,camera){
        render.call(this,graph,camera)
        const target=this.getRenderTarget()
        if(target?.width===128&&target.height===72)mirrors.add(target)
      }
      await new Promise(resolve=>setTimeout(resolve,250))
      const restored=wait('webglcontextrestored')
      extension.restoreContext()
      await restored
      renderer.render=render
      check(!gl.isContextLost()&&scene.renderer===renderer&&renderer.getContext()===gl,'context replaced')
      check($('err').hidden&&playback.tick===tick&&tripInput.runId===runId,'cursor changed')
      check(mirrors.size===3,'stale mirrors')
      for(const target of mirrors){
        const pixels=new Uint8Array(128*72*4)
        renderer.readRenderTargetPixels(target,0,0,128,72,pixels)
        check(pixels.some((x,i)=>i%4!==3&&x>0),'blank mirror')
      }
      const code=gl.getError(); check(code===gl.NO_ERROR,'graphics error '+code)
      counts.push({tick,mirrors:mirrors.size,...renderer.info.memory})
    }
    return counts
  },{route,longRoute,config})
  assert.deepEqual(errors,[])
  console.log(browser.version(),result)
}finally{await browser.close();server.close()}
