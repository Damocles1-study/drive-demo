import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {auditFootprint,integrate} from '../dist/replay.mjs'

const {createRelay}=core(),routes=fixedRoutes(),base=JSON.parse(read('docs/turns.json'))
const rows=[]
let hits=0,trips=0
for(const record of [...base.rows,...base.variants]){
  if(!record.sweep.yellow.length)continue
  trips++
  const {index,weather,body='sedan',drive='front'}=record
  const options={...base.input,weather,body,drive},r={}
  const relay=createRelay({...routes[index],continuous:true},options)
  relay.install(r,0)
  r.state=r.Trip.create(options)
  const frames=[]
  for(;;){
    const s=r.state
    frames.push({p:r.Trip.pose(s),id:s.id,d:s.d,t:s.t,steer:s.steer||0,v:s.v,mode:s.mode})
    if(s.done||s.t>=1500)break
    r.Trip.step(s)
    relay.advance(r)
  }
  const sha=createHash('sha256').update(JSON.stringify(frames.map(f=>[f.id,f.d,f.v,f.p,f.steer,f.mode]))).digest('hex')
  assert.equal(sha,record.sha256)
  const {Network:N,Trip,StreetLife:{signals,phase}}=r
  const width=body==='suv'?2.05:1.92,down=4.6*Trip.climates[weather][2]*(body==='suv'?.92:1)
  const {yellow}=auditFootprint(N.roads,signals,phase,frames,width)
  assert.deepEqual(yellow,record.sweep.yellow)
  hits+=yellow.length
  for(const id of new Set(yellow.map(q=>q.id))){
    const signal=signals[id],corners=yellow.filter(q=>q.id===id)
    let first=corners[0].tick
    while(first>1&&phase(frames[first-1].t,signal.offset).color==='黄')first--
    function stop(tick){
      const f=frames[tick],line=N.sample(signal.edge,signal.d)
      const relative=f.p.ang-line.ang
      const gap=(line.x-f.p.x)*Math.cos(line.ang)+(line.z-f.p.z)*Math.sin(line.ang)
        -2.25*Math.cos(relative)-width/2*Math.abs(Math.sin(relative))
      let state={...f.p,v:f.v,steer:f.steer}
      const list=[f]
      while(state.v>0){
        state=integrate(state,{direction:1,grade:0,target:0,angle:f.steer},1.8,down).state
        list.push({...f,p:state,t:f.t+list.length*.2})
        assert.ok(list.length<50)
      }
      const sweep=auditFootprint(N.roads,[signal],()=>({color:'黄'}),list,width)
      return {tick,gap,v:f.v,steer:f.steer,ticks:list.length-1,corners:sweep.corners,outside:sweep.outside}
    }
    const onset=stop(first-1),early=stop(Math.max(first-6,0))
    rows.push({index,weather,body,drive,id,corners,onset,early,twoSeconds:stop(Math.max(first-11,0))})
  }
}
const summary={trips,hits,lines:rows.length,split:rows.filter(r=>r.corners.length===1).length}
for(const k of ['onset','early','twoSeconds'])summary[k]={
  already:rows.filter(r=>r[k].gap<=0).length,
  crossed:rows.filter(r=>r[k].corners>0).length,
  outside:rows.filter(r=>r[k].outside>0).length}
console.error(summary)
assert.equal(hits,65)
assert.equal(rows.length,33)
const result={summary,rows}
if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,2))
else assert.deepEqual(result,JSON.parse(read('docs/amber.json')))
