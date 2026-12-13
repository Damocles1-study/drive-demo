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
    await page.locator('[data-panel=tests]').click()
    await page.locator('#recordLab summary').click()
    const label=id=>page.locator('#'+id).innerText()
    assert.match(await label('recordCount'),/40 \/ 40.*18 段/)
    assert.equal(await page.locator('#recordBars span').count(),40)
    if(process.argv.includes('--preview'))await page.locator('#recordLab').screenshot({path:'.bench/dataset-'+width+'.png'})
    await page.click('#recordNext')
    assert.match(await label('recordDetail'),/多偏离/)
    await page.selectOption('#recordModel','stage4')
    assert.match(await label('recordCount'),/38 \/ 40/)
    assert.equal(await page.locator('#recordBars .missing').count(),2)
    await page.locator('#recordCursor').fill('24')
    assert.match(await label('recordDetail'),/无法估速/)
    await page.click('#recordNext')
    assert.match(await label('recordSlot'),/28 \/ 40/)
    const result=await page.evaluate(()=>({
      offline:navigator.onLine===false,closed:!$('projectLog').open,
      overflow:$('tests').scrollWidth-$('tests').clientWidth
    }))
    assert.ok(result.offline&&result.closed&&result.overflow<=1)
    assert.deepEqual(errors,[])
    console.log(width,result)
    await ctx.close()
  }
}finally{await browser.close();server.close()}
