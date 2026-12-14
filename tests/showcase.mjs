import {chromium} from 'playwright'
import {mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'

const {server,url}=await serve(),browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
const save=process.argv.includes('--screens')
if(save)mkdirSync('docs/images',{recursive:true})
try{
 for(const width of [1440,390,320,880]){
  const ctx=await browser.newContext({viewport:{width,height:width===1440?940:844},hasTouch:width<=390})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const by=id=>page.locator('#'+id)
  const click=id=>by(id).click()
  const shot=async(name,area=page)=>{
    if(!save||width!==1440)return
    await page.evaluate(()=>document.fonts.ready)
    await area.screenshot({path:'docs/images/'+name+'.png',animations:'disabled'})
  }
  await page.goto(url+'?demo=1')
  await checkCache(page)
  await page.evaluate(()=>tripReady)
  const size=async()=>assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
  await size()
  assert.equal(await by('tourPanel').isVisible(),true)
  assert.ok(await page.evaluate(()=>!playback.playing&&!$('projectLog').open&&currentFrame().mode==='弯道预减速'))
  const tick=await page.evaluate(()=>playback.tick)
  await shot('decision')
  if(width===1440){
    await by('comfort').fill('1.75')
    await page.evaluate(()=>tripReady)
    assert.ok(await by('tourPanel').isVisible())
    assert.equal(await page.evaluate(()=>playback.tick),tick)
  }
  await click('helpOpen')
  await click('guideQuestions')
  assert.equal(await by('guideFaq').isVisible(),true)
  await page.keyboard.press('Escape')
  assert.equal(await by('guide').isVisible(),false)
  assert.ok(await by('algorithm').isVisible())
  await click('tourNext')
  assert.ok(await by('loopPlot').isVisible())
  assert.match(await by('loopState').innerText(),/400 ms/)
  await click('tourNext')
  assert.match(await by('recordDetail').innerText(),/10.179 m.*3.417 m/)
  assert.equal(await page.evaluate(()=>playback.tick),tick)
  await size()
  await shot('prediction',by('recordLab'))
  await click('tourPrev')
  await click('tourNext')
  await click('tourNext')
  assert.ok(await by('tourPanel').isHidden())
  await page.evaluate(()=>jump(30))
  await shot('cockpit')
  await click('faqOpen')
  await click('guideHow')
  await click('guideStart')
  await click('tourExit')
  await page.locator('[data-panel=systems]').click()
  await by('vehicleLab').locator('summary').click()
  await by('vehicleChoice').selectOption('3')
  await by('vehicleTick').fill('80')
  assert.match(await by('vehicleStats').innerText(),/30.64 \/ 15.24 Wh/)
  await ctx.setOffline(true)
  assert.ok((await page.goto(url)).fromServiceWorker())
  await page.evaluate(()=>tripReady)
  assert.ok(await by('tourPanel').isHidden())
  assert.ok(await page.evaluate(()=>!$('projectLog').open&&playback.playing))
  await click('tourStart')
  await click('tourNext')
  assert.ok(await by('loopPlot').isVisible())
  await click('tourExit')
  assert.deepEqual(errors,[])
  console.log(width,'guide, FAQ, energy, offline tour OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
