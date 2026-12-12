// Local repeatable comparison, no stored performance threshold.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {route,config} from './fixture.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
  await page.goto(url)
  await checkCache(page)
  await ctx.setOffline(true)
  await page.evaluate(async seed=>{
    await tripReady
    $('seed').value=seed
    await build()
    document.querySelector('[data-view="dual"]').click()
  },config.seed)
  const session=await ctx.newCDPSession(page)
  const rows=[]
  for(const mode of ['window','full','window','full','window','full']){
    const row=await page.evaluate(async mode=>{
      const ms=performance.now()
      $('replayCache').value=mode
      $('replayCache').dispatchEvent(new Event('change'))
      await tripReady
      const ready=Math.round(performance.now()-ms)
      if($('runTag').dataset.engine!=='worker'||!!replayWindow!==(mode==='window')||frames.length!==1204)
        throw Error('unexpected cache or fallback')
      const durations=[]
      let maxCached=0
      for(const i of [127,128,129,383,384,0,1203,1202,600,1,999,500,400,800,1152,255,768,256,127,844]){
        const start=performance.now()
        jump(i)
        durations.push(performance.now()-start)
        if(playback.tick!==i||currentFrame().t!==i/5)throw Error('seek mismatch')
        maxCached=Math.max(maxCached,replayWindow?.stats.cached??frames.length)
      }
      durations.sort((a,b)=>a-b)
      return {mode,ready,p95SeekMs:+durations[18].toFixed(2),maxCached,restores:replayWindow?.stats.restores}
    },mode)
    if(mode==='window')assert.ok(row.maxCached<=256&&row.restores>0)
    await session.send('HeapProfiler.collectGarbage')
    row.heapMiB=+((await session.send('Runtime.getHeapUsage')).usedSize/1048576).toFixed(2)
    rows.push(row)
  }
  console.table(rows)
  assert.deepEqual(errors,[])
}finally{await browser.close();server.close()}
