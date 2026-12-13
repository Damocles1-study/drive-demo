import assert from 'node:assert/strict'
import vm from 'node:vm'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'

const sha=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const read=f=>readFileSync(f,'utf8')
const keys=(o,s)=>assert.deepEqual(Object.keys(o).sort(),s.split(' ').sort())
function checkPacket(p){
  keys(p,'tick ego line scan')
  keys(p.ego,'x v')
  if(!p.scan)return
  keys(p.scan,'capture available points light')
  for(const d of p.scan.points)keys(d,'x z sigma pedestrian')
}

// Each arm has its own JS realm. Only the guarded getters can supply truth.
// Compare the complete decision history against the uninstrumented closed loop.
function replay(code,frames,poison){
  const reads=[]
  let hidden
  function trap(obj){
    for(const name of ['truth','world','actors','id','future','speed','Trip','Network','PerceptionLab']){
      Object.defineProperty(obj,name,{get(){reads.push(name);return hidden}})
    }
    return obj
  }
  const decide=vm.runInNewContext(code+';DrivePerception.controller()',trap({}))
  for(const f of frames){
    const p=structuredClone(f.packet)
    hidden=poison?{actors:[{id:'different',x:-900,pz:45}],light:'red',line:-5}:f.world
    trap(p)
    trap(p.ego)
    if(p.scan){
      trap(p.scan)
      p.scan.points.forEach(trap)
    }
    const result=decide(p)
    assert.equal(sha(result),sha(f.action),'decision drift at '+p.tick)
  }
  return reads
}

function verifyErrors(lab,code){
  const make=()=>vm.runInNewContext(code+';DrivePerception.controller()')
  const decision=make()
  const p={tick:0,ego:{x:0,v:1},line:null,scan:{capture:1,available:1,points:[],light:null}}
  assert.throws(()=>decision(p),/scan time/)
  p.scan.capture=0
  assert.throws(()=>decision(p),/scan time/)
  p.scan.available=0
  decision(p)
  assert.throws(()=>decision({...p,tick:1}),/scan time/)
  assert.throws(()=>make()({...p,scan:{...p.scan,points:[{x:NaN,z:0,sigma:1,pedestrian:0}]}}),/detection/)
  const forced=lab.simulate(0,make(),()=>10)
  assert.ok(forced.audit.findings.length&&forced.guards.length)
  assert.ok(lab.simulate(32,make(),()=>10).red.length)
  const bad=code+';const start=DrivePerception.controller;DrivePerception.controller=()=>{const decide=start();return p=>{void p.truth;void world;return decide(p)}}'
  assert.deepEqual(replay(bad,forced.frames.slice(0,1),true),['truth','world'])
}

function collect(first){
  const source=read('perception.js'),world=read('perception-lab.js')
  const lab=vm.runInNewContext(world+';PerceptionLab',{structuredClone})
  verifyErrors(lab,source)
  const rows=[],sums={}
  let modes=Infinity,candidates=Infinity,truthReads=0,poisonPairs=0
  for(const spec of lab.cases){
    const {id,kind}=spec
    const decide=vm.runInNewContext(source+';DrivePerception.controller()')
    const {frames,audit,red,guards}=lab.simulate(id,decide)
    assert.equal(frames.length,120)
    assert.equal(audit.frames,121)
    assert.equal(audit.unknown.length+audit.jumps.length,0)
    const end=frames.at(-1).after.x
    assert.ok(end>80,'no progress '+id)
    let stopped=0,masked=0,missed=0,ghosts=0
    for(const f of frames){
      const {packet,action,before,after,sample}=f
      checkPacket(packet)
      if(packet.scan)assert.equal(packet.tick-packet.scan.capture,spec.delay)
      masked+=sample.masked
      missed+=sample.missed
      ghosts+=sample.ids.filter(x=>!x).length
      if(after.v===0)stopped++
      const dv=Math.max(-.92,Math.min(.3348,action.target-before.v))
      assert.ok(Math.abs(before.v+dv-after.v)<1e-9&&Math.abs(after.x-before.x-.1*(before.v+after.v))<1e-9)
      candidates=Math.min(candidates,new Set(action.choices.map(c=>c.target)).size)
      assert.equal(action.choices.find(c=>c.target===action.target).cost,Math.min(...action.choices.map(c=>c.cost)))
      for(const t of action.estimates){
        modes=Math.min(modes,t.modes.length)
        assert.equal(t.modes[t.top].p,Math.max(...t.modes.map(m=>m.p)))
        assert.ok(Math.abs(t.modes.reduce((a,b)=>a+b.p,0)-1)<1e-9)
        for(const m of t.modes)assert.equal(m.path.length,10)
      }
    }
    if(kind!==1)assert.ok(stopped>0)
    for(const poison of [false,true])truthReads+=replay(source,frames,poison).length
    poisonPairs++
    const score=lab.score(frames)
    if(kind!==2)assert.ok(score.windows>0&&score.windows<=score.eligible)
    for(const [k,v] of Object.entries(score))sums[k]=(sums[k]||0)+v
    rows.push({...spec,end,stopped,masked,missed,ghosts,score,contacts:audit.findings,red,guards,
      digest:sha(frames.map(f=>[f.packet,f.action.target,f.after]))})
  }
  const total=key=>rows.reduce((s,r)=>s+r[key].length,0)
  const count=key=>rows.reduce((s,r)=>s+r[key],0)
  for(const k of ['masked','missed','ghosts'])assert.ok(count(k)>0)
  const {windows,eligible,slow,turn,...errors}=sums
  assert.ok(slow>0&&slow<windows)
  const average=Object.fromEntries(Object.entries(errors).map(([k,v])=>[k,v/windows]))
  const metrics={scenarios:new Set(rows.map(r=>r.digest)).size,poisonPairs,truthReads,modes,candidates,
    fdeRatio:errors.topFDE/errors.cvFDE,contacts:total('contacts'),red:total('red'),guardHits:total('guards')}
  const summary={metrics,windows,eligible,coverage:windows/eligible,slow,turn,average,
    masked:count('masked'),missed:count('missed'),ghosts:count('ghosts')}
  console.log(summary)
  const failures=rows.filter(r=>r.contacts.length||r.red.length||r.guards.length)
  if(failures.length)console.log(failures.map(r=>[r.id,r.contacts[0]?.tick,r.red,r.guards]))
  if(first)assert.deepEqual(failures.map(r=>r.id),[22,24,25,26,27,28,29,30])
  if(first||process.argv.includes('--write')){
    const report={node:process.version,source:sha(source),world:sha(world),summary,rows}
    writeFileSync('docs/perception'+(first?'-first':'')+'.json',JSON.stringify(report,null,2)+'\n')
  }
  return metrics
}
export async function measure(){
  execFileSync('pnpm',['run','build'],{stdio:'inherit'})
  const result=collect(false)
  execFileSync(process.execPath,['tests/perception-city.mjs'],{stdio:'inherit'})
  execFileSync(process.execPath,['tests/perception-ui.mjs'],{stdio:'inherit'})
  return result
}
if(process.argv.includes('--first'))collect(true)
