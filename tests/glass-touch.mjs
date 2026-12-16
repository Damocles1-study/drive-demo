import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {serve} from './site.mjs'

const {server,url}=await serve()
const wk=process.argv.includes('--webkit')
const browser=wk?await webkit.launch():await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
 const p=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
 const errors=[]
 p.on('pageerror',e=>errors.push(e.message))
 p.setDefaultTimeout(8000)
 await p.goto(url,{timeout:60000})
 await p.evaluate(()=>tripReady)
 await p.evaluate(()=>{pause();jump(30);scrollTo(0,0)})
 const c=wk?null:await p.context().newCDPSession(p)
 async function pointer(type,pt){
   if(c)return c.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:pt?[pt]:[]})
   if(pt)await p.mouse.move(pt.x,pt.y)
   if(type==='Start')await p.mouse.down()
   if(type==='End')await p.mouse.up()
 }
 const center=async selector=>{
   const r=await p.locator(selector).boundingBox()
   return {x:r.x+r.width/2,y:r.y+r.height/2}
 }
 async function diagonal(start,end,lens){
   const a=await center(start),b=await center(end)
   const before=await p.evaluate(()=>scrollY)
   if(lens==='.lens'){
     // Force a real capture handoff after the first move, before leaving the rail.
     await p.evaluate(()=>{
       const rail=document.querySelector('.viewModes')
       rail.addEventListener('lostpointercapture',()=>rail.dataset.handoff='yes',{once:true})
       rail.addEventListener('pointermove',e=>rail.releasePointerCapture(e.pointerId),{once:true})
     })
   }
   await pointer('Start',a)
   for(const [dx,dy] of [[7,13],[13,24],[b.x-a.x,28],[28,18],[b.x-a.x,21]]){
     await pointer('Move',{x:a.x+dx,y:a.y+dy})
   }
   await p.waitForTimeout(220)
   const r=await p.locator(lens).boundingBox()
   assert.ok(r&&r.height>46&&Math.abs(r.x+r.width/2-b.x)<4,'raised at destination '+lens)
   await pointer('End')
   await p.waitForFunction(s=>document.querySelector(s).getAttribute('aria-pressed')==='true',end)
   if(lens!=='.productLens')assert.equal(await p.evaluate(()=>scrollY),before)
 }
 await diagonal('#chaptersRail button:first-child','#chaptersRail button:nth-child(3)','.chapterLens')
 await p.evaluate(()=>$('product').scrollIntoView())
 await p.waitForSelector('.exhibit[data-step="0"]')
 await diagonal('.productSteps button:first-child','.productSteps button:nth-child(3)','.productLens')
 await p.waitForTimeout(480)
 await p.evaluate(()=>document.querySelector('.sceneBar').scrollIntoView({block:'center'}))
 await diagonal('[data-view=driver]','[data-view=dual]','.lens')
 await p.waitForFunction(()=>liveSplit===null)
 assert.equal(await p.locator('.viewModes').getAttribute('data-handoff'),'yes')
 const ink=await p.locator('.ink span').first().evaluate(el=>getComputedStyle(el).color)
 assert.notEqual(ink,await p.locator('[data-view=display]').evaluate(el=>getComputedStyle(el).color))
 await p.locator('.extraViews summary').tap()
 await p.waitForTimeout(400)
 await diagonal('[data-view=chase]','[data-view=camera]','#cameraModes canvas')
 await p.locator('[data-view=chase]').tap()
 await p.waitForFunction(()=>view==='chase')
 await diagonal('#lookAhead','#lookRight','#seatModes canvas')
 assert.ok(await p.evaluate(()=>view==='driver'&&$('world').dataset.look==='right'&&$('cab').classList.contains('lookRight')))
 await p.locator('#lookAhead').tap()
 assert.ok(await p.evaluate(()=>!$('world').dataset.look&&!$('cab').classList.contains('lookRight')&&playback.tick===30))
 await p.locator('.extraViews summary').tap()
 for(const on of [false,true]){
   await pointer('Start',await center('#focusScene'))
   await p.waitForTimeout(640)
   assert.ok(await p.evaluate(on=>$('lab').classList.contains('focused')===on&&$('focusScene').classList.contains('glassHeld')&&
     getComputedStyle($('focusScene')).backgroundImage.includes('radial-gradient'),on))
   await pointer('End')
   await p.waitForFunction(on=>$('lab').classList.contains('focused')!==on&&!document.querySelector('.glassHeld'),on)
   await p.waitForTimeout(410)
 }
 await p.locator('[data-panel=navigation]').click()
 await p.evaluate(()=>$('mapModes').scrollIntoView({block:'center'}))
 await p.waitForTimeout(460)
 await diagonal('#mapFollow','#mapAll','#mapModes canvas')
 assert.equal(await p.evaluate(()=>$('map').dataset.zoom),'all')
 await pointer('Start',await center('#mapMinus'))
 await p.waitForTimeout(510)
 assert.ok(await p.evaluate(()=>mapFactor===1&&getComputedStyle($('mapMinus')).backgroundImage.includes('radial-gradient')))
 await pointer('End')
 await p.waitForFunction(()=>mapFactor<1)
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
 await p.locator('#projectLog>summary').tap()
 await p.waitForSelector('#journalEntries p')
 const width=()=>p.evaluate(()=>document.scrollingElement.scrollWidth)
 assert.equal(await width(),390)
 await p.locator('#journalNext').tap()
 await p.locator('#journalPrev').tap()
 await p.locator('#journalEntries details>summary').first().tap()
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight))
 const bottom=await p.evaluate(()=>scrollY)
 for(let i=0;i<2;i++){
   if(c){
     await pointer('Start',{x:155,y:185})
     for(let j=1;j<=8;j++)await pointer('Move',{x:155,y:185+50*j})
     await pointer('End')
   }else{
     await p.mouse.move(155,210)
     await p.keyboard.press('PageUp')
   }
   await p.waitForTimeout(300)
 }
 const back=await p.evaluate(()=>scrollY)
 assert.ok(bottom-back>500,'scroll back '+bottom+' -> '+back)
 await p.locator('.journalBack').tap()
 await p.waitForFunction(()=>$('desk').getBoundingClientRect().top<=1&&$('desk').getBoundingClientRect().bottom>0)
 await p.reload({timeout:60000})
 assert.ok(await p.evaluate(()=>!$('projectLog').open))
 if(c){
   await p.goto(url+'optics/index.html')
   const pos=await center('#lens')
   await pointer('Start',pos)
   await pointer('Move',{x:pos.x+41,y:pos.y+24})
   await pointer('Cancel')
   assert.ok(Math.abs((await center('#lens')).x-pos.x-41)<1)
 }
 assert.deepEqual(errors,[])
 console.log(wk?'WebKit mouse drag, taps, PageUp':'Chrome simulated touch','drag, reverse, cameras, seats, hold, log OK',bottom,back)
}finally{await browser.close();server.close()}
