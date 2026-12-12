import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {core,config,read,maps} from './fixture.mjs'
import {fixedRoutes,pieces,signals} from './routes.mjs'
import {createLaneGraph,checkPhases,createAudit,createEdgeAudit} from '../dist/replay.mjs'

const {createSimulation,createRelay,Trip}=core()
const hard=JSON.parse(read('docs/junction-failures.json'))
const source=maps.surveySegments(),graph=createLaneGraph(source,[],signals)
const digest=data=>createHash('sha256').update(JSON.stringify(data)).digest('hex')
const climates=Object.keys(Trip.climates)
const remote={source:'合成远区',relay:true,steps:[{name:'投影测试',coords:[
  [116,39],[116.012,39.002],[116.027,39.003],[116.045,39.006],[116.068,39.009]
]}]}

const long={...remote,steps:[{...remote.steps[0],coords:remote.steps[0].coords.concat([[116.088,39.012]])}]}

function drive(route,index,weather){
  const input={...config,weather,meeting:'priority'},relay=createRelay(route,input)
  const r={}
  relay.install(r,0)
  r.state=r.Trip.create(input)
  const {Network,StreetLife,DriveChecks}=r,model=StreetLife.junctions(true)
  const expected=hard.filter(h=>h.route===index)
  assert.deepEqual(model.narrow.map(p=>[p.node,p.ids]),expected.map(h=>[h.node,h.ids]))
  const row={index,weather,main:0,other:0,side:0,red:[],yellow:[],narrow:[],entries:0,
    maxDrivers:0,maxAgents:0,returns:0,holds:0,queue:0,keys:0,common:0,peak:0}
  for(const id of [...model.plans.flatMap(p=>[p.main,p.side]),...model.narrow.flatMap(p=>p.ids)]){
    const [from,to]=id.split('>')
    assert.ok(graph.links.get(from)?.next.includes(to),id)
  }
  const audit=createAudit(DriveChecks.sizes),edges=createEdgeAudit(model.plans,Network.roads,DriveChecks.sizes)
  const stations=new Map()
  let total=0
  for(const e of Network.roads){stations.set(e.id,total);total+=e.len}
  const lines=StreetLife.signals.map(q=>({forward:stations.get(q.edge.id)+q.d,
    reverse:stations.get(q.edge.id)+q.reverse,offset:q.offset}))
  let prev=new Map(),lastRoad=-1,oldTracks=[],oldTime=-.2
  const sources=new Map(),ids=new Set(),passed=new Set(),narrowLines=new Map(),clears=new Set()
  function sample(s,tail=false){
    const tick=Math.round(s.t*5),p=r.Trip.pose(s),actors=s.actors.concat(s.life.outside)
    assert.ok(Math.abs(s.t-oldTime-.2)<1e-6)
    oldTime=s.t
    const road=Network.byId[s.id].index
    assert.ok(road===lastRoad||road===lastRoad+1)
    lastRoad=road
    audit.add({p,actors,cfg:s.cfg,mode:s.mode})
    edges.add({id:s.id,d:s.d,p,actors,cfg:s.cfg},tick)
    const now=new Map(),ego={id:'自车',origin:stations.get(s.id),d:s.d,direction:1,x:p.x,pz:p.z}
    let drivers=0
    for(const a of [ego,...actors]){
      const old=prev.get(a.id)
      now.set(a.id,a)
      if(a!==ego&&a.direction){
        if(old&&a.action)drivers++
        const source=a.id.split('·')[0],prior=sources.get(source)
        if(prior&&prior.id!==a.id){
          assert.ok(!old&&a.approach!==undefined&&a.origin+a.d-a.approach>=30-7*.2-.001)
          assert.ok((tick-prior.tick)*a.cruise*.2>=130-.001)
          row.returns++
        }
        sources.set(source,{id:a.id,tick})
        if(!old){
          assert.ok(!ids.has(a.id),'reused after disappearance '+a.id)
          ids.add(a.id)
          if(a.approach!==undefined)row.entries++
        }
        if(a.action==='进口排队')row.queue++
        if(a.action==='路口预约让行')row.holds++
      }
      if(a.narrow!==undefined){
        const i=a.narrow,c=s.life.requests[i],q=model.narrow[i]
        if(!old){
          assert.equal(c.grant,tick)
          assert.ok(c.request<=tick&&ego.d+ego.origin>q.reverse+2.25)
          assert.ok(q.points.every(([x,z])=>Math.hypot(p.x-x,p.z-z)>5))
          assert.equal(a.progress,q.start)
        }else if(old.progress< -2.2&&a.progress>=-2.2){
          assert.ok(c.grant<tick&&!narrowLines.has(i))
          narrowLines.set(i,tick)
        }
        if(a.progress>=q.end){
          assert.equal(tick,c.clear)
          clears.add(i)
        }
      }
      if(!old)continue
      function pass(group,offset){
        const color=StreetLife.phase(s.t,offset).color
        row[group]++
        if(color!=='绿')row[color==='红'?'red':'yellow'].push({tick,id:a.id,tail})
      }
      if(a.cross!==undefined){
        const q=model.plans[a.cross]
        assert.equal(a.color,StreetLife.phase(s.t,q.offset+19).color)
        assert.ok(a.color==='红'||StreetLife.phase(s.t,q.offset).color==='红')
        if(old.progress< -2.2&&a.progress>=-2.2){
          assert.ok(s.life.crossings[a.cross].grant<tick&&!passed.has(a.cross))
          passed.add(a.cross)
          pass('side',q.offset+19)
        }
      }else if(a.direction){
        const dir=a.direction,half=a===ego?2.25:DriveChecks.sizes[a.type][0]/2
        for(const q of lines){
          const line=dir>0?q.forward:q.reverse
          if(dir*(line-old.origin-old.d)>half&&dir*(line-a.origin-a.d)<=half)
            pass(a===ego?'main':'other',q.offset)
        }
      }
    }
    if(!tail&&s.transfers?.at(-1)?.tick===tick){
      const t=s.transfers.at(-1)
      assert.ok(s.v>0&&s.gear==='D'&&t.error<.01)
      assert.equal(t.actors,actors.length)
      for(const a of now.values()){
        const b=prev.get(a.id)
        if(!b)continue
        row.common++
        row.peak=Math.max(row.peak,Math.hypot(a.x-b.x,a.pz-b.pz))
      }
      for(const a of oldTracks)if(a.trackKey){
        const b=s.tracks.find(b=>b.id===a.id)
        if(b){assert.equal(a.trackKey,b.trackKey);row.keys++}
      }
    }
    oldTracks=s.tracks
    row.maxDrivers=Math.max(row.maxDrivers,drivers)
    row.maxAgents=Math.max(row.maxAgents,drivers+actors.filter(a=>a.type==='ped'&&prev.has(a.id)).length)
    prev=now
  }
  sample(r.state)
  while(!r.state.done&&r.state.t<1500){
    r.Trip.step(r.state)
    const before=r.state
    relay.advance(r)
    if(before!==r.state){
      const {transfers,...rest}=r.state,{transfers:old,...original}=before
      assert.deepEqual(rest,original)
      assert.notEqual(rest.life,original.life)
      assert.equal(transfers.length,(old?.length||0)+1)
    }
    sample(r.state)
  }
  assert.ok(r.state.done)
  assert.equal(lastRoad,Network.roads.length-1)
  row.transfers=r.state.transfers??[]
  assert.equal(row.transfers.length,maps.stages({...route,continuous:false}).length-1)
  const end=row.arrival=Math.round(r.state.t*5)
  const s=structuredClone(r.state),pending=()=>s.life.requests.concat(s.life.crossings).filter(c=>!c.clear)
  row.unfinished=pending().map(c=>c.node)
  for(let i=0;i<190&&pending().length;i++){
    const previous=s.actors
    s.actors=[];s.t=+(s.t+.2).toFixed(1)
    r.StreetLife.apply(s,r.Network.byId[s.id],{stop(){},limit(){}},s.lat,previous,Trip.climates[weather][2])
    sample(s,true)
  }
  row.tail=Math.round(s.t*5)-end
  row.pending=pending().map(c=>c.node)
  row.narrow=s.life.requests.map(({node,request,grant,block,clear},i)=>({
    node,request,grant,block,line:narrowLines.get(i),clear,short:model.narrow[i].short
  }))
  row.exits=clears.size
  row.sideExits=s.life.crossings.filter(c=>c.clear).length
  row.sideRequests=model.plans.length
  row.rejected=s.life.rejected
  row.edges=edges.report().length
  row.misses=edges.report().filter(e=>e.outside)
  const {unknown,frames,steps,guards,appearances,jumps,findings}=audit.report()
  assert.deepEqual(unknown,[])
  return {...row,frames,steps,guards,appearances,jumps,findings}
}

export function measureTraffic(){
  const routes=fixedRoutes(),nodes=new Set(),visits=[],issues=[],rows=[]
  for(const [i,r] of routes.entries()){
    const path=pieces(maps.stages(r)),check=graph.inspect(path)
    issues.push(...check.issues)
    for(const j of check.junctions){
      const m=graph.intersection(j.node)
      assert.deepEqual(checkPhases(m.paths,m.zones,m.phases),[])
      nodes.add(j.node)
      visits.push(j)
    }
    // Install an explicit restriction on a real connected turn. A route
    // accepted despite the rule counts as a violation, not as a legal turn.
    const [a,b]=check.junctions[0].pairs[0],from=a.split('/')[0],to=b.split('/')[0]
    const invalid={...r,continuous:true,turnRules:[{kind:'no',from,to}]}
    try{
      createSimulation(invalid).Trip.create({...config,meeting:'priority'})
      issues.push({route:i,reason:'forbidden',from,to})
    }catch(error){assert.match(error.message,/路线包含禁转/)}
    for(const weather of climates)rows.push(drive({...r,continuous:true},i,weather))
  }
  const far=drive({...remote,continuous:true},'remote','soft')
  const extended=drive({...long,continuous:true},'extended','soft')
  const all=[...rows,far,extended],sum=f=>all.reduce((n,row)=>n+f(row),0)
  const metrics={junctions:nodes.size,agents:Math.max(...all.map(r=>r.maxDrivers)),
    boundaries:sum(r=>r.transfers.length),forbiddenTurns:issues.filter(q=>['wrongWay','forbidden'].includes(q.reason)).length,
    disconnected:issues.filter(q=>!['wrongWay','forbidden'].includes(q.reason)).length,
    red:sum(r=>r.red.length),teleports:sum(r=>r.jumps.length),contacts:sum(r=>r.findings.length)}
  const summary={metrics,visits:visits.length,frames:sum(r=>r.frames),steps:sum(r=>r.steps),pending:sum(r=>r.pending.length),
    narrow:sum(r=>r.narrow.length),cleared:sum(r=>r.exits),side:sum(r=>r.sideRequests),sideExits:sum(r=>r.sideExits),
    misses:sum(r=>r.misses.length),yellow:sum(r=>r.yellow.length),keys:sum(r=>r.keys),entries:sum(r=>r.entries)}
  console.error(summary)
  return {input:digest({source,signals,routes,remote,long,config,climates}),summary,issues,rows,far,extended}
}
if(import.meta.main)console.log(JSON.stringify(measureTraffic(),(k,v)=>typeof v==='number'?+v.toFixed(8):v,2))
