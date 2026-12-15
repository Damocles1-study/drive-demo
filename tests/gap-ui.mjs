import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {readFileSync,mkdirSync} from 'node:fs'
import {serve,checkCache} from './site.mjs'

const data=JSON.parse(readFileSync('docs/engine-gaps-38.json'))
const wk=process.argv.includes('--webkit')
const {server,url}=await serve()
const browser=await (wk?webkit.launch():chromium.launch({channel:process.env.CHANNEL||'chrome'}))
try{
 for(const width of [1366,390]){
  const mobile=width<700
  const ctx=await browser.newContext({viewport:{width,height:850},hasTouch:mobile,isMobile:mobile})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  p.setDefaultTimeout(12000)
  const el=id=>p.locator('#'+id)
  await p.goto(url+'?demo=1')
  if(!wk){await checkCache(p);await ctx.setOffline(true)}
  await p.evaluate(()=>tripReady)
  await el('tourExit').click()
  await p.evaluate(()=>{jump(30);scrollTo(0,0)})
  await p.locator('[data-view=dual]').click()
  await p.waitForFunction(()=>liveSplit===null&&!document.getElementById('divider').hidden)
  const grip=el('partition')
  const ratio=async n=>assert.equal(await grip.getAttribute('aria-valuenow'),String(n))
  const box=await grip.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2
  const w=(await el('world').boundingBox()).width
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-w*.1,y,{steps:5})
  await ratio(48)
  await p.keyboard.press('Escape');await p.mouse.up();await ratio(58)
  await grip.press('ArrowRight');await ratio(59)
  await grip.press('Home');await ratio(58)
  if(mobile&&!wk){
    const c=await ctx.newCDPSession(p)
    const touch=(type,dx)=>c.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:x+dx,y}]})
    await touch('touchStart',0);await touch('touchMove',w*.18);await touch('touchEnd')
    await ratio(70);await grip.dblclick();await ratio(58)
  }
  assert.equal(await p.evaluate(()=>playback.tick),30)
  await p.locator('[data-panel=tests]').click()
  await p.locator('#engineJunction summary').click()
  await el('turnPolicy').selectOption('gaps')
  assert.equal(await el('bodyGap').innerText(),'1.077 m')
  assert.equal(await el('arrivalGap').innerText(),'2.6 s')
  assert.match(await el('gapReadout').innerText(),/9.82 m/)
  if(process.argv.includes('--screens')){
    mkdirSync('.bench/v38',{recursive:true})
    await p.evaluate(()=>document.getElementById('engineJunction').scrollIntoView())
    await p.waitForTimeout(600)
    await p.screenshot({path:'.bench/v38/gap'+width+(wk?'wk':'')+'.png'})
  }
  for(const [i,row] of data.cases.entries()){
    if(i%9===0)await el(row.brake?'gapBrake':'gapCruise').click()
    await el('gapIndex').evaluate((e,v)=>{e.value=v;e.dispatchEvent(new Event('input'))},i%9)
    assert.equal(await el('gapMetres').innerText(),row.gap+' m')
    assert.equal(await el('bodyGap').innerText(),row.clearanceM.toFixed(3)+' m')
    assert.ok((await el('gapReadout').innerText()).includes(row.errors[2].cvM.toFixed(2)+' m'))
    assert.ok(await el('gapMark').isVisible())
  }
  await el('gapNearest').click()
  assert.equal(await el('engineTurnTime').inputValue(),'60')
  await el('gapPlay').click()
  await p.waitForFunction(()=>document.getElementById('engineTurnTime').value==='47'||document.getElementById('engineTurnTime').value==='48')
  await el('gapPlay').click()
  assert.equal(await el('gapPlay').innerText(),'继续播放')
  const paused=await el('engineTurnTime').inputValue()
  await p.waitForTimeout(250)
  assert.equal(await el('engineTurnTime').inputValue(),paused)
  await el('gapPlay').click()
  await p.waitForFunction(()=>document.getElementById('gapPlay').textContent==='播放遮挡片段')
  assert.equal(await el('engineTurnTime').inputValue(),'55')
  await el('gapPlay').click()
  await el('turnPolicy').selectOption('yield')
  assert.ok(await el('gapMark').isHidden())
  assert.ok(await el('gapResult').isHidden())
  assert.equal(await p.evaluate(()=>playback.tick),30)
  await p.goto(url+'?lab=gaps')
  await p.evaluate(()=>tripReady)
  assert.equal(await el('turnPolicy').inputValue(),'gaps')
  assert.ok(await el('bodyGap').isVisible())
  assert.ok(await el('engineJunction').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&document.body.scrollWidth<=innerWidth+1))
  assert.deepEqual(errors,[])
  console.log(wk?'WebKit':'Chrome',width,'split, 18 cases, replay, deep link OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
