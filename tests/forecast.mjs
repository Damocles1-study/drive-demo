import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import vm from 'node:vm'
import {sha,load,manifest} from './ngsim.mjs'

const mean=a=>a.reduce((s,x)=>s+x,0)/a.length
const rms=a=>Math.sqrt(mean(a.map(x=>x*x)))
const hash=o=>sha(JSON.stringify(o))
const by=(clips,role)=>clips.filter(c=>c.role===role)
const lockPath='docs/ngsim-lock.json'
const predictor=readFileSync('perception.js','utf8')

// Site-specific affine registration of paired local and state-plane coordinates.
// Fit each output axis after centering to avoid subtracting large normal equations.
function registration(train){
  const pairs=train.map(c=>c.points[0])
  const avg=k=>mean(pairs.map(p=>p[k]))
  const cov=(a,b)=>mean(pairs.map(p=>(p[a]-avg(a))*(p[b]-avg(b))))
  const uu=cov('u','u'),uv=cov('u','v'),vv=cov('v','v'),det=uu*vv-uv*uv
  assert.ok(det>0)
  function fit(k){
    const a=(cov('u',k)*vv-cov('v',k)*uv)/det
    const b=(cov('v',k)*uu-cov('u',k)*uv)/det
    return {a,b,c:avg(k)-a*avg('u')-b*avg('v')}
  }
  const x=fit('x'),y=fit('y')
  const error=p=>{
    const diff=(m,k)=>m.a*p.u+m.b*p.v+m.c-p[k]
    return Math.hypot(diff(x,'x'),diff(y,'y'))
  }
  return {pairs:pairs.length,x,y,fitRmsM:rms(pairs.map(error)),laterRmsM:rms(train.map(c=>error(c.points[20])))}
}

// Only pass relative observations through t=4.0 s to either predictor.
export function history(clip){
  const p=clip.points[0]
  return clip.points.slice(0,21).map(q=>({x:q.x-p.x,z:p.y-q.y}))
}
function future(clip){
  const p=clip.points[0]
  return clip.points.slice(21).map(q=>({x:q.x-p.x,z:p.y-q.y}))
}
function displacement(obs,n){
  const h=obs.slice(-n),mid=(n-1)/2
  const slope=k=>h.reduce((s,p,i)=>s+(i-mid)*p[k],0)/h.reduce((s,p,i)=>s+(i-mid)**2,0)
  return {x:10*slope('x'),z:10*slope('z')}
}
function fitScale(train,n){
  let xy=0,xx=0
  for(const clip of train){
    const obs=history(clip),d=displacement(obs,n),last=obs.at(-1),q=future(clip).at(-1)
    xy+=d.x*(q.x-last.x)+d.z*(q.z-last.z)
    xx+=d.x**2+d.z**2
  }
  assert.ok(xx>0)
  return xy/xx
}
export function forecast(obs,{n,scale}){
  assert.equal(obs.length,21)
  const d=displacement(obs,n),p=obs.at(-1)
  return Array.from({length:10},(_,i)=>({x:p.x+d.x*scale*(i+1)/10,z:p.z+d.z*scale*(i+1)/10}))
}
function errors(path,truth){
  assert.equal(path.length,10)
  assert.equal(truth.length,10)
  const e=path.map((p,i)=>Math.hypot(p.x-truth[i].x,p.z-truth[i].z))
  assert.ok(e.every(Number.isFinite))
  return {adeM:mean(e),fdeM:e.at(-1)}
}
function aggregate(rows){
  assert.ok(rows.length>0)
  const ends=rows.map(r=>r.fdeM).sort((a,b)=>a-b)
  return {count:rows.length,adeM:mean(rows.map(r=>r.adeM)),fdeM:mean(ends),
    p95M:ends[Math.ceil(.95*ends.length)-1],maxM:ends.at(-1)}
}
export function freeze(clips){
  const train=by(clips,'train'),val=by(clips,'validation')
  const candidates=[3,6,11,21].map(n=>{
    const model={n,scale:fitScale(train,n)}
    const scores=val.map(c=>errors(forecast(history(c),model),future(c)))
    return {...model,...aggregate(scores)}
  })
  const {n,scale}=candidates.reduce((a,b)=>a.fdeM<=b.fdeM?a:b)
  return {version:1,source:hash(manifest),predictor:sha(predictor),
    split:clips.map(c=>({role:c.role,slot:c.slot,key:c.key,sha256:hash(c.points)})),
    calibration:registration(train),candidates,model:{n,scale}}
}

function shadow(obs,create){
  const decide=create()
  let current
  for(const [tick,p] of obs.entries()){
    const scan={capture:tick,available:tick,light:null,points:[{...p,pedestrian:.06,sigma:.1}]}
    current=decide({tick,scan,line:null,ego:{x:0,v:0}}).estimates.find(t=>t.index===0)
  }
  return current.hits>=2?current.modes[current.top].path:null
}

export function evaluate(){
  const {clips,metrics,summary}=load()
  const lock=JSON.parse(readFileSync(lockPath))
  const fitted=freeze(clips)
  assert.deepEqual(fitted,lock,'Frozen input, split or predictor changed')
  const create=vm.runInNewContext(predictor+';DrivePerception.controller')
  const rows=by(clips,'test').map(c=>{
    const obs=history(c)
    const path=forecast(obs,lock.model)
    const cv=forecast(obs,{n:7,scale:1})
    const stage4=shadow(obs,create)
    const truth=future(c)
    return {slot:c.slot,model:errors(path,truth),cv:errors(cv,truth),stage4:stage4?errors(stage4,truth):null}
  })
  const paired=rows.filter(r=>r.stage4)
  const model=aggregate(rows.map(r=>r.model))
  return {summary,metrics:{...metrics,calibrationPairs:fitted.calibration.pairs,evaluated:model.count,
    adeM:model.adeM,fdeM:model.fdeM},model,cv:aggregate(rows.map(r=>r.cv)),
    worse:rows.filter(r=>r.model.fdeM>r.cv.fdeM).length,
    shadow:paired.length?aggregate(paired.map(r=>r.stage4)):null,
    pairedCV:paired.length?aggregate(paired.map(r=>r.cv)):null,rows}
}
if(import.meta.main){
  if(process.argv.includes('--freeze')){
    const lock=freeze(load().clips)
    writeFileSync(lockPath,JSON.stringify(lock,null,2)+'\n',{flag:'wx'})
    console.log(lock.calibration,lock.candidates,lock.model)
  }else console.log(JSON.stringify(evaluate()))
}
