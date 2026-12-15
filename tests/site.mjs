import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {read} from './fixture.mjs'

export const files=JSON.parse(read('offline-worker.js').match(/const files=(\[.*?\]);/)[1])
export const version=read('offline-worker.js').match(/const version='(.+?)'/)[1]
const allow=new Set([...files,'offline-worker.js','journey.html','junction.html','braking.html'])
// Playwright 1.62 polls the return value synchronously. A Promise is truthy
// even when it will resolve to false. Await cache inspection separately.
export async function checkCache(page,expectedVersion=version,expectedFiles=files){
  await page.waitForFunction(()=>navigator.serviceWorker.controller?.state==='activated')
  const {keys,paths}=await page.evaluate(async v=>{
    const keys=(await caches.keys()).filter(k=>k.startsWith('drive-mainland-'))
    if(!keys.includes(v))return {keys,paths:[]}
    const cache=await caches.open(v)
    const scope=(await navigator.serviceWorker.ready).scope
    const paths=(await cache.keys()).map(request=>request.url.slice(scope.length)).sort()
    return {keys,paths}
  },expectedVersion)
  assert.deepEqual(keys,[expectedVersion])
  assert.deepEqual(paths,[...expectedFiles].sort())
}

export async function serve(readAsset=read){
  const server=createServer((req,res)=>{
    const path=req.url.split('?')[0].replace(/^\/drive-demo\//,'')||'index.html'
    if(!allow.has(path))return res.writeHead(404).end()
    res.setHeader('Content-Type',({'png':'image/png','webp':'image/webp','webmanifest':'application/manifest+json','js':'text/javascript','css':'text/css','html':'text/html'})[path.split('.').pop()]+';charset=utf-8')
    res.end(readAsset(path))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url=(readAsset===read&&process.env.SITE_URL)||'http://127.0.0.1:'+server.address().port+'/drive-demo/'
  return {server,url}
}
