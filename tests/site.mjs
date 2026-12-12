import {createServer} from 'node:http'
import {read} from './fixture.mjs'

export const files=JSON.parse(read('offline-worker.js').match(/const files=(\[.*?\]);/)[1])
export const version=read('offline-worker.js').match(/const version='(.+?)'/)[1]
const allow=new Set([...files,'offline-worker.js','journey.html','junction.html','braking.html'])
export async function serve(){
  const server=createServer((req,res)=>{
    const path=req.url.split('?')[0].replace(/^\/drive-demo\//,'')||'index.html'
    if(!allow.has(path))return res.writeHead(404).end()
    res.setHeader('Content-Type',({'js':'text/javascript','css':'text/css','html':'text/html'})[path.split('.').pop()]+';charset=utf-8')
    res.end(read(path))
  })
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url=process.env.SITE_URL||'http://127.0.0.1:'+server.address().port+'/drive-demo/'
  return {server,url}
}
