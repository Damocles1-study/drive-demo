import assert from 'node:assert/strict'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit,createEdgeAudit} from '../dist/replay.mjs'

const {createSimulation,Trip:base}=core()
const crosswalk=process.argv.includes('--crosswalk')
const footprint=process.argv.includes('--footprint')
const routes=fixedRoutes()
const alignment=[],rows=[]
const hard=JSON.parse(read('docs/junction-failures.json'))
for(const [route,r] of routes.entries()){
  const {Network,StreetLife,DriveChecks,Trip}=createSimulation({...r,continuous:true})
  const model=StreetLife.junctions()
  assert.deepEqual(model.issues,[])
  const stations=new Map()
  let length=0
  for(const e of Network.roads){stations.set(e.id,length);length+=e.len}
  const lines=StreetLife.signals.map(q=>({
    forward:stations.get(q.edge.id)+q.d,reverse:stations.get(q.edge.id)+q.reverse,offset:q.offset
  }))
  alignment.push({route,lights:lines.length,rows:model.rows.map(row=>{
    const old=hard.find(h=>h.node===row.node&&h.route===route)
    return old?{...row,old}:row
  })})
  for(const weather of Object.keys(base.climates)){
    const s=Trip.create({...config,weather,meeting:crosswalk?'crosswalk':'junction'})
    const row={route,weather,main:0,other:0,side:0,yellow:[],red:[],holds:0,maxWait:0,
      crossings:model.plans.map(p=>({node:p.node}))}
    const score=createAudit(DriveChecks.sizes)
    const edges=(crosswalk||footprint)&&createEdgeAudit(model.plans,Network.roads,DriveChecks.sizes)
    if(crosswalk)row.placements=s.life.users.flatMap((u,i)=>u.placement?
      [{id:'过街行人'+(i+1),...u.placement,speed:u.v,phase:u.phase,roadside:u.roadside,passes:0,wait:0,maxStep:0}]:[])
    let prev=new Map()
    function sample(){
      const p=Trip.pose(s),tick=Math.round(s.t*5)
      const actors=s.actors.concat(s.life.outside)
      if(edges)edges.add({id:s.id,d:s.d,p,actors,cfg:s.cfg},tick)
      score.add({p,actors,cfg:s.cfg,mode:s.mode})
      const ego={id:'自车',x:p.x,pz:p.z,ang:p.ang,d:s.d,origin:stations.get(s.id),direction:1,speed:s.v}
      const now=new Map()
      for(const a of [ego,...actors]){
        const old=prev.get(a.id)
        now.set(a.id,a)
        if(crosswalk&&a.shift!==undefined&&old){
          const walk=row.placements.find(p=>p.id===a.id)
          const step=Math.hypot(a.x-old.x,a.pz-old.pz)
          walk.maxStep=Math.max(step,walk.maxStep)
          if(step<.001)walk.wait++
          if((old.z<0)!==(a.z<0))walk.passes++
        }
        if(a.cross===undefined&&!a.direction)continue
        const at=a.origin+a.d
        // Sample nine points on each body at quarter steps through the
        // modelled junction. Keep the first failure even after clearance.
        for(const [i,plan] of model.plans.entries()){
          if(a.cross!==undefined?a.cross!==i:at<plan.forward-2||at>plan.reverse+2)continue
          const result=row.crossings[i],key=a===ego?'egoEdge':a.cross===i?'sideEdge':'otherEdge'
          if(result[key])continue
          const [l,w]=a===ego?[4.5,1.92]:DriveChecks.sizes[a.type]
          for(let k=old?1:4;k<=4;k++){
            const f=k/4,b=old??a,angle=a.ang-b.ang
            if(!plan.inside({x:b.x+(a.x-b.x)*f,pz:b.pz+(a.pz-b.pz)*f,
              ang:b.ang+Math.atan2(Math.sin(angle),Math.cos(angle))*f},l/2,w/2)){
              result[key]={tick,id:a.id,k};break
            }
          }
        }
        if(!old)continue
        function pass(group,offset){
          row[group]++
          const color=StreetLife.phase(s.t,offset).color
          if(color!=='绿')row[color==='黄'?'yellow':'red'].push({id:a.id,tick,group})
        }
        if(a.cross!==undefined){
          const q=model.plans[a.cross],result=row.crossings[a.cross]
          assert.equal(a.color,StreetLife.phase(s.t,q.offset+19).color)
          assert.ok(a.color==='红'||StreetLife.phase(s.t,q.offset).color==='红')
          if(old.progress+2.2<0&&a.progress+2.2>=0){
            pass('side',q.offset+19)
            result.line=tick
            assert.ok(s.life.crossings[a.cross].grant<tick)
          }
          continue
        }
        const before=old.origin+old.d,dir=a.direction,half=a===ego?2.25:DriveChecks.sizes[a.type][0]/2
        for(const q of lines){
          const line=dir>0?q.forward:q.reverse
          if(dir*(line-before)>half&&dir*(line-at)<=half)pass(a===ego?'main':'other',q.offset)
        }
      }
      if(s.mode==='路口预约让行'||actors.some(a=>a.action==='路口预约让行'))row.holds++
      prev=now
    }
    sample()
    while(!s.done&&s.t<1500){Trip.step(s);sample()}
    for(const [i,car] of s.life.crossings.entries()){
      const {node,v,d,...status}=car
      Object.assign(row.crossings[i],status)
      if(car.enter)row.maxWait=Math.max(row.maxWait,(car.grant??Math.round(s.t*5))-car.enter)
      if(car.clear)assert.ok(car.enter<=car.grant&&car.grant<row.crossings[i].line&&row.crossings[i].line<car.clear)
    }
    const {frames,steps,guards,appearances,unknown,findings,jumps}=score.report()
    assert.deepEqual(unknown,[])
    if(edges){
      row.edges=edges.report()
      for(const c of row.crossings)for(const group of ['ego','other','side']){
        const witness=row.edges.find(e=>e.node===c.node&&e.group===group)?.first
        const {id,tick,k}=witness??{}
        assert.deepEqual(witness&&{id,tick,k},c[group+'Edge'])
      }
      // Observe a copy of the world for up to one signal cycle after
      // arrival. No more ego steps, and never credit a late clearance.
      if(crosswalk&&s.done&&s.life.crossings.some(c=>!c.clear)){
        const tail=structuredClone(s),audit=createAudit(DriveChecks.sizes)
        const add=()=>audit.add({p:Trip.pose(tail),actors:tail.actors.concat(tail.life.outside),cfg:s.cfg,mode:tail.mode})
        add()
        for(let i=0;i<190&&tail.life.crossings.some(c=>!c.clear);i++){
          const previous=tail.actors
          tail.actors=[]
          tail.t+=Trip.dt
          StreetLife.apply(tail,Network.byId[s.id],{limit(){},stop(){}},s.lat,previous,Trip.climates[weather][2])
          add()
        }
        const {frames:observed,findings:contacts,jumps:movement}=audit.report()
        row.tail={ticks:observed-1,contacts,movement,requests:tail.life.crossings.flatMap((c,i)=>
          s.life.crossings[i].clear?[]:[{node:c.node,remaining:model.plans[i].end-s.life.crossings[i].d,
            grant:c.grant,clear:c.clear}])}
      }
    }
    rows.push({...row,frames,steps,guards,appearances,findings,jumps,arrived:s.done,rejected:s.life.rejected})
  }

}
const visits=alignment.flatMap(q=>q.rows)
assert.equal(visits.length,363)
assert.deepEqual(visits.filter(q=>q.old).map(q=>q.old),hard)
const crossings=rows.flatMap(r=>r.crossings)
console.error({routes:rows.length,arrivals:rows.filter(r=>r.arrived).length,requests:crossings.length,
  cleared:crossings.filter(c=>c.clear).length,contacts:rows.flatMap(r=>r.findings).length,
  red:rows.flatMap(r=>r.red).length,yellow:rows.flatMap(r=>r.yellow).length})
if(footprint){
  const original=JSON.parse(read('docs/integration.json'))
  assert.deepEqual(JSON.parse(JSON.stringify({alignment,rows:rows.map(({edges,...r})=>r)},
    (k,v)=>typeof v==='number'?+v.toFixed(5):v)),original)
}
const result=footprint?rows.map(({route,weather,edges})=>({route,weather,edges})):{alignment,rows}
const data=JSON.stringify(result,(k,v)=>typeof v==='number'?+v.toFixed(5):v)
if(process.argv.includes('--collect'))console.log(data)
else {
  const file=footprint?'footprint':crosswalk?'crosswalk':process.argv.includes('--first')?'integration-first':process.argv.includes('--conflict')?'integration-conflict':'integration'
  assert.deepEqual(JSON.parse(data),JSON.parse(read('docs/'+file+'.json')))
}
