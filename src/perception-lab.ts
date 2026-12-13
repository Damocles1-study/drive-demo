import type {Packet,controller} from './perception'
import {integrate} from './vehicle'
import {createAudit} from './audit'
type Decide=ReturnType<typeof controller>
type Body={id:string,type:'car'|'person',x:number,pz:number,y:number,ang:number}
type Scan=NonNullable<Packet['scan']>
const names=['前车制动','行人横穿','信号停车']
export const cases=Array.from({length:48},(_,id)=>{
  const kind=Math.floor(id/16),profile=Math.floor(id%16/4),noise=id%4
  const delay=1+noise%2
  return {id,kind,profile,delay,sigma:noise<2?.035:.095,
    name:names[kind]+' '+(profile+1)+' · '+(noise<2?'低噪':'高噪')+' '+delay*200+' ms'}
})
function scene(kind:number,k:number,tick:number){
  const t=tick*.2
  const actors:Body[]=[]
  let line:number|null=null,light:Scan['light']=null
  if(kind===0){
    const speed=5+k,start=1+.4*k,rate=2.5+k*.55
    const braking=Math.min(speed/rate,Math.max(0,t-start))
    const restart=Math.max(0,t-8-k*.6),accel=Math.min(4,restart)
    const x=19+2*k+speed*(Math.min(start,t)+braking)-rate*braking**2/2+
      accel**2+8*(restart-accel)
    actors.push({id:'lead',type:'car',x,pz:0,y:0,ang:0})
  }else if(kind===1){
    const z=5.2+Math.max(0,t-1.1-k*.45)*(-1.15-.16*k)
    actors.push({id:'walk',type:'person',x:29+4*k,pz:Math.max(-6,z),y:0,ang:0})
  }else{
    line=28+5*k
    light=t>=9+k?'green':k%2&&t<1?'green':k%2&&t<3?'yellow':'red'
  }
  // Opposite lane, past the crossing before the pedestrian reaches it.
  if(kind!==2)actors.push({id:'opposite',type:'car',x:65-9*t,pz:-3.6,y:0,ang:Math.PI})
  return {actors,line,light}
}
function sensor(id:number){
  let seed=20261213+id
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
  const {sigma,delay}=cases[id]!
  const noise=()=>sigma*Math.sqrt(3)*(2*random()-1)
  return (capture:number,x:number,world:ReturnType<typeof scene>)=>{
    const scan:Scan={capture,available:capture+delay,points:[],light:world.light}
    const ids:string[]=[]
    let visible=0,missed=0,masked=0
    for(const a of world.actors){
      const dx=a.x-x
      if(dx< -5||Math.hypot(dx,a.pz)>60)continue
      visible++
      // A roadside screen at z=2.5, from station 18 to 21 m.
      const intercept=x+dx*2.5/a.pz
      if(a.pz>2.5&&intercept>=18&&intercept<=21){masked++;continue}
      if(random()<.055){missed++;continue}
      scan.points.push({x:a.x+noise(),z:a.pz+noise(),sigma,pedestrian:a.type==='person'?.94:.06})
      ids.push(a.id)
    }
    if(random()<.04){
      scan.points.push({x:x+15+20*random(),z:4+random(),sigma,pedestrian:.8})
      ids.push('')
    }
    if(random()<.5){scan.points.reverse();ids.reverse()}
    return {scan,ids,visible,masked,missed}
  }
}
export function simulate(id:number,decide:Decide,apply?:(target:number)=>number){
  const {profile,kind,delay}=cases[id]!,observe=sensor(id)
  const audit=createAudit({car:[4.5,1.92],person:[.6,.6]})
  let ego={x:0,z:0,v:7+.65*profile,ang:0,steer:0}
  const queue:ReturnType<typeof observe>[]=[]
  const red:number[]=[],guards:number[]=[]
  function step(tick:number){
    const world=scene(kind,profile,tick)
    audit.add({p:{...ego,h:0},actors:world.actors,cfg:{body:'sedan'},mode:'feedback'})
    const sample=observe(tick,ego.x,world)
    queue.push(sample)
    const received=queue[tick-delay]
    const packet:Packet={tick,ego:{x:ego.x,v:ego.v},line:world.line,scan:received?.scan??null}
    const action=decide(structuredClone(packet))
    const target=apply?apply(action.target):action.target
    if(target!==action.target)guards.push(tick)
    const before=ego
    ego=integrate(before,{target,direction:1,grade:0,angle:0}).state
    if(world.light==='red'&&before.x+2.25<=world.line!&&ego.x+2.25>world.line!)red.push(tick)
    return {packet,action,world,ids:received?.ids??[],sample,before,after:ego}
  }
  const frames=Array.from({length:120},(_,tick)=>step(tick))
  audit.add({p:{...ego,h:0},actors:scene(kind,profile,frames.length).actors,cfg:{body:'sedan'},mode:'feedback'})
  return {frames,audit:audit.report(),red,guards}
}

// Offline scorer only. Resolve detections to actors after the last decision.
export function score(frames:ReturnType<typeof simulate>['frames']){
  let windows=0,eligible=0,topADE=0,topFDE=0,minADE=0,minFDE=0,cvADE=0,cvFDE=0,slow=0,turn=0
  for(const [i,f] of frames.entries()){
    if(i+10>=frames.length)break
    if(f.packet.scan)eligible+=frames[f.packet.scan.capture]!.sample.visible
    for(const track of f.action.estimates){
      const id=f.ids[track.index]
      if(!id||track.hits<2)continue
      const errors=track.modes.map(m=>{
        const ds=m.path.map((p,j)=>{
          const q=frames[i+j+1]!.world.actors.find(a=>a.id===id)!
          return Math.hypot(p.x-q.x,p.z-q.pz)
        })
        return {ade:ds.reduce((a,b)=>a+b,0)/10,fde:ds[9]!}
      })
      windows++
      slow+=Number(track.top===1)
      turn+=Number(track.top===2)
      topADE+=errors[track.top]!.ade
      topFDE+=errors[track.top]!.fde
      minADE+=Math.min(...errors.map(e=>e.ade))
      minFDE+=Math.min(...errors.map(e=>e.fde))
      cvADE+=errors[0]!.ade
      cvFDE+=errors[0]!.fde
    }
  }
  return {windows,eligible,slow,turn,topADE,topFDE,minADE,minFDE,cvADE,cvFDE}
}
