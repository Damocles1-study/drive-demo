// Retain timeouts and contact cases under reduced simulated sight range.
// Compare the same continuous worlds and seeds, including failures.
import {core,config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import assert from 'node:assert/strict'
const {createSimulation}=core()
const report=[]
for(const weather of ['glare','drizzle','storm','fog','night']){
  for(const meeting of ['legacy','yield']){
    const totals={weather,meeting,arrivals:0,guards:0,red:0,contacts:[],timeouts:[]}
    for(const [route,r] of fixedRoutes().entries()){
      const {Trip,DriveChecks,StreetLife}=createSimulation({...r,continuous:true})
      const s=Trip.create({...config,meeting,weather}),seen=new Set()
      while(!s.done&&s.t<1500){
        const {id,d}=s
        Trip.step(s)
        const p=Trip.pose(s)
        for(const a of s.actors)if(!seen.has(a.id)&&DriveChecks.contact(p,a,1.92)){
          totals.contacts.push({route,t:s.t,id:a.id});seen.add(a.id)
        }
        const q=StreetLife.signals.find(q=>q.edge.id===id&&q.d>d+2.25)
        if(q&&s.id===id&&s.d+2.25>=q.d&&StreetLife.phase(s.t,q.offset).color==='红')totals.red++
        if(s.mode==='近场占用停车')totals.guards++
      }
      if(s.done)totals.arrivals++
      else totals.timeouts.push({route,id:s.id,mode:s.mode,reason:s.reason})
    }
    report.push(totals)
  }
}
console.log(JSON.stringify(report,null,2))
assert.deepEqual(report,JSON.parse(read('docs/meeting-stress.json')),'weather comparison changed')
