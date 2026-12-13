import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve,checkCache} from './site.mjs'
import {route} from './fixture.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  for(const width of [1440,390]){
    const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:width===390})
    const page=await ctx.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
    await page.goto(url)
    await checkCache(page)
    await ctx.setOffline(true)
    await page.reload()
    await page.evaluate(async()=>{await tripReady})
    await page.locator('[data-panel=perception]').click()
    await page.locator('#loopLab summary').click()
    await page.waitForFunction(()=>document.querySelector('#loopChoices [aria-current]'))
    assert.equal(await page.locator('#loopCase option').count(),48)
    assert.match(await page.locator('#loopScore').innerText(),/两秒窗口/)
    await page.selectOption('#loopCase','32')
    await page.click('#loopBrake')
    assert.match(await page.locator('#loopScore').innerText(),/闯红 0.*无目标/)
    await page.selectOption('#loopCase','0')
    await page.locator('#loopTick').fill('35')
    assert.match(await page.locator('#loopTime').innerText(),/7.0 s/)
    const data=await page.evaluate(()=>({
      choices:$('loopChoices').children.length,closed:!$('projectLog').open,
      overflow:$('perception').scrollWidth-$('perception').clientWidth,score:$('loopScore').textContent
    }))
    assert.ok(data.overflow<=1&&data.closed&&data.choices===6)
    assert.deepEqual(errors,[])
    console.log(width,data)
    await ctx.close()
  }
}finally{await browser.close();server.close()}
