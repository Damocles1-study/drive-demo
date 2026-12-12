// Static geometry is rebuilt with the network. Only scalar progress and
// decision records enter the structured-clone replay checkpoint.
import type {createLaneGraph} from './lanes'
import {follow} from './corridor'
import {location} from './meeting'
import {compare,shift,type Point} from './conflicts'

type Graph=ReturnType<typeof createLaneGraph>
type Road={id:string,name:string,pts:Point[],marks:number[],ids:number[],len:number,sections:{center:number,width:number}[]}
type Signal={x:number,z:number,d:number,reverse:number,offset:number,edge:Road}
type Body={x:number,pz:number,ang:number}
const start=-2.75,half=2.2
const arm=(s:string)=>s.slice(0,-1)

// A flat-ended strip cut from a surveyed road segment. Keep the
// longitudinal extent separate from the lateral distance to the edge.
function strip(a:Point,b:Point,width:number){
  const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz)
  return (q:Point)=>{
    const x=q[0]-a[0],z=q[1]-a[1]
    const along=(x*dx+z*dz)/len
    return {end:Math.max(0,-along,along-len),side:Math.abs(x*dz-z*dx)/len-width/2}
  }
}

export function connectTraffic(graph:Graph,roads:Road[],signals:Signal[],priority=false){
  let base=0
  const starts=new Map<string,number>()
  const pieces=roads.flatMap(e=>{
    starts.set(e.id,base)
    base+=e.len
    return e.pts.slice(1).map((b,i)=>({id:e.ids[i]!,a:e.pts[i]!,b,road:e.id,d:e.marks[i]!,
      name:e.name,width:e.sections[i]!.width,center:e.sections[i]!.center}))
  })
  const {junctions,issues}=graph.inspect(pieces)
  // Never park a waiting vehicle in the shared exit. Generate requests
  // from the original conflict experiment, without a node allowlist.
  const narrow=[]
  const entries=[]
  if(priority)for(const {node,at,pairs,signal} of junctions){
    const station=starts.get(at.road)!+at.d
    const model=graph.intersection(node)
    const [first,second]=pairs[0]??[]
    if(!first||!second)continue
    const reverse=(lane:string)=>lane.split('/')[0]!.replace(/[+-]$/,c=>c==='+'?'-':'+')
    const back=reverse(first)
    // A one-way continuation has no reverse lane. Find an actual
    // approach into the preceding road, preferring a shallow turn.
    if(!graph.links.has(reverse(second)+'/0')){
      const path=model.paths.filter(p=>p.exit===back&&p.to.endsWith('/0')&&p.entryLength>15&&
        p.entryWidth>=2.2&&p.exitWidth>=2.2&&p.exitLength>=8)
        .sort((a,b)=>Math.cos(b.inAngle-b.outAngle)-Math.cos(a.inAngle-a.outAngle))[0]
      if(path)entries.push({station,path})
    }
    if(signal)continue
    const test=compare(model,first+'>'+second)
    if(!test?.separate.events.some(e=>e.kind==='接触'))continue
    const p=model.paths.find(q=>q.id===test.ids[1])!
    const pose=(d:number)=>location(p,d,0)
    const end=p.length+half
    const points=Array.from({length:Math.ceil((end-start)*2)+1},(_,i)=>pose(Math.min(end,start+i/2)).point)
    narrow.push({node,station,ids:test.ids,start,end,pose,points,short:p.short,
      forward:station-model.reach,reverse:station+model.reach})
  }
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
      const transverse=[band.entry,band.exit].flatMap(b=>b.points.slice(1).map((q,i)=>strip(b.points[i]!,q,b.width)))
      const nearSide=(q:Point,margin:number)=>transverse.some(test=>{
        const {end,side}=test(q)
        return end<=margin&&side<=margin
      })
      // A separate diagnostic only. The selected arms still end at the
      // same flat cuts used by inside(). Never extend their tangents.
      const route=pieces.flatMap((q,i)=>{
        const from=starts.get(q.road)!+q.d
        if(from>station+40||from+Math.hypot(q.a[0]-q.b[0],q.a[1]-q.b[1])<station-40)return []
        const prev=pieces[i-1]
        // As in corridor.ts, round only the internal joins. Where the
        // width changes, do not carry the wider road beyond its end.
        const radius=prev&&Math.hypot(prev.b[0]-q.a[0],prev.b[1]-q.a[1])<.05?
          Math.min(prev.width,q.width)/2:0
        return [{id:q.id,test:strip(q.a,q.b,q.width),a:q.a,radius}]
      })
      function outside(body:Body,l:number,w:number){
        const misses=[]
        for(const x of [-l,0,l])for(const y of [-w,0,w]){
          const q=shift([body.x,body.pz],body.ang,x,y)
          if(strips.some(strip=>strip.contains(q,Infinity)))continue
          const covering=route.find(r=>{
            const {end,side}=r.test(q)
            return !end&&side<=0
          })
          const join=covering?undefined:route.find(r=>r.radius&&Math.hypot(q[0]-r.a[0],q[1]-r.a[1])<=r.radius)
          misses.push({x,y,q,segment:covering?.id,join:join?.id})
        }
        return misses
      }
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
      return {...meta,plan:{...meta,pose,points,slots,inside,nearSide,outside}}
    }
    return {...info,reason:candidates.length?'横向车道空间不足':'没有独立横向冲突臂'}
  })
  return {issues,narrow,entries,rows:rows.map(row=>{
    if(!('plan' in row))return row
    const {plan,...info}=row
    return info
  }),plans:rows.flatMap(row=>'plan' in row?[row.plan]:[])}
}

type Vehicle=Body & {id:string,type:string,d:number,origin:number,direction?:number,cross?:number}
type EdgeFrame={id:string,d:number,p:{x:number,z:number,ang:number},cfg:{body:string},actors:Vehicle[]}
type EdgeHit={tick:number,id:string,k:number,x:number,y:number,q:Point,segment:number|undefined,join:number|undefined}
type EdgeRecord={node:string,group:string,first:EdgeHit,covered?:EdgeHit,join?:EdgeHit,outside?:EdgeHit,samples:number}

// Continue after the first miss: a short arm and a later lateral excursion
// may occur in the same visit. Each category keeps its own witness.
export function createEdgeAudit(plans:ReturnType<typeof connectTraffic>['plans'],roads:Road[],sizes:Record<string,number[]>){
  let prev=new Map<string,Vehicle>(),start=0
  const bases=new Map<string,number>(),records=new Map<string,EdgeRecord>()
  for(const e of roads){bases.set(e.id,start);start+=e.len}
  function add(frame:EdgeFrame,tick:number){
    const now=new Map<string,Vehicle>()
    const ego:Vehicle={id:'自车',type:'ego',d:frame.d,origin:bases.get(frame.id)!,direction:1,
      x:frame.p.x,pz:frame.p.z,ang:frame.p.ang}
    for(const a of [ego,...frame.actors]){
      if(a.cross===undefined&&!a.direction)continue
      const old=prev.get(a.id),at=a.origin+a.d,b=old??a
      now.set(a.id,a)
      for(const [i,p] of plans.entries()){
        if(a.cross!==undefined?a.cross!==i:at<p.forward-2||at>p.reverse+2)continue
        const group=a===ego?'ego':a.cross===i?'side':'other',key=i+'/'+group
        const size=a===ego?[4.5,frame.cfg.body==='suv'?2.05:1.92]:sizes[a.type]!
        const delta=a.ang-b.ang
        for(let k=old?1:4;k<=4;k++){
          const t=k/4
          const misses=p.outside({x:b.x+(a.x-b.x)*t,pz:b.pz+(a.pz-b.pz)*t,
            ang:b.ang+Math.atan2(Math.sin(delta),Math.cos(delta))*t},size[0]!/2,size[1]!/2)
          for(const miss of misses){
            const witness={tick,id:a.id,k,...miss}
            let row=records.get(key)
            if(!row){
              row={node:p.node,group,first:witness,samples:0}
              records.set(key,row)
            }
            row.samples++
            if(miss.segment!==undefined)row.covered??=witness
            else if(miss.join!==undefined)row.join??=witness
            else row.outside??=witness
          }
        }
      }
    }
    prev=now
  }
  return {add,report:()=>Array.from(records.values())}
}
