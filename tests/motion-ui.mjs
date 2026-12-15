import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import {serve,checkCache} from './site.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try {
 for(const width of [1366,390]){
  const touch=width===390
  const ctx=await browser.newContext({viewport:{width,height:850},hasTouch:touch,isMobile:touch})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  const client=await ctx.newCDPSession(p)
  await p.goto(url+'?demo=1')
  await checkCache(p)
  await ctx.setOffline(true)
  await p.evaluate(()=>tripReady)
  await p.click('#tourExit')
  await p.evaluate(()=>{jump(30);scrollTo(0,0)})
  await p.evaluate(()=>Promise.all(document.getAnimations().map(a=>a.finished.catch(()=>{}))))
  const button=i=>p.locator('.viewModes button').nth(i)
  const center=async i=>{
    const r=await button(i).boundingBox()
    return {x:r.x+r.width/2,y:r.y+r.height/2}
  }
  const settled=async i=>{
    await p.waitForFunction(i=>{
      const lens=document.querySelector('.lens')
      const target=document.querySelectorAll('.viewModes button')[i]
      const b=target.getBoundingClientRect(),l=lens.getBoundingClientRect()
      return target.dataset.view===view&&target.getAttribute('aria-pressed')==='true'&&liveSplit===null&&
        !lens.classList.contains('raised')&&Math.abs(b.left-l.left)<1.1&&Math.abs(b.width-l.width)<1.1
    },i,{timeout:3000})
  }
  const pointer=async(type,pt)=>{
    if(touch){
      await client.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:pt?[pt]:[]})
    }else if(type==='Start'){
      await p.mouse.move(pt.x,pt.y)
      await p.mouse.down()
    }else if(type==='Move')await p.mouse.move(pt.x,pt.y,{steps:5})
    else await p.mouse.up()
  }
  const first=touch?0:2
  await settled(first)
  const start=await center(first),end=await center(1)
  const middle={x:(start.x+end.x)/2,y:start.y}
  await pointer('Start',start)
  await p.waitForSelector('.lens.raised')
  await pointer('Move',middle)
  await p.waitForFunction(()=>liveSplit>.2&&liveSplit<.65)
  const mid=await p.evaluate(()=>({
    split:liveSplit,tick:playback.tick,view,filter:getComputedStyle(document.querySelector('.optical')).filter,
    inset:$('cab').style.clipPath,height:document.querySelector('.lens').offsetHeight
  }))
  assert.equal(mid.tick,30)
  assert.equal(mid.view,touch?'driver':'dual')
  assert.ok(Math.abs(mid.split-(touch?.5:.29))<.035&&mid.inset&&mid.height>39)
  assert.match(mid.filter,/rimOptics/)
  if(!touch)await p.keyboard.press('Escape')
  await pointer(touch?'Cancel':'End')
  await settled(first)
  await pointer('Start',start)
  await pointer('Move',middle)
  await pointer('Move',end)
  await pointer('End')
  await settled(1)
  assert.ok(await p.evaluate(()=>$('cab').hidden&&playback.tick===30&&!playback.playing))
  await button(0).click()
  await p.waitForFunction(()=>liveSplit>0&&liveSplit<1)
  await button(2).click()
  await settled(2)
  await button(2).press('ArrowLeft')
  await settled(1)
  await button(1).press('Home')
  await settled(0)
  assert.ok(await p.evaluate(()=>playback.tick===30&&!playback.playing))
  if(!touch){
    await p.locator('#scrub').hover()
    await p.waitForSelector('#timePreview.visible')
    assert.match(await p.innerText('#timePreview'),/km\/h/)
    assert.equal(await p.evaluate(()=>playback.tick),30)
  }
  for(const [open,close,id] of [['helpOpen','guideClose','guide'],['planTrip','closePlanner','planner']]){
    await p.click('#'+open)
    await p.click('#'+close)
    await p.locator('#'+id).waitFor({state:'hidden',timeout:2000})
  }
  await p.click('#play')
  await button(1).click()
  await settled(1)
  assert.ok(await p.evaluate(()=>playback.tick>30&&playback.playing))
  await p.click('#play')
  await p.emulateMedia({reducedMotion:'reduce'})
  await button(0).click()
  assert.ok(await p.evaluate(()=>view==='driver'&&liveSplit===null&&!document.querySelector('.lens.raised')))
  await p.click('[data-panel=algorithm]')
  await settled(0)
  assert.deepEqual(errors,[])
  console.log(width,touch?'touch':'mouse',mid,'cancel, release, reversal, keyboard, play and reduced motion OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
