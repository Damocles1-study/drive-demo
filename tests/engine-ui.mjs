import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {route} from './fixture.mjs'

export async function liveControls(page){
  const click=id=>page.locator('#'+id).click()
  const state=()=>page.locator('#engineStatus').innerText()
  const waitFor=text=>page.waitForFunction(text=>document.getElementById('engineStatus').textContent.includes(text),text)
  const main=await page.evaluate(()=>playback.tick)
  await page.locator('[data-panel=tests]').click()
  await page.locator('#engineLab summary').click()
  await page.locator('#engineBackend').selectOption('python')
  await click('engineOpen')
  await waitFor('第 0 步')
  await click('engineStep')
  await waitFor('第 25 步')
  await page.context().setOffline(true)
  await click('engineStep')
  await waitFor('直连中断')
  assert.match(await state(),/最后确认 · 第 25 步/)
  assert.equal(await page.locator('#engineStep').isDisabled(),true)
  await click('engineResume')
  await click('engineStep')
  assert.match(await state(),/浏览器续算 · 第 50 步/)
  await page.context().setOffline(false)
  await click('engineEnd')
  await waitFor('实验已结束')
  assert.equal(await page.evaluate(()=>playback.tick),main)
  console.log('Live controls paused at 25, browser continued to 50. Main cursor unchanged.')
}

export async function offlineControls(){
  const {server,url}=await serve()
  const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
  try{
    for(const width of [1440,390]){
      const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390})
      const page=await ctx.newPage(),errors=[],calls=[]
      page.on('pageerror',e=>errors.push(e.message))
      page.on('request',r=>{if(r.url().endsWith('/engine'))calls.push(r.url())})
      await page.addInitScript(r=>sessionStorage.setItem('drive.route',JSON.stringify(r)),route)
      await page.goto(url)
      await checkCache(page)
      await ctx.setOffline(true)
      assert.ok((await page.reload()).fromServiceWorker())
      assert.ok(await page.evaluate(async()=>await tripReady&&run.done&&!$('projectLog').open))
      await page.locator('[data-panel=tests]').click()
      await page.locator('#engineLab summary').click()
      await page.waitForFunction(()=>$('engineValues').textContent.includes('速度差'))
      const value=()=>page.locator('#engineValues').innerText()
      assert.match(await value(),/1\.258 m\/s/)
      assert.equal(await page.locator('#engineLive').isHidden(),true)
      assert.equal(await page.evaluate(()=>$('engineActual').points.length),51)
      assert.equal(await page.evaluate(()=>$('tests').scrollWidth-$('tests').clientWidth),0)
      await page.locator('#engineCursor').fill('0')
      assert.match(await value(),/速度差 0\.000/)
      await page.locator('#engineKind').selectOption('python')
      await page.locator('#engineCursor').fill('50')
      assert.match(await value(),/10\.0 秒 · 速度差 0\.000/)
      assert.deepEqual(errors,[])
      assert.deepEqual(calls,[])
      console.log('Offline engine comparison',width,'OK')
      await ctx.close()
    }
  }finally{await browser.close();server.close()}
}
if(import.meta.main)await offlineControls()
