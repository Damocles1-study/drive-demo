// No threshold changes. Independently rescore every visible pair, traffic light
// and same-ID motor interval on both sides of the controller comparison.
import assert from 'node:assert/strict'
import {createAudit} from '../dist/replay.mjs'
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation,Trip:base}=core()
const controls=process.argv.includes('--new')?['traffic']:['smooth','traffic']
const rows=[]
const reference=JSON.parse(read('docs/dynamics.json')).filter(r=>r.meeting==='smooth')
for(const meeting of controls){
  for(const weather of Object.keys(base.climates))for(const [route,r] of fixedRoutes().entries()){
    const {Trip,Network,DriveChecks,StreetLife}=createSimulation({...r,continuous:true})
    const audit=createAudit(DriveChecks.sizes),s=Trip.create({...config,weather,meeting})
    const lines=StreetLife.signals.map(q=>{
      const start=Network.roads.slice(0,q.edge.index).reduce((sum,e)=>sum+e.len,0)
      return {forward:start+q.d,reverse:start+q.reverse,offset:q.offset}
    })
    const row={meeting,weather,route,generated:s.life.users.length,frames:0,entries:0,exits:0,
      cars:0,peds:0,moving:0,walkWait:0,longestWait:0,longestWalk:0,actions:{},passes:0,reversePasses:0,
      yellow:0,red:[],egoRed:0,abrupt:[],maxStep:0}
    const seen=new Set(),waiting=new Map(),byID=new Map()
    const record=()=>{
      const tick=Math.round(s.t*5)
      audit.add({p:Trip.pose(s),actors:s.actors,cfg:s.cfg,mode:s.mode})
      const next=new Set()
      for(const a of s.actors){
        const motor=['car','ambulance'].includes(a.type)
        if(!motor&&a.type!=='ped')continue
        const at=a.origin+a.d
        const prev=byID.get(a.id)
        next.add(a.id)
        const stopped=!!prev&&Math.hypot(prev.x-a.x,prev.pz-a.pz)<.001
        waiting.set(a.id,stopped?(waiting.get(a.id)||0)+1:0)
        byID.set(a.id,a)
        if(!motor){
          row.peds++
          if(a.crossWait)row.walkWait++
          row.longestWalk=Math.max(row.longestWalk,waiting.get(a.id))
          continue
        }
        seen.add(a.id)
        row.cars++
        row.longestWait=Math.max(row.longestWait,waiting.get(a.id))
        if(a.action)row.actions[a.action]=(row.actions[a.action]||0)+1
        if(!prev){row.entries++;continue}
        const old=prev.origin+prev.d
        if(!stopped)row.moving++
        const step=Math.hypot(a.x-prev.x,a.pz-prev.pz)
        row.maxStep=Math.max(row.maxStep,step)
        const acc=(Math.abs(a.speed)-Math.abs(prev.speed))/Trip.dt
        if(acc>2.00001||acc< -4*Trip.climates[weather][2]-.00001)row.abrupt.push({tick,id:a.id,acc})
        const dir=Math.sign(at-old)
        if(!dir)continue
        const half=DriveChecks.sizes[a.type][0]/2
        for(const line of lines){
          const station=dir>0?line.forward:line.reverse
          if((station-old)*dir<=half||(station-at)*dir>half)continue
          row.passes++
          if(dir<0)row.reversePasses++
          const color=StreetLife.phase(s.t,line.offset).color
          if(color==='黄')row.yellow++
          if(color==='红')row.red.push({tick,id:a.id,dir,station})
        }
      }
      for(const [id,a] of byID)if(!next.has(id)){
        if(a.type!=='ped')row.exits++
        byID.delete(id)
        waiting.delete(id)
      }
    }
    record()
    while(!s.done&&s.t<1500){
      const {d,id}=s
      Trip.step(s)
      record()
      const signal=StreetLife.signals.find(q=>q.edge.id===id&&q.d>d+2.25)
      if(signal&&s.id===id&&s.d+2.25>=signal.d&&StreetLife.phase(s.t,signal.offset).color==='红')row.egoRed++
    }
    const {frames,guards,appearances,unknown,findings,jumps}=audit.report()
    assert.deepEqual(unknown,[])
    if(meeting==='smooth'){
      const old=reference.find(r=>r.route===route&&r.weather===weather)
      assert.equal(old.frames,frames)
      assert.deepEqual(findings,old.findings)
    }
    rows.push({...row,frames,rejected:s.life.rejected,arrived:s.done,motors:seen.size,guards,appearances,findings,jumps})
  }
  const group=rows.filter(r=>r.meeting===meeting),sum=f=>group.reduce((n,r)=>n+Number(f(r)),0)
  const out=Object.fromEntries(['generated','rejected','frames','entries','exits','motors','cars','peds','moving','walkWait','passes','reversePasses','yellow','egoRed','arrived'].map(k=>[k,group.every(r=>r[k]!==undefined)?sum(r=>r[k]):null]))
  for(const k of ['red','abrupt','guards','appearances','findings','jumps'])out[k]=sum(r=>r[k].length)
  for(const k of ['longestWait','longestWalk','maxStep'])out[k]=Math.max(...group.map(r=>r[k]))
  for(const k of ['ego','ped','car','ambulance'])out[k]=sum(r=>r.findings.filter(f=>f.types.includes(k)).length)
  console.error(meeting,out)
}
const json='[\n'+rows.map(row=>JSON.stringify(row,(k,v)=>typeof v==='number'?+v.toFixed(5):v)).join(',\n')+'\n]\n'
if(process.argv.includes('--collect'))process.stdout.write(json)
else assert.deepEqual(JSON.parse(json),JSON.parse(read('docs/drivers.json')).filter(r=>controls.includes(r.meeting)))
