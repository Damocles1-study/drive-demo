import {deviceProbe} from './device-probe.mjs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {route,config} from './fixture.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900}})
  const page=await ctx.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(({route,config})=>{
    sessionStorage.setItem('drive.route',JSON.stringify(route))
    sessionStorage.setItem('drive.config',JSON.stringify({...config,trip:'rescue'}))
  },{route,config})
  await page.goto(url)
  await checkCache(page)
  await ctx.setOffline(true)
  await page.reload()
  const report=await page.evaluate(deviceProbe,{route,config})
  assert.deepEqual(errors,[])
  console.log(JSON.stringify({browser:browser.version(),...report},null,2))
}finally{await browser.close();server.close()}
