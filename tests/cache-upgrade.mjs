import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {serve,checkCache} from './site.mjs'
import {read,route} from './fixture.mjs'
import assert from 'node:assert/strict'

// Optional local test. Keep the old page open through a service worker update.
const revision=process.argv[2]??'f6c0e4ec26da8c04e68048414a587074ff9a3a52'
const previous=file=>execFileSync('git',['show',revision+':'+file],{maxBuffer:10e6})
const oldWorker=previous('offline-worker.js').toString()
const oldFiles=JSON.parse(oldWorker.match(/const files=(\[.*?\]);/)[1])
const assets=new Map([...oldFiles,'offline-worker.js'].map(f=>[f,previous(f)]))
let upgrading=false,broken=false
const {server,url}=await serve(path=>{
 if(!upgrading)return assets.get(path)
 if(broken&&path==='session-link.js')return read(path)+'\n// stale bytes'
 return read(path)
})
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
 const ctx=await browser.newContext()
 const page=await ctx.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
 await page.goto(url)
 await checkCache(page,oldWorker.match(/const version='(.+?)'/)[1],oldFiles)
 assert.equal(await page.evaluate(()=>typeof DrivePlayback !== 'undefined'),oldFiles.includes('playback.js'))
 upgrading=true
 const old=await page.evaluateHandle(()=>navigator.serviceWorker.controller)
 if(process.argv.includes('--faults')){
   broken=true
   const result=await page.evaluate(async()=>{
     const registration=await navigator.serviceWorker.ready
     const state=new Promise(resolve=>{
       registration.addEventListener('updatefound',()=>{
         const next=registration.installing
         next.onstatechange=()=>{
           if(['redundant','activated'].includes(next.state))resolve(next.state)
         }
       },{once:true})
       setTimeout(()=>resolve('timeout'),15000)
     })
     await registration.update()
     return state
   })
   assert.equal(result,'redundant')
   await checkCache(page,oldWorker.match(/const version='(.+?)'/)[1],oldFiles)
   assert.ok(await page.evaluate(previous=>navigator.serviceWorker.controller===previous,old))
   console.log('Mixed release rejected, previous cache and controller retained')
   broken=false
 }
 await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
 await page.waitForFunction(previous=>navigator.serviceWorker.controller!==previous,old)
 await checkCache(page)
 await ctx.setOffline(true)
 async function probe(){
   await page.evaluate(()=>{$('probeRun').click()})
   await page.waitForFunction(()=>!$('probeRun').disabled)
   assert.equal(await page.locator('#probeOut .readout').count(),2)
   // An unrefreshed page can still request the old automatic replay protocol.
   await page.evaluate(async()=>{
     const worker=new Worker('test-worker.js')
     try{
       await new Promise((resolve,reject)=>{
         let next=0
         const timer=setTimeout(()=>reject(Error('legacy replay timeout')),15000)
         worker.onerror=e=>reject(Error(e.message))
         worker.onmessage=({data})=>{
           if(data.error||data.runId!=='upgrade'||data.stage!==N.stage||data.tick!==next)
             return reject(Error('invalid legacy batch'))
           next+=data.frames.length
           if(data.finished){
             clearTimeout(timer)
             if(next!==frames.length)return reject(Error('incomplete legacy replay'))
             resolve()
           }
         }
         worker.postMessage({route:N.route,stage:N.stage,config:cfg(),replay:'upgrade'})
       })
     }finally{worker.terminate()}
   })
 }
 await probe()
 console.log('old page/new worker offline probe passed')
 assert.ok((await page.reload()).fromServiceWorker())
 await page.evaluate(()=>tripReady)
 assert.ok(await page.evaluate(()=>$('runTag').dataset.engine==='worker'&&typeof DrivePlayback?.PlaybackClock==='function'&&run.done&&!$('projectLog').open))
 await probe()
 assert.deepEqual(errors,[])
 console.log('new page/new worker offline probe passed')
}finally{await browser.close();server.close()}
