// Static geometry is rebuilt with the network. Only scalar progress and
// decision records enter the structured-clone replay checkpoint.
import type {createLaneGraph} from './lanes'
import {follow} from './corridor'
import {location} from './meeting'
import {shift,type Point} from './conflicts'

type Graph=ReturnType<typeof createLaneGraph>
type Road={id:string,name:string,pts:Point[],marks:number[],ids:number[],len:number,sections:{center:number}[]}
type Signal={x:number,z:number,d:number,reverse:number,offset:number,edge:Road}
type Body={x:number,pz:number,ang:number}
const start=-2.75,half=2.2
const arm=(s:string)=>s.slice(0,-1)

export function connectTraffic(graph:Graph,roads:Road[],signals:Signal[]){
  let base=0
  const starts=new Map<string,number>()
  const pieces=roads.flatMap(e=>{
    starts.set(e.id,base)
    base+=e.len
    return e.pts.slice(1).map((b,i)=>({id:e.ids[i]!,a:e.pts[i]!,b,road:e.id,d:e.marks[i]!,
      name:e.name,center:e.sections[i]!.center}))
  })
  const {junctions,issues}=graph.inspect(pieces)
  const rows=junctions.map(({node,at,pairs,signal})=>{
    const station=starts.get(at.road)!+at.d
    const index=pieces.indexOf(at as typeof pieces[number])
    // Match the lane actually used by Network.drivingPoint, which need
    // not be the first lane of a one-way multi-lane carriageway.
    const pair=pairs.find(([a,b])=>Math.abs(graph.lateral(a!)-pieces[index-1]!.center)<1e-6&&
      Math.abs(graph.lateral(b!)-pieces[index]!.center)<1e-6)
    const line=signals.find(q=>q.x+','+q.z===node&&
      Math.abs(starts.get(q.edge.id)!+(q.d+q.reverse)/2-station)<.05)
    const info={station,node,main:pair?.join('>')??'',signal}
    if(!signal)return {...info,reason:'无地图信号点'}
    if(!line)return {...info,reason:'主行程未设对应灯'}
    if(!pair)return {...info,reason:'主车道偏移不符'}
    const model=graph.intersection(node),id=info.main
    const main=model.paths.find(p=>p.id===id)
    if(!main)return {...info,reason:'主转向未建模'}
    const shared=[arm(main.entry),arm(main.exit)]
    const conflicts=new Set(model.zones.flatMap(z=>z.a===id?[z.b]:z.b===id?[z.a]:[]))
    const candidates=model.paths.filter(p=>conflicts.has(p.id)&&
      !shared.includes(arm(p.entry))&&!shared.includes(arm(p.exit)))
      .sort((a,b)=>Math.cos(b.inAngle-b.outAngle)-Math.cos(a.inAngle-a.outAngle))
    const {reach}=model
    for(const p of candidates){
      const band=follow(p,reach,graph.trace)
      if(band.entry.size<reach-start+half||band.exit.size<reach+2*half||
          Math.min(p.entryWidth,p.exitWidth)<1.92)continue
      const end=band.path.length+half
      const pose=(d:number)=>location(band.path,d,0,band,reach)
      const room=Math.min(24,band.entry.size-reach-half)
      const slots=Array.from({length:1+Math.floor((room+start)*2)},(_,i)=>pose(start-i/2).point)
      const points=slots.slice(1).reverse().concat(Array.from({length:Math.ceil((end-start)*2)+1},
        (_,i)=>pose(Math.min(end,start+i/2)).point))
      const mainBand=follow(main,reach,graph.trace)
      const strips=[mainBand.entry,mainBand.exit,band.entry,band.exit]
      function inside(body:Body,l=half,w=.96){
        for(const x of [-l,0,l])for(const y of [-w,0,w]){
          const q=shift([body.x,body.pz],body.ang,x,y)
          if(!strips.some(strip=>strip.contains(q,Infinity)))return false
        }
        return true
      }
      const offset=starts.get(line.edge.id)!
      const meta={...info,reason:'可预约',side:p.id,offset:line.offset,
        forward:offset+line.d,reverse:offset+line.reverse,start,end,
        extended:p.entryLength<reach-start+half||p.exitLength<reach+2*half}
      return {...meta,plan:{...meta,pose,points,slots,inside}}
    }
    return {...info,reason:candidates.length?'横向车道空间不足':'没有独立横向冲突臂'}
  })
  return {issues,rows:rows.map(row=>{
    if(!('plan' in row))return row
    const {plan,...info}=row
    return info
  }),plans:rows.flatMap(row=>'plan' in row?[row.plan]:[])}
}
