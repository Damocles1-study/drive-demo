import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {route,config,longRoute,read} from './fixture.mjs'
import {checkPlayback} from './playback.mjs'
import {checkLateReplies} from './jobs.mjs'
import {serve,checkCache} from './site.mjs'

export async function snapshots(consumers=false){
  const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
  const {server,url}=await serve()
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:900}})
    const page=await ctx.newPage()
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
    await page.goto(url)
    await checkCache(page)
    await page.waitForLoadState('networkidle')
    await ctx.setOffline(true)
    assert.ok((await page.reload()).fromServiceWorker())
    await page.evaluate(seed=>{pause();$('seed').value=seed;return build()},config.seed)
    await page.evaluate(checkLateReplies)
    await page.addScriptTag({path:'tests/legacy-snapshot.js'})
    await page.addScriptTag({path:'tests/snapshot-check.js'})
    await page.addScriptTag({path:'tests/chunks.js'})
    await page.addScriptTag({path:'tests/async-trip.js'})
    console.log('Async trip',await page.evaluate(r=>checkAsyncTrip(r),longRoute))
    await assert.rejects(page.evaluate(()=>{
      const changed=structuredClone(frames[0])
      changed.p.x+=0.001
      compareFrames()(frames[0],changed,'negative/0/0')
    }),/negative\/0\/0\.p\.x expected/)
    if(consumers)await page.addScriptTag({path:'tests/consumers.js'})
    const {results,chunks}=await page.evaluate(async({longRoute,lib,consumers})=>{
      const api=await import(lib)
      const chunks=await checkChunks(api.loadReplay,longRoute)
      const results=[]
      async function collect(id){
        const {row,result}=await checkSnapshots(id,api)
        if(consumers){
          const original=await checkConsumers(row)
          const previous={frames,run,events}
          try{
            frames=result.frames
            run=result.state
            events=run.events
            refreshJournal()
            const local=await checkConsumers(row)
            compareFrames()(original.file,local.file,id+' export')
            compareFrames()(original.visits,local.visits,id+' visits')
            row.visits=local.visits
          }finally{
            ;({frames,run,events}=previous)
            refreshJournal()
          }
        }
        results.push(row)
      }
      for(const [label,button] of [['shanghai'],['van','trackingLesson'],['corner','cornerLesson']]){
        if(button){$(button).click();await tripReady}
        if(button&&N.route.trackingLesson!==label)throw Error(label+' not loaded')
        await collect(label)
        if(button){$('returnTrip').click();await tripReady}
      }
      await activateRoute(longRoute,0,false,20261212)
      for(let stage=0;stage<N.stages.length;stage++){
        const prev=frames.at(-1)
        if(stage)await finishStage()
        const first=frames[0]
        if(N.stage!==stage||stage&&(first.km!==prev.km||first.energy!==prev.energy))
          throw Error('stage '+stage+' discontinuity')
        await collect('long')
      }
      return {results,chunks}
    },{longRoute,consumers,lib:'data:text/javascript;base64,'+Buffer.from(read('dist/replay.mjs')).toString('base64')})
    console.log('Chunks',chunks)
    assert.equal(results[0].count,1204)
    assert.ok(results.length>=5)
    for(let i=4;i<results.length;i++)assert.equal(results[i].firstMs,results[i-1].lastMs)
    if(consumers)console.log('Playback',await page.evaluate(checkPlayback,{route,longRoute,seed:config.seed}))
    assert.deepEqual(errors,[])
    console.table(results.map(({visits,...row})=>({...row,...visits})))
    return results
  }finally{await browser.close();server.close()}
}

if(import.meta.main)await snapshots()
