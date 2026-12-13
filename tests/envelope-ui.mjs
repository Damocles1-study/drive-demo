import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {config,route} from './fixture.mjs'
const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  for(const width of [1440,390]){
    const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390})
    const page=await ctx.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(({route,config})=>{
      sessionStorage.setItem('drive.route',JSON.stringify(route))
      sessionStorage.setItem('drive.config',JSON.stringify(config))
    },{route,config})
    await page.goto(url)
    await checkCache(page)
    await ctx.setOffline(true)
    await page.reload()
    await page.evaluate(async()=>{await tripReady})
    await page.click('[data-panel=systems]')
    await page.click('#turnLab summary')
    await page.click('#turnSearch')
    assert.match(await page.textContent('#turnStatus'),/车身积分/)
    await page.click('#turnExample')
    await page.waitForFunction(()=>!$('turnExample').disabled)
    assert.deepEqual(errors,[])
    const status=await page.textContent('#turnStatus')
    assert.match(status,/14 条通过/)
    assert.match(await page.textContent('#turnMetrics'),/2\.35 m/)
    assert.match(await page.textContent('#turnTime'),/R/)
    assert.match(await page.textContent('#turnOverlap'),/64 帧重叠，当前有重叠/)
    await page.selectOption('#turnWait','5')
    assert.match(await page.textContent('#turnOverlap'),/74 帧重叠/)
    assert.match(await page.textContent('#turnMetrics'),/33.2 s/)
    await page.evaluate(()=>{$('turnCursor').value=83;$('turnCursor').oninput()})
    assert.match(await page.textContent('#turnTime'),/等待换挡/)
    if(process.env.TURN_PLOTS)await page.locator('#turnPlot').screenshot({path:process.env.TURN_PLOTS+'/'+width+'.png'})
    const state=await page.evaluate(()=>{
      const before=playback.tick
      $('turnCursor').value=$('turnCursor').max
      $('turnCursor').oninput()
      return {before,after:playback.tick,output:$('turnTime').textContent,
        overflow:$('systems').scrollWidth-$('systems').clientWidth,closed:!$('projectLog').open}
    })
    assert.equal(state.before,state.after)
    assert.match(state.output,/D · 0\.00 m/)
    assert.ok(state.overflow<=1&&state.closed)
    await page.click('#turnLocate')
    assert.equal(await page.evaluate(()=>playback.tick),3502)
    await page.selectOption('#turnDirection','forward')
    assert.match(await page.textContent('#turnStatus'),/无解/)
    assert.ok(await page.isHidden('#turnResult'))
    await page.selectOption('#turnTarget','center')
    await page.selectOption('#turnDirection','both')
    assert.match(await page.textContent('#turnStatus'),/超出末端截面/)
    assert.match(await page.textContent('#turnMetrics'),/0\.00 m/)
    await page.evaluate(async()=>{await build()})
    assert.ok(await page.isHidden('#turnResult'))
    assert.equal(await page.textContent('#turnStatus'),'')
    assert.deepEqual(errors,[])
    console.log(width,status,state)
    await ctx.close()
  }
}finally{await browser.close();server.close()}
