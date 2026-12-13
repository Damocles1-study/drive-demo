// A short-lived, single-use test on a trusted LAN. Never serve the working tree.
import assert from 'node:assert/strict'
import {randomBytes} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {mkdirSync,writeFileSync,rmSync} from 'node:fs'
import {createServer} from 'node:http'
import {networkInterfaces} from 'node:os'
import {chromium} from 'playwright'
import {files,version} from './site.mjs'
import {route,config,read} from './fixture.mjs'
import {deviceProbe} from './device-probe.mjs'

function summary(r){
  const finite=x=>Number.isFinite(x)
  assert.deepEqual(r.trials.map(t=>t.steps),[65,80,55,80,70,70])
  assert.equal(new Set(r.trials.map(t=>t.name)).size,6)
  for(const t of r.trials){
    assert.ok(finite(t.sumSquares)&&t.sumSquares>=0)
    assert.ok([t.minForce,t.maxForce,t.rate,t.angle].every(finite))
    assert.ok(t.minForce>=-4.600001&&t.maxForce<=1.674001&&t.rate<=.450001&&t.angle<=.520001)
    assert.equal(t.violations,0)
  }
  assert.equal(r.mirrors.length,30)
  for(const [i,[x,w]] of r.mirrors.entries()){
    assert.ok(finite(x)&&finite(w)&&w>0)
    if(i%3)assert.ok(x>r.mirrors[i-1][0])
  }
  assert.equal(r.audio.length,10)
  assert.equal(r.closed,r.audio.length)
  for(const [i,a] of r.audio.entries()){
    assert.ok([a.hz,a.db,a.pausedDb,a.tick].every(finite))
    assert.ok([500,750].includes(a.expected)&&Math.abs(a.hz-a.expected)<15&&a.db> -65&&a.pausedDb<a.db-35)
    if(i)assert.ok(a.tick>r.audio[i-1].tick&&a.expected!==r.audio[i-1].expected)
  }
  assert.equal(r.webglReuses,5)
  assert.ok(r.gaps.every(x=>finite(x)&&x>0),'nonpositive presentation interval')
  assert.ok(r.gaps.reduce((a,b)=>a+b,0)>=2999,'incomplete three-second sample')
  const sorted=[...r.gaps].sort((a,b)=>a-b)
  const p95FrameMs=sorted[Math.ceil(.95*sorted.length)-1]
  assert.equal(r.p95FrameMs,p95FrameMs)
  const total=key=>r.trials.reduce((n,t)=>n+t[key],0)
  return {maneuvers:r.trials.length,trackingRmsM:Math.sqrt(total('sumSquares')/total('steps')),
    limitViolations:total('violations'),p95FrameMs,mirrorChecks:r.mirrors.length,audioChecks:r.audio.length,
    webglReuses:r.webglReuses,closed:r.closed}
}

// This code runs only on the test origin, not on GitHub Pages.
async function mobile(input,probe){
  const banner=document.createElement('div'),message=document.createElement('p'),button=document.createElement('button')
  Object.assign(banner.style,{position:'fixed',bottom:'0',left:'0',right:'0',zIndex:'99999',background:'#fffaf0',
    padding:'14px',boxShadow:'0 -4px 14px #0002',font:'15px/1.5 system-ui',color:'#183e32'})
  banner.append(message,button)
  document.body.append(banner)
  function tap(text,action){
    button.hidden=false
    button.textContent=text
    return new Promise((resolve,reject)=>{
      button.onclick=()=>{
        button.hidden=true
        button.onclick=null
        Promise.resolve(action?.()).then(resolve,reject)
      }
    })
  }
  window.openProbeAudio=async n=>{
    message.textContent='音频检查 '+n+' / 10 · 每次播放约 0.2 秒模拟警笛。请保持页面在前台。'
    await tap('试听第 '+n+' 次',()=>$('sound').onclick())
  }
  try{
    message.textContent='仅在另一台真实设备上开始。将检查驾驶画面、三面后视镜和十次警笛。结果仅发回同一局域网的测试电脑。'
    await tap('确认使用第二台真机，开始测试')
    message.textContent='正在运行六项操纵与镜面、帧率检查，请保持页面在前台。'
    const report=await probe({...input,manual:true})
    const response=await fetch('result',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({report,challenge:input.challenge})})
    if(!response.ok)throw Error('未能提交，检查是否使用了同一台电脑或已过期的链接')
    message.textContent='本轮测量已送达。请在测试电脑查看结果。'
    banner.id='received'
  }catch(e){
    message.textContent='测量未完成 · '+e.message
    banner.id='failed'
  }
}

const self=process.argv.includes('--self-test')
const interfaces=Object.entries(networkInterfaces()).flatMap(([name,addresses])=>addresses.map(a=>({...a,name})))
const local=new Set(interfaces.map(a=>a.address))
const candidates=interfaces.filter(a=>a.family==='IPv4'&&!a.internal&&/^(en|eth|wl)/.test(a.name)&&
  /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address))
const host=self?'127.0.0.1':candidates.find(a=>!process.env.PAIR_HOST||a.address===process.env.PAIR_HOST)?.address
if(!host)throw Error('需要连接可信的局域网。可用 PAIR_HOST 选择本机 Wi-Fi 或以太网地址。')
const token=()=>randomBytes(16).toString('hex')
const prefix='/'+token()+'/',challenge=token()
const input={route,config,challenge}
const setup='sessionStorage.setItem("drive.route",JSON.stringify('+JSON.stringify(route)+'));'+
  'sessionStorage.setItem("drive.config",JSON.stringify('+JSON.stringify({...config,trip:'rescue'})+'));'
const assets=new Map(files.map(file=>[file,read(file)]))
assets.set('index.html',assets.get('index.html').replace('<head>','<head><script src="init.js"></script>')
  .replace('</head>','<script defer src="probe.js"></script></head>'))
assets.set('init.js',setup)
assets.set('probe.js','('+mobile.toString()+')('+JSON.stringify(input)+','+deviceProbe.toString()+')')
const remote=Promise.withResolvers()
let origin,received=false,peer
const server=createServer(async(req,res)=>{
  const finish=(code,body='')=>{res.writeHead(code);res.end(body)}
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Referrer-Policy','no-referrer')
  const address=req.socket.remoteAddress
  if(!req.url.startsWith(prefix)||'http://'+req.headers.host!==origin||(!self&&local.has(address)))return finish(404)
  const file=req.url.slice(prefix.length).split('?')[0]||'index.html'
  if(req.method==='GET'&&assets.has(file)){
    if(file==='index.html')peer??=address
    if(peer!==address)return finish(403)
    const type=file.endsWith('.png')?'image/png':file.endsWith('.webmanifest')?'application/manifest+json':file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':'text/html'
    res.setHeader('Content-Type',type+'; charset=utf-8')
    return finish(200,assets.get(file))
  }
  if(req.method!=='POST'||file!=='result'||req.headers.origin!==origin||address!==peer||
    req.headers['content-type']!=='application/json'||received)return finish(403)
  try{
    let body=''
    for await(const chunk of req){
      body+=chunk
      if(body.length>64000)return finish(413)
    }
    const value=JSON.parse(body)
    assert.equal(value.challenge,challenge)
    summary(value.report)
    if(received)return finish(409)
    received=true
    finish(200)
    remote.resolve(value.report)
  }catch(error){
    console.error('设备数据校验失败',error.message)
    finish(400)
  }
})
const first=JSON.parse(execFileSync(process.execPath,['tests/cockpit.mjs'],{encoding:'utf8'}))
console.log('本机测量',summary(first))
await new Promise((ok,fail)=>server.once('error',fail).listen(0,host,ok))
origin='http://'+host+':'+server.address().port
const url=origin+prefix
let browser
const timer=setTimeout(()=>remote.reject(Error('未在 10 分钟内收到第二台设备的实测结果')),600000)
try{
  if(self){
    browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true})
    page.on('pageerror',e=>console.error(e))
    await page.goto(url)
    for(const name of [/确认使用/, ...Array.from({length:10},(_,i)=>'试听第 '+(i+1)+' 次')]){
      await page.getByRole('button',{name}).click({timeout:15000}).catch(async e=>{
        throw Error(await page.locator('#failed').textContent({timeout:500}).catch(()=>e.message))
      })
    }
    await page.locator('#received,#failed').waitFor({timeout:15000})
    if(await page.locator('#failed').count())throw Error(await page.locator('#failed').textContent())
  }else{
    if(process.platform==='darwin'){
      try{
        mkdirSync('.bench',{recursive:true})
        execFileSync('clang',['-fobjc-arc','-framework','Foundation','-framework','CoreImage',
          '-framework','CoreGraphics','tests/pair-qr.m','-o','.bench/qr'])
        execFileSync('.bench/qr',[url,'.bench/pair.png'])
        if(process.argv.includes('--show'))execFileSync('open',['.bench/pair.png'])
      }catch{console.error('二维码不可用，请直接打开链接。')}
    }
    console.log('请在同一可信局域网的第二台真实设备打开以下一次性链接，10 分钟有效。\n'+url)
  }
  const second=await remote.promise
  const measurements=[first,second].map(summary)
  const data={version,devices:self?1:2,selfTest:self,measurements,reports:[first,second]}
  mkdirSync('.bench',{recursive:true})
  writeFileSync('.bench/'+(self?'pair-check':'devices')+'.json',JSON.stringify(data,null,2)+'\n')
  console.log(self?'同机自测，仅计 1 台设备':'收到独立设备测量，需核对实物与持续循环',measurements)
}finally{
  clearTimeout(timer)
  if(!self)rmSync('.bench/pair.png',{force:true})
  server.close()
  server.closeAllConnections()
  await browser?.close()
}
