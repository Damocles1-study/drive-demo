import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'

const wk=process.argv.includes('--webkit')
const {server,url}=await serve()
const browser=await (wk?webkit.launch():chromium.launch({channel:'chrome'}))
try{
 for(const width of [1280,390]){
  const mobile=width===390
  const ctx=await browser.newContext({viewport:{width,height:844},hasTouch:mobile,isMobile:mobile})
  const p=await ctx.newPage(),errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(20000)
  const base=process.env.GLASS_DIR?pathToFileURL(resolve(process.env.GLASS_DIR)).href+'/':url+'optics/'
  if(!wk&&!process.env.GLASS_DIR){
    await p.goto(url,{timeout:60000});await checkCache(p);await ctx.setOffline(true)
  }
  await p.goto(base+'index.html')
  const pixels=()=>p.evaluate(async()=>{
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
    const c=document.querySelector('#lens canvas'),g=c.getContext('2d')
    const a=g.getImageData(0,0,c.width,c.height).data
    let h=0
    for(let i=0;i<a.length;i+=4)h=(Math.imul(31,h)+a[i]+2*a[i+1]+3*a[i+2])|0
    return h
  })
  assert.ok(await p.evaluate(()=>document.body.scrollWidth<=innerWidth))
  const initial=await pixels()
  assert.ok(initial)
  const pos=await p.locator('#lens').boundingBox()
  const x=pos.x+pos.width/2,y=pos.y+pos.height/2
  await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x-40,y+27)
  assert.notEqual(await pixels(),initial)
  await p.keyboard.press('Escape');await p.mouse.up()
  assert.equal(await pixels(),initial)
  const tab=p.locator('.modes button')
  await tab.first().press('End')
  assert.equal(await tab.last().getAttribute('aria-pressed'),'true')
  let prev=await pixels()
  for(const [id,value] of Object.entries({light:145,bevel:15,radius:14,depth:15,ior:1,frost:5})){
    await p.locator('#'+id).fill(String(value))
    const next=await pixels()
    assert.notEqual(next,prev,id)
    prev=next
  }
  await p.click('#reset')
  const a=await tab.last().boundingBox(),b=await tab.first().boundingBox()
  await p.mouse.move(a.x+a.width/2,a.y+21);await p.mouse.down()
  await p.mouse.move(b.x+b.width/2,b.y+21,{steps:6});await p.mouse.up()
  assert.equal(await tab.first().getAttribute('aria-pressed'),'true')
  assert.equal(await pixels(),initial)
  // A neutral interface should preserve every colour, even at the shoulder.
  const neutral=await p.evaluate(()=>{
    const c=document.createElement('canvas'),g=c.getContext('2d')
    const src=g.createImageData(80,80)
    for(let i=0;i<src.data.length;i+=4)src.data.set([(i/4)%80,Math.floor(i/320),137,255],i)
    LiquidGlass.render(c,src,{x:40,y:40,width:80,height:80,ior:1,frost:0,tint:0,highlight:0,zoom:1})
    const data=g.getImageData(0,0,80,80).data
    let diff=0,n=0
    for(let i=0;i<data.length;i+=4)if(data[i+3]===255){
      n++;for(let j=0;j<3;j++)diff+=Math.abs(data[i+j]-src.data[i+j])
    }
    return {diff,n}
  })
  assert.ok(neutral.n>4500&&neutral.diff===0)
  await p.goto(base+'minimal.html')
  await p.waitForSelector('#glass .lg-surface')
  await p.fill('input','45')
  assert.equal(await p.evaluate(()=>document.getElementById('glass').style.left),'45%')
  await p.evaluate(()=>lens.destroy())
  assert.equal(await p.locator('.lg-surface').count(),0)
  assert.deepEqual(errors,[])
  console.log(wk?'WebKit':'Chrome',width,base,'6 controls, cancel, segments, neutral rays, minimal, destroy OK')
  await ctx.close()
 }
}finally{await browser.close();server.close()}
