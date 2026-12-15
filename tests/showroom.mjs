import assert from 'node:assert/strict'
import {chromium,webkit} from 'playwright'
import {serve,checkCache} from './site.mjs'
const wk=process.argv.includes('--webkit')
const {url,server}=await serve()
const browser=await (wk?webkit.launch():chromium.launch({channel:process.env.CHANNEL||'chrome'}))
try{
 for(const width of [1366,390]){
  const mobile=width===390
  const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile})
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(url)
  if(!wk){await checkCache(p);await ctx.setOffline(true);assert.ok((await p.reload()).fromServiceWorker())}
  await p.evaluate(()=>tripReady)
  await p.evaluate(()=>{pause();jump(30);scrollTo(0,0)})
  await p.click('.heroActions a')
  const snap=i=>p.waitForFunction(i=>{
    const el=$('product')
    return document.querySelector('.exhibit').dataset.step===String(i)&&
      Math.abs(el.getBoundingClientRect().top+(el.offsetHeight-el.firstElementChild.offsetHeight)*i/2)<1.5
  },i)
  const current=()=>p.locator('.features>div:not([inert]) button')
  const tab=i=>p.locator('.productSteps button').nth(i)
  await snap(0)
  assert.ok(await p.evaluate(()=>!$('modelCar').hidden&&$('modelCar').width>320))
  const {x,y,width:w}=await tab(0).boundingBox()
  await p.mouse.move(x+w/2,y+22)
  await p.mouse.down()
  await p.mouse.move(x+w*1.5,y+22,{steps:6})
  await p.waitForSelector('.productLens.refracting')
  await p.keyboard.press('Escape');await p.mouse.up()
  await snap(0)
  await tab(0).press('ArrowRight');await snap(1)
  await tab(2).click();await snap(2)
  assert.ok(await p.evaluate(()=>!$('projectLog').open&&playback.tick===30&&document.body.scrollWidth===innerWidth))
  for(const i of [2,1,0]){
    // Hit the visible sticky control without an implicit scrollIntoView.
    await current().evaluate(el=>Promise.all(el.parentElement.getAnimations().map(a=>a.finished)))
    const hit=await current().evaluate(el=>{
      const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
      return {x,y,visible:document.elementFromPoint(x,y)===el}
    })
    assert.ok(hit.visible,'feature '+i+' hit target')
    if(mobile)await p.touchscreen.tap(hit.x,hit.y)
    else await p.mouse.click(hit.x,hit.y)
    await p.waitForFunction(i=>[view==='dual'&&liveSplit===null,!$('perception').hidden&&$('loopLab').open,!$('algorithm').hidden][i]&&
      $('desk').getBoundingClientRect().top<=1,i)
    assert.equal(await p.evaluate(()=>playback.tick),30)
    if(i){
      await p.waitForTimeout(750)
      await p.evaluate(i=>{const e=$('product');scrollBy(0,e.getBoundingClientRect().top+(e.offsetHeight-e.firstElementChild.offsetHeight)*i/2)},i-1)
      await snap(i-1)
    }
  }
  await p.emulateMedia({reducedMotion:'reduce'})
  await p.evaluate(()=>$('product').scrollIntoView())
  await tab(0).press('End')
  await p.waitForSelector('.exhibit[data-step="2"]')
  await p.click('#skipProduct')
  await p.waitForFunction(()=>$('desk').getBoundingClientRect().top<=1)
  assert.deepEqual(errors,[])
  console.log(wk?'WebKit':'Chrome',width,'3D, drag cancel, scroll, keyboard, 3 experiments, reduce motion OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
