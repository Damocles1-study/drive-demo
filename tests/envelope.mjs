import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {auditFootprint,searchTurn,integrate} from '../dist/replay.mjs'

const {createRelay}=core(),route={...fixedRoutes()[0],continuous:true}
const baseline=JSON.parse(read('docs/turns.json'))
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const rows=[]
for(const old of [...baseline.rows.filter(r=>r.index===0),...baseline.variants]){
  const {weather,body='sedan',drive='front'}=old
  const setup={...config,weather,body,drive,meeting:'priority',motion:'terminal'}
  const r={},relay=createRelay(route,setup)
  relay.install(r,0)
  r.state=r.Trip.create(setup)
  const frames=[]
  do{
    const s=r.state
    frames.push({id:s.id,d:s.d,t:s.t,p:r.Trip.pose(s),steer:s.steer||0,v:s.v,mode:s.mode})
    if(s.done||s.t>=1500)break
    r.Trip.step(s)
    relay.advance(r)
  }while(true)
  const sha256=digest(frames.map(f=>[f.id,f.d,f.v,f.p,f.steer,f.mode]))
  assert.equal(sha256,old.sha256)
  const {Network:N,Trip}=r,end=N.roads.at(-1),goal=N.drivingPoint(end,end.len)
  const width=body==='sedan'?1.92:2.05,up=1.8*({front:.93,rear:.86,all:1}[drive])
  const down=4.6*Trip.climates[weather][2]*(body==='suv'?.92:1)
  const row={body,drive,weather,sha256,oldOutside:old.bend.outside}
  for(const [name,align,reverse] of [['forward',false,false],['inside',false,true],['center',true,true]]){
    const {best,stats,tick,target}=searchTurn(N.roads,frames,goal,width,up,down,align,reverse)
    const record=row[name]={tick,stats}
    assert.equal(stats.forward+stats.reverse,stats.length+stats.road+stats.pose+stats.accepted)
    if(!best)continue
    const path=best.frames,last=path.at(-1).state
    assert.deepEqual(path[0].state,{...frames[tick].p,v:frames[tick].v,steer:frames[tick].steer})
    let switches=0
    for(let i=1;i<path.length;i++){
      const {state:a,direction:previous}=path[i-1],{state:b,direction}=path[i]
      if(previous!==direction){assert.equal(a.v,0);switches++}
      assert.ok(Math.abs(a.steer-b.steer)<=.090001&&Math.abs(b.steer)<=.52)
      assert.ok(b.v-a.v<=up*.2+1e-6&&a.v-b.v<=down*.2+1e-6)
      const replay=integrate(a,{direction,target:b.v,angle:b.steer,grade:0},up,down).state
      for(const k of ['x','z','ang','v','steer'])assert.ok(Math.abs(replay[k]-b[k])<1e-8)
    }
    assert.ok(switches===0||switches===2)
    // Hold the search window at the vertex, never feed reverse motion into the route progress clock.
    const sweep=auditFootprint(N.roads,[],()=>{throw Error('unexpected signal')},
      path.map(({state},i)=>({p:state,id:end.id,d:0,t:i*.2})),width)
    assert.equal(sweep.outside,0)
    if(!align)assert.equal(sweep.caps,0)
    assert.ok(Math.hypot(last.x-target.x,last.z-target.z)<.08&&best.yaw<=Math.PI/180)
    assert.ok(last.v===0&&Math.abs(last.steer)<1e-8)
    Object.assign(record,{sha256:digest(path),steps:path.length-1,reversed:best.reversed,entrySteer:best.entrySteer,
      gap:best.gap,yaw:best.yaw,toEnd:Math.hypot(last.x-goal.x,last.z-goal.z),outside:sweep.outside,caps:sweep.caps})
  }
  assert.equal(row.forward.stats.accepted,0)
  assert.ok(row.inside.stats.accepted&&row.center.stats.accepted)
  assert.ok(row.inside.reversed>0&&row.inside.caps===0&&row.center.caps>0)
  rows.push(row)
  console.error(body,drive,weather,...['forward','inside','center'].map(n=>row[n].stats.accepted))
}
const result={input:baseline.input,route:0,rows}
assert.equal(rows.length,36)
if(process.argv.includes('--collect'))console.log(JSON.stringify(result,null,2))
else assert.deepEqual(result,JSON.parse(read('docs/envelope.json')))
