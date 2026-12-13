import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve,checkCache} from './site.mjs'
import {config} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'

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
    },{route:{...fixedRoutes()[0],continuous:true},config:{...config,meeting:'priority',motion:'terminal'}})
    await page.goto(url)
    await checkCache(page)
    await ctx.setOffline(true)
    await page.reload()
    const data=await page.evaluate(async()=>{
      await tripReady
      document.querySelector('[data-panel=systems]').click()
      $('vehicleLab').open=true
      $('vehicleCheck').click()
      const report=$('vehicleReport')
      const button=[...report.querySelectorAll('button')].find(b=>b.textContent.includes('首次路幅警示'))
      button?.click()
      return {engine:$('runTag').dataset.engine,text:report.textContent,tick:playback.tick,
        overflow:$('systems').scrollWidth-$('systems').clientWidth,closed:!$('projectLog').open}
    })
    assert.deepEqual(errors,[])
    assert.equal(data.engine,'worker')
    assert.match(data.text,/65 帧/)
    assert.match(data.text,/18 \/ 0 次/)
    assert.match(data.text,/0\.02 m/)
    assert.equal(data.tick,296)
    assert.ok(data.closed&&data.overflow<=1)
    console.log(width,data)
    await ctx.close()
  }
}finally{await browser.close();server.close()}
