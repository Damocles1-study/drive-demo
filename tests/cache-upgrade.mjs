import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {serve,checkCache} from './site.mjs'
import {read,route} from './fixture.mjs'
import assert from 'node:assert/strict'

// Optional local test. Keep the old page open through a service worker update.
const revision=process.argv[2]??'d7724b7166f19c60935e00c42e6285e185a92eff'
const previous=file=>execFileSync('git',['show',revision+':'+file],{maxBuffer:10e6})
const oldWorker=previous('offline-worker.js').toString()
const oldFiles=JSON.parse(oldWorker.match(/const files=(\[.*?\]);/)[1])
const assets=new Map([...oldFiles,'offline-worker.js'].map(f=>[f,previous(f)]))
let upgrading=false
const {server,url}=await serve(path=>upgrading?read(path):assets.get(path))
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
 const ctx=await browser.newContext()
 const page=await ctx.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(route=>sessionStorage.setItem('drive.route',JSON.stringify(route)),route)
 await page.goto(url)
 await checkCache(page,oldWorker.match(/const version='(.+?)'/)[1],oldFiles)
 assert.equal(await page.evaluate(()=>typeof DrivePlayback),'undefined')
 upgrading=true
 const old=await page.evaluateHandle(()=>navigator.serviceWorker.controller)
 await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update()})
 await page.waitForFunction(previous=>navigator.serviceWorker.controller!==previous,old)
 await checkCache(page)
 await ctx.setOffline(true)
 async function probe(){
   await page.evaluate(()=>{$('probeRun').click()})
   await page.waitForFunction(()=>!$('probeRun').disabled)
   assert.equal(await page.locator('#probeOut .readout').count(),2)
 }
 await probe()
 console.log('old page/new worker offline probe passed')
 assert.ok((await page.reload()).fromServiceWorker())
 assert.ok(await page.evaluate(()=>typeof DrivePlayback?.PlaybackClock==='function'&&run.done&&!$('projectLog').open))
 await probe()
 assert.deepEqual(errors,[])
 console.log('new page/new worker offline probe passed')
}finally{await browser.close();server.close()}
