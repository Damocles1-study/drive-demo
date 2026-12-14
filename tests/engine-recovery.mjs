import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createInterface} from 'node:readline'
import {createHash} from 'node:crypto'
import {writeFileSync,readFileSync} from 'node:fs'
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {python} from '../engines/launch.mjs'
import {route} from './fixture.mjs'
import {checkCache} from './site.mjs'

const child=spawn(python,['-Bu','tests/engine-crash.py'],{stdio:['ignore','pipe','inherit']})
const exit=once(child,'exit')
let browser
try{
  const lines=createInterface({input:child.stdout})
  const [url]=await Promise.race([once(lines,'line'),exit.then(()=>{throw Error('Test bridge stopped')})])
  let killed
  lines.on('line',line=>{if(line.startsWith('SUMO exit'))killed=line})
  browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
  const page=await browser.newPage(),errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  await page.addInitScript(r=>sessionStorage.setItem('drive.route',JSON.stringify(r)),route)
  await page.goto(url)
  await checkCache(page)
  const report=await page.evaluate(async()=>{
    await tripReady
    pause()
    const {Session,request}=DriveEngine
    const verify=(ok,msg)=>{if(!ok)throw Error(msg)}
    const normalized=f=>JSON.stringify({...f,runId:null})
    const runs=[]
    for(const [name,tick] of [['sumo',625],['sumo',903],['python',317]]){
      let fault,external
      const s=new Session(name,async data=>{
        const result=await request(data)
        if(data.action==='step'&&fault==='lost'){
          external=(await request({action:'snapshot',runId:data.runId})).tick
          throw Error('discarded response')
        }
        if(data.action==='step'&&data.tick===1&&fault==='drift')result[8].cars[0].v+=.01
        return result
      })
      await s.reset()
      for(let i=0;i<tick;i+=25)await s.step(Math.min(25,tick-i))
      const before=s.snapshot()
      if(tick!==625)fault='lost'
      await s.step(5).then(()=>{throw Error('missing fault')},()=>{})
      verify(s.status==='paused'&&JSON.stringify(s.snapshot())===JSON.stringify(before),'partial batch accepted')
      if(fault)verify(external===tick+5,'lost response injection')
      if(name==='python'){
        fault='drift'
        await s.reconnect().then(()=>{throw Error('accepted drift')},e=>verify(e.message.endsWith('第 9 步'),'wrong drift'))
        verify(s.status==='paused'&&JSON.stringify(s.snapshot())===JSON.stringify(before),'checkpoint changed')
      }
      fault=null
      const pending=s.reconnect()
      let blocked=false
      try{s.resumeLocal()}catch{blocked=true}
      verify(blocked,'concurrent local continuation')
      await pending
      verify(s.status==='active'&&s.runId!==before.runId&&normalized(s.snapshot())===normalized(before),'recovery mismatch')
      await request({action:'dispose',runId:before.runId}).then(()=>{throw Error('stale dispose')},()=>{})
      const path=[...await s.step(25),...await s.step(25)]
      const events=s.report().events.map(({action,tick,from,to,error,checked})=>({action,tick,from,to,error,checked}))
      verify(events.at(-1).checked===tick+1,'incomplete replay')
      await s.dispose()
      const control=new Session(name)
      await control.reset()
      const original=[]
      for(let i=0;i<tick+50;i+=25)original.push(...await control.step(Math.min(25,tick+50-i)))
      await control.dispose()
      verify(path.every((f,i)=>normalized(f)===normalized(original[tick+i])),'post-recovery drift')
      runs.push({backend:name,version:before.version,confirmed:tick,external,events,matchedAfter:50,end:path.at(-1).tick})
    }
    return runs
  })
  assert.match(killed,/^SUMO exit -?\d+ at 629$/)
  assert.deepEqual(errors,[])
  const sources=['src/engine.ts','engines/bridge.py','engines/server.py','tests/engine-crash.py','tests/engine-recovery.mjs']
  const inputs=Object.fromEntries(sources.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))
  const result={scenario:'bench-1',seed:20261213,browser:browser.version(),inputs,killed,runs:report}
  console.log(JSON.stringify(result,null,2))
  if(process.argv.includes('--save-run'))writeFileSync('docs/engine-recovery-34.json',JSON.stringify(result,null,2)+'\n',{flag:'wx'})
}finally{
  child.kill()
  await browser?.close()
  await exit
}
