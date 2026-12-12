// Paired replay of the previously failing routes plus all other fixed inputs.
// The legacy continuous reference in boundaries.mjs is built independently.
import assert from 'node:assert/strict'
import {core,config,maps,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation}=core()
const report=[]
for(const continuous of [false,true])for(const meeting of ['legacy','yield']){
  const totals={continuous,meeting,arrived:0,red:0,guard:0,yieldTicks:0,waitTicks:0,emergencyTicks:0,contacts:[],oncomingOver2m:[],
    seams:0,commonActors:0,actorStepMax:0,trackPairs:0,changedKeys:0,signalPairs:0,seamRows:[]}
  for(const [index,r] of fixedRoutes().entries()){
    const route={...r,continuous},parts=maps.stages(r)
    const edges=parts.slice(1).map((_,i)=>parts.slice(0,i+1).flat().length)
    assert.equal(maps.stages(route).length,continuous?1:parts.length)
    let arrival={}
    for(const [stage] of maps.stages(route).entries()){
      const {Network,Trip,DriveChecks,StreetLife}=createSimulation(route,stage)
      const s=Trip.create({...config,...arrival,meeting}),seen=new Set()
      const originalLife=s.life
      assert.ok(Network.surveyFrame)
      while(!s.done&&s.t<1500){
        const {id,d,t,v,actors,tracks}=s,p=Trip.pose(s)
        Trip.step(s)
        const q=Trip.pose(s)
        const signal=StreetLife.signals.find(x=>x.edge.id===id&&x.d>d+2.25)
        if(signal&&s.id===id&&s.d+2.25>=signal.d&&StreetLife.phase(s.t,signal.offset).color==='红')totals.red++
        if(s.mode==='近场占用停车')totals.guard++
        if(s.mode==='弯道会车让行')totals.yieldTicks++
        const seam=continuous&&s.id!==id&&edges.includes(Network.byId[s.id].index)
        for(const a of s.actors){
          const prev=actors.find(b=>b.id===a.id)
          const step=prev?Math.hypot(a.x-prev.x,a.pz-prev.pz):null
          if(a.waiting){
            assert.ok(prev&&step<1e-6&&a.speed===0)
            if(a.waiting==='预约让行')totals.waitTicks++
            else totals.emergencyTicks++
          }
          if(!seen.has(a.id)&&DriveChecks.contact(q,a,1.92)){
            seen.add(a.id)
            totals.contacts.push({route:index,stage,t:s.t,id:a.id,step})
          }
          if(a.speed<=0&&['car','ambulance'].includes(a.type)&&step>2)
            totals.oncomingOver2m.push({route:index,stage,t:s.t,id:a.id,step})
          if(seam&&prev){
            totals.commonActors++
            totals.actorStepMax=Math.max(totals.actorStepMax,step)
          }
        }
        if(!seam)continue
        totals.seams++
        assert.ok(s.life===originalLife&&s.v>0&&s.gear==='D')
        assert.ok(Math.abs(s.t-t-.2)<1e-6&&Math.abs(v-s.v)<=4.6*.2+1e-6)
        const step=Math.hypot(q.x-p.x,q.z-p.z)
        assert.ok(step<=2.05)
        const keys=[]
        for(const a of tracks.filter(a=>a.trackKey)){
          const other=s.tracks.find(b=>b.id===a.id)
          if(!other)continue
          totals.trackPairs++
          if(a.trackKey!==other.trackKey)totals.changedKeys++
          keys.push([a.id,a.trackKey,other.trackKey])
        }
        for(const light of StreetLife.signals){
          const shifted=(s.t+light.offset+76)%38
          assert.equal(StreetLife.phase(s.t,light.offset).color,shifted<16?'绿':shifted<19?'黄':'红')
          totals.signalPairs++
        }
        totals.seamRows.push({route:index,id:s.id,t:s.t,step,speed:s.v,keys})
      }
      assert.ok(s.done,'timeout '+index+'/'+stage)
      arrival={initialKm:s.km,initialEnergy:s.energy,elapsed:(arrival.elapsed||0)+s.t}
    }
    totals.arrived++
  }
  report.push(totals)
}
const json=JSON.stringify(report,(k,v)=>typeof v==='number'?+v.toFixed(5):v,2)
console.log(json)
const old=JSON.parse(read('docs/boundaries.json'))
for(const row of report){
  assert.equal(row.arrived,12)
  assert.equal(row.red,0)
  if(row.continuous){
    assert.equal(row.seams,19)
    assert.ok(row.commonActors>0&&row.trackPairs>0&&row.signalPairs>0)
    assert.equal(row.changedKeys,0)
  }
  if(row.meeting==='legacy'){
    const prior=old.incidents.find(c=>c.mode===(row.continuous?'continuous':'segmented'))
    assert.equal(row.contacts.length,1)
    assert.equal(row.contacts[0].id,prior.contact)
    assert.equal(row.contacts[0].t,prior.t)
    assert.ok(row.contacts[0].step>5)
  }else{
    assert.deepEqual(row.contacts,[])
    assert.deepEqual(row.oncomingOver2m,[])
    assert.ok(row.yieldTicks+row.waitTicks>0)
  }
}
assert.deepEqual(JSON.parse(json),JSON.parse(read('docs/continuity.json')),'paired meeting results changed')
