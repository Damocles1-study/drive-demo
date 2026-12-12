import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {fixedRoutes} from './routes.mjs'
const {url,server}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  for(const mobile of [false,true]){
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile})
    const page=await context.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),fixedRoutes()[0])
    await page.goto(url,{waitUntil:'networkidle'})
    await checkCache(page)
    await context.setOffline(true)
    assert.ok((await page.reload()).fromServiceWorker())
    await page.evaluate(()=>tripReady)
    await page.click('[data-panel="audit"]')
    await page.click('#laneAudit summary')
    await page.locator('#laneRows button').first().click()
    await page.waitForSelector('#trialMap')
    const tick=await page.evaluate(()=>playback.tick)
    assert.match(await page.textContent('#trialResult'),/发生接触/)
    await page.click('#narrowExample')
    assert.match(await page.textContent('#trialTitle'),/固定难例/)
    const result=()=>page.textContent('#trialResult')
    assert.match(await result(),/发生接触/)
    const time=await page.inputValue('#trialTick')
    await page.locator('#trialTick').press('Home')
    assert.equal(await page.inputValue('#trialTick'),'0')
    await page.click('#trialHit')
    assert.equal(await page.inputValue('#trialTick'),time)
    await page.selectOption('#trialMode','guarded')
    assert.match(await result(),/未驶离/)
    await page.selectOption('#trialMode','together')
    assert.match(await result(),/发生接触/)
    assert.ok(await page.evaluate(tick=>!playback.playing&&tick===playback.tick&&
      !$('projectLog').open&&document.documentElement.scrollWidth===innerWidth&&
      $('trialMap').getBoundingClientRect().width>180,tick))
    if(process.env.CAPTURE)await page.screenshot({path:'.bench/lab-'+mobile+'.png'})
    assert.deepEqual(errors,[])
    console.log({mobile,tick,time})
    await context.close()
  }
}finally{await browser.close();server.close()}
