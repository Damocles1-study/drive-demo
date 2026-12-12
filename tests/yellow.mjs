// Reconstruct the start of yellow from the preceding sample, including
// direction and time to the line. Do not reinterpret the original gate.
import assert from 'node:assert/strict'
import {config,core,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation,Trip:base}=core()
const reference=JSON.parse(read('docs/world.json'))
const routes=fixedRoutes(),events=[]
for(const weather of Object.keys(base.climates))for(const [route,r] of routes.entries()){
  const {Trip,StreetLife,Network,DriveChecks}=createSimulation({...r,continuous:true})
  const s=Trip.create({...config,weather,meeting:'world'})
  const lines=StreetLife.signals.map(q=>{
    const start=Network.roads.slice(0,q.edge.index).reduce((n,e)=>n+e.len,0)
    return {forward:start+q.d,reverse:start+q.reverse,offset:q.offset}
  })
  let old=new Map(),passes=0,yellow=0
  const onset=new Map()
  while(!s.done&&s.t<1500){
    Trip.step(s)
    const tick=Math.round(s.t*5),now=new Map()
    for(const a of s.actors.concat(s.life.outside)){
      if(!a.direction)continue
      now.set(a.id,a)
      const before=old.get(a.id)
      if(!before)continue
      const dir=a.direction,half=DriveChecks.sizes[a.type][0]/2
      for(const [i,q] of lines.entries()){
        const line=dir>0?q.forward:q.reverse
        const gap=dir*(line-(before.d+before.origin))-half
        if(gap<=0)continue
        const key=i+'/'+a.id
        const phase=((tick+5*q.offset)%190+190)%190
        if(phase===80){
          const speed=Math.abs(before.speed)
          onset.set(key,{tick,gap,speed,brake:speed**2/(8*Trip.climates[weather][2]),entry:before.approach!==undefined})
        }
        if(dir*(line-(a.d+a.origin))>half)continue
        passes++
        if(phase<80||phase>=95)continue
        yellow++
        const start=onset.get(key)
        events.push({route,weather,id:a.id,line,dir,tick,elapsed:(phase-80)/5,
          start:start?.tick===tick-(phase-80)?start:null})
      }
    }
    old=now
  }
  const expected=reference.find(q=>q.route===route&&q.weather===weather)
  assert.equal(passes,expected.passes)
  assert.equal(yellow,expected.yellow)
}
const data=JSON.stringify(events,(k,v)=>typeof v==='number'?+v.toFixed(5):v)
console.error({events:events.length,missing:events.filter(e=>!e.start).length,
  reverse:events.filter(e=>e.dir<0).length,entry:events.filter(e=>e.start?.entry).length,
  first:events.filter(e=>!e.elapsed).length,max:Math.max(...events.map(e=>e.elapsed)),
  short:events.filter(e=>e.start&&e.start.gap<e.start.brake).length})
if(process.argv.includes('--collect'))console.log(data)
else assert.deepEqual(JSON.parse(data),JSON.parse(read('docs/yellow.json')))
