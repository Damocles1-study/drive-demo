import assert from 'node:assert/strict'
import {chromium,webkit} from 'playwright'
import {serve,checkCache} from './site.mjs'
import {mkdirSync} from 'node:fs'

const wk=process.argv.includes('--webkit'),screens=process.argv.includes('--screens')
const {server,url}=await serve()
const browser=await (wk?webkit.launch():chromium.launch({channel:process.env.CHANNEL||'chrome'}))
try{
 for(const width of [1440,390]){
  const mobile=width===390
  const ctx=await browser.newContext({viewport:{width,height:mobile?844:960},hasTouch:mobile,isMobile:mobile})
  const p=await ctx.newPage(),errors=[]
  p.setDefaultTimeout(12000)
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(url)
  if(!wk){
    await checkCache(p)
    await ctx.setOffline(true)
    assert.ok((await p.reload()).fromServiceWorker())
  }
  await p.evaluate(()=>tripReady)
  await p.evaluate(async()=>{
    pause();jump(30);scrollTo(0,0)
    await Promise.all([...document.querySelectorAll('.verses img')].map(img=>img.decode()))
  })
  assert.ok(await p.evaluate(()=>!$('projectLog').open&&document.body.scrollWidth===innerWidth))
  const chapters=p.locator('#chaptersRail button'),action=p.locator('.verses article:not([inert]) button')
  const point=async i=>{
    const b=await chapters.nth(i).boundingBox()
    return {x:b.x+b.width/2,y:b.y+b.height/2}
  }
  const selected=async i=>{
    await p.waitForFunction(i=>{
      const b=document.querySelectorAll('#chaptersRail button')[i],l=document.querySelector('.chapterLens')
      return b.getAttribute('aria-pressed')==='true'&&!document.querySelectorAll('.verses article')[i].inert&&
        !l.classList.contains('raised')&&Math.abs(l.getBoundingClientRect().left-b.getBoundingClientRect().left)<1
    },i)
  }
  const c=mobile&&!wk?await ctx.newCDPSession(p):null
  const pointer=async(type,pt)=>{
    if(c)return c.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:pt?[pt]:[]})
    if(type==='Start'){await p.mouse.move(pt.x,pt.y);return p.mouse.down()}
    if(type==='Move')return p.mouse.move(pt.x,pt.y,{steps:5})
    await p.mouse.up()
  }
  const shot=async name=>{
    if(!screens)return
    mkdirSync('.bench/v39',{recursive:true})
    await p.screenshot({path:'.bench/v39/'+(wk?'wk':'')+width+name+'.jpg',quality:95})
  }
  await selected(0)
  await shot('cover')
  const start=await point(0),end=await point(1)
  await pointer('Start',start)
  await pointer('Move',{x:(start.x+end.x)/2,y:end.y})
  await p.waitForSelector('.chapterLens.refracting')
  await p.waitForTimeout(220)
  const color=await p.locator('.chapterLens canvas').evaluate(el=>{
    const {width:w,height:h}=el
    const pixels=el.getContext('2d').getImageData(0,0,w,h).data
    let fringe=0
    for(let j=0;j<pixels.length;j+=4){
      if(Math.abs(pixels[j+1]-pixels[j+2])>75&&pixels[j+3]>90)fringe++
    }
    return fringe
  })
  assert.ok(color>20,'visible wavelength separation')
  await shot('rim')
  if(c)await pointer('Cancel')
  else{await p.keyboard.press('Escape');await pointer('End')}
  await selected(0)
  await pointer('Start',start);await pointer('Move',end);await pointer('End')
  await selected(1)
  const swipe={x:width*.8,y:start.y-140}
  await pointer('Start',swipe)
  await pointer('Move',{x:swipe.x-Math.min(480,width*.65),y:swipe.y})
  await pointer('End')
  await selected(2)
  for(const i of [2,3,1,0]){
    if(i!==2)await chapters.nth(i).click()
    await selected(i)
    await p.waitForTimeout(520)
    await shot('intro'+i)
    await action.click()
    await p.waitForTimeout(950)
    const q=['#world','#loopLab summary','#algorithm .paneltitle','#engineJunction summary'][i]
    const bounds=await p.locator(q).boundingBox()
    await shot('article'+i)
    assert.ok(bounds&&bounds.y>=-2&&bounds.y<innerLimit(mobile),q+' position '+bounds?.y)
    if(i===3)assert.equal(await p.inputValue('#turnPolicy'),'gaps')
    assert.equal(await p.evaluate(()=>playback.tick),30)
    await p.click('#backArt')
    await p.waitForFunction(()=>scrollY<=1)
  }
  await p.emulateMedia({reducedMotion:'reduce'})
  await chapters.first().press('End');await selected(3)
  await chapters.last().press('Home');await selected(0)
  assert.deepEqual(errors,[])
  console.log(wk?'WebKit':'Chrome',width,'color samples',color,'navigation, swipe, cancel, all chapters, keyboard, reduced motion OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
function innerLimit(mobile){return mobile?600:770}
