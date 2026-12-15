import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try {
  const page=await browser.newPage({reducedMotion:'reduce'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  const click=selector=>page.locator(selector).click()
  await page.goto(url+'?demo=1')
  await page.evaluate(()=>tripReady)
  await checkCache(page)
  await page.context().setOffline(true)
  await click('#tourExit')
  for(const [width,height] of [[1440,940],[1024,768],[880,844],[768,1024],[660,760],[390,844],[320,700],[844,390]]){
    await page.setViewportSize({width,height})
    await page.evaluate(()=>{jump(30);scrollTo(0,0)})
    const layout=await page.evaluate(()=>{
      const trouble=[]
      for(const b of document.querySelectorAll('[data-panel]')){
        b.click()
        const pane=$(b.dataset.panel)
        if(pane.scrollWidth>pane.clientWidth+1||document.documentElement.scrollWidth>innerWidth)
          trouble.push([pane.id,pane.scrollWidth-pane.clientWidth,document.documentElement.scrollWidth-innerWidth])
        if(document.querySelector('.sceneBar').scrollWidth>document.querySelector('.world').clientWidth+1)
          trouble.push('toolbar')
      }
      $('overview').click()
      return trouble
    })
    assert.deepEqual(layout,[],width+' layout '+JSON.stringify(layout))
    if(width===320){
      await click('[data-view=driver]')
      assert.ok(await page.evaluate(()=>{
        const view=$('world').getBoundingClientRect()
        const captions=[...document.querySelectorAll('.vehicleBoxes span:not([hidden]) button')].map(el=>el.getBoundingClientRect())
        return captions.length>1&&captions.every((r,i)=>r.left>=view.left&&r.right<=view.right&&
          captions.slice(i+1).every(b=>b.right<=r.left||b.left>=r.right||b.bottom<=r.top||b.top>=r.bottom))
      }))
    }
    if(width<=760){
      await click('#allPanels')
      assert.equal(await page.locator('#panelList').evaluate(el=>el.scrollWidth===el.clientWidth),true)
    }
    await click('[data-panel=algorithm]')
    await click('#focusScene')
    assert.ok(await page.locator('#algorithm').isHidden())
    assert.equal(await page.evaluate(()=>$('world').clientWidth),width)
    assert.ok(await page.evaluate(()=>document.querySelector('.transport').getBoundingClientRect().bottom<=innerHeight+1))
    await click('.extraViews summary')
    await page.keyboard.press('Escape')
    assert.equal(await page.locator('#focusScene').getAttribute('aria-pressed'),'true')
    await page.keyboard.press('Escape')
    assert.ok(await page.locator('#algorithm').isVisible())
    assert.equal(await page.evaluate(()=>playback.tick),30)
    await click('#algorithm .closePanel')
    await page.locator('#scrub').fill('126')
    assert.ok(await page.evaluate(()=>playback.tick===126&&$('overview').getAttribute('aria-pressed')==='true'&&!$('projectLog').open))
    assert.deepEqual(errors,[])
    console.log(width,height,'panels, focus, menu, replay OK')
  }
}finally{await browser.close();server.close()}
