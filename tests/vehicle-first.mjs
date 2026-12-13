import {core,config} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
const {createSimulation}=core()
for(const [i,route] of fixedRoutes().entries()){
 const {Trip,Network:N,DriveChecks}=createSimulation({...route,continuous:true})
 const s=Trip.create({...config,motion:'integrated',meeting:'priority'})
 let peak=0,sq=0,g=0,c=0,when=0,dist=0
 while(!s.done&&s.t<1500){
  Trip.step(s)
  const p=Trip.pose(s),q=N.drivingPoint(N.byId[s.id],s.d),err=Math.abs((p.z-q.z)*Math.cos(q.ang)-(p.x-q.x)*Math.sin(q.ang))
  if(err>peak){peak=err;when=s.t}
  sq+=err**2;dist=Math.max(dist,Math.hypot(p.x-q.x,p.z-q.z))
  if(s.mode==='近场占用制动')g++
  if(s.actors.some(a=>DriveChecks.contact(p,a,1.92)))c++
 }
 console.log(i,s.t,Math.sqrt(sq/(s.t*5)).toFixed(3),peak.toFixed(2),when,dist.toFixed(2),g,c,s.id,s.d.toFixed(2),s.mode)
}
