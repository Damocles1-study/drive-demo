// Shadow topology for the Shanghai package. Coordinates are east/south metres.
// A possible geometric connection is never evidence of legal turn permission.
import {buildIntersection,type Arm,type Point} from './conflicts'
export {compare,checkPhases,light,trial,contact,crossing,overlaps} from './conflicts'
export {reserve,bodyContact,sweptContact} from './meeting'
interface Segment { way?:number,part?:number,id:number, a:Point, b:Point, count:number, one:boolean, laneWidth?:number }
interface Arc extends Arm {
  segment:Segment
  from:string
  to:string
}
type Rule = {kind:'no'|'only', from:string, to:string}
interface Piece { id?:number, a:Point, b:Point, road:string, d:number, name:string }
const key = (p:Point) => p.join(',')
const gap = (a:Point,b:Point) => Math.hypot(a[0]-b[0], a[1]-b[1])

export function createLaneGraph(segments: Segment[], rules: Rule[] = [], signals:Point[]=[]) {
  const source = new Map<number,Segment>()
  const arcs = new Map<string,Arc>()
  const arms = new Map<string,Set<string>>()
  const incoming = new Map<string,Arc[]>()
  const outgoing = new Map<string,Arc[]>()
  const links = new Map<string,{prev:string[],next:string[]}>()

  function add(s:Segment,a:Point,b:Point,direction:string) {
    const id = s.id+direction, from = key(a), to = key(b)
    const n = s.one ? s.count : Math.max(1,s.count/2)
    const lanes = Array.from({length:n},(_,i)=>id+'/'+i)
    const width=s.laneWidth??3.5
    if(!Number.isFinite(width)||width<=0)throw Error('Invalid lane width')
    const offset=(s.one?(1-n)/2:s.count===1?0:.5)*width
    const arc = {segment:s,key:id,from,to,width,offset,length:gap(a,b),angle:Math.atan2(b[1]-a[1],b[0]-a[0]),lanes}
    arcs.set(id,arc)
    if(!incoming.has(to)) incoming.set(to,[])
    incoming.get(to)!.push(arc)
    for (const lane of lanes) links.set(lane,{prev:[],next:[]})
    if (!outgoing.has(from)) outgoing.set(from,[])
    outgoing.get(from)!.push(arc)
    for (const [p,q] of [[from,to],[to,from]] as const) {
      if (!arms.has(p)) arms.set(p,new Set())
      arms.get(p)!.add(q)
    }
  }
  for (const s of segments) {
    if (source.has(s.id) || !Number.isSafeInteger(s.count) || s.count < 1 ||
        (!s.one && s.count > 1 && s.count%2) || !(gap(s.a,s.b)>0)) throw Error('Invalid lane segment')
    source.set(s.id,s)
    add(s,s.a,s.b,'+')
    if (!s.one) add(s,s.b,s.a,'-')
  }
  const centers=new Map<string,Point>()
  for(const [node,neighbors] of arms)if(neighbors.size>=3){
    const [x,y]=node.split(',').map(Number)
    centers.set(node,[x!,y!])
  }
  const matched=new Set<string>()
  for(const p of signals){
    let best=6,hit=''
    for(const [id,q] of centers){
      const d=gap(p,q)
      if(d<best){best=d;hit=id}
    }
    if(hit)matched.add(hit)
  }
  function intersection(node:string){
    const center=centers.get(node)
    if(!center)throw Error('Unknown intersection')
    return buildIntersection(center,incoming.get(node)??[],outgoing.get(node)??[],links,matched.has(node))
  }
  for (const r of rules) {
    if (!arcs.has(r.from) || !arcs.has(r.to) || arcs.get(r.from)!.to !== arcs.get(r.to)!.from)
      throw Error('Disconnected turn rule')
  }
  function permission(from:string,to:string) {
    const relevant = rules.filter(r=>r.from===from)
    if (relevant.some(r=>r.kind==='no' && r.to===to)) return 'forbidden'
    const only = relevant.filter(r=>r.kind==='only')
    if (!only.length) return 'unknown'
    return only.some(r=>r.to===to) ? 'designated' : 'forbidden'
  }
  // Link overlapping lateral bands, indexed from the centreline outwards.
  // A width change can split or merge. Never add a reverse arc to a one-way road.
  for (const a of arcs.values()) for (const b of outgoing.get(a.to) || []) {
    if (permission(a.key,b.key)==='forbidden') continue
    a.lanes.forEach((u,i)=>b.lanes.forEach((v,j)=>{
      if (i*b.lanes.length >= (j+1)*a.lanes.length || j*a.lanes.length >= (i+1)*b.lanes.length) return
      links.get(u)!.next.push(v)
      links.get(v)!.prev.push(u)
    }))
  }

  // Walk away from the junction. A degree-two bend inside one source
  // polyline is geometry only. Never infer authority to turn onto another way.
  function trace(lane:string,entry:boolean){
    let arc=arcs.get(lane.split('/')[0]!)
    if(!arc||!arc.lanes.includes(lane))throw Error('Unknown lane')
    const index=arc.lanes.indexOf(lane),points:Point[]=[],ids:string[]=[]
    const offset=arc.offset+index*arc.width,width=arc.segment.count*arc.width
    let reason='',distance=0
    while(true){
      const {segment:s,key:id}=arc
      const forward=id.endsWith('+')!==entry
      if(!ids.length)points.push(forward?s.a:s.b)
      points.push(forward?s.b:s.a)
      distance+=arc.length
      ids.push(id)
      const node=entry?arc.from:arc.to
      if(distance>=100)break
      if(arms.get(node)?.size!==2){reason=centers.has(node)?'相邻路口':'道路尽头';break}
      const candidates=((entry?incoming:outgoing).get(node)??[]).filter(a=>a.segment!==s)
      if(candidates.length!==1){reason='方向或连接不明';break}
      const next:Arc=candidates[0]!,t=next.segment
      if(permission(...(entry?[next.key,id] as const:[id,next.key] as const))==='forbidden'){
        reason='禁止转向';break
      }
      if(s.way===undefined||s.way!==t.way||s.part===undefined||t.part!==s.part+(forward?1:-1)||
          next.key.at(-1)!==id.at(-1)||s.one!==t.one||s.count!==t.count||arc.width!==next.width){
        reason='通行带不明';break
      }
      if(!links.get(arc.lanes[index]!)![entry?'prev':'next'].includes(next.lanes[index]!)||
          ids.includes(next.key)){reason='车道断链';break}
      if(Math.cos(arc.angle-next.angle)<Math.cos(Math.PI/6)){reason='折角过大';break}
      arc=next
    }
    return {points,ids,reason,offset:entry?-offset:offset,width}
  }

  // Snapped starts, destinations and stage seams can be inside a source segment.
  function locate(p:Piece) {
    const s=p.id===undefined ? undefined : source.get(p.id)
    if (!s) return {issue:'unknown'} as const
    const dx=s.b[0]-s.a[0], dz=s.b[1]-s.a[1], len=gap(s.a,s.b)
    const at=(q:Point)=>((q[0]-s.a[0])*dx+(q[1]-s.a[1])*dz)/len
    const on=(q:Point)=>Math.abs((q[0]-s.a[0])*dz-(q[1]-s.a[1])*dx)/len<=.05 &&
      at(q)>=-.05 && at(q)<=len+.05
    if (!on(p.a)||!on(p.b)||gap(p.a,p.b)<.001) return {issue:'geometry'} as const
    const arc=arcs.get(s.id+(at(p.b)>at(p.a)?'+':'-'))
    return arc ? {arc} : {issue:'wrongWay'} as const
  }

  function inspect(pieces:Piece[]) {
    const directions=pieces.map(locate)
    const issues:{at:Piece,reason:string}[]=[]
    const junctions=[]
    for (const [i,current] of directions.entries()) {
      const at=pieces[i]!
      if (!current.arc) issues.push({at,reason:current.issue})
      if (!i) continue
      const prev=pieces[i-1]!,a=directions[i-1]!.arc,b=current.arc
      if (gap(prev.b,at.a)>.05) {issues.push({at,reason:'gap'});continue}
      if (!a||!b||a===b) continue
      if (a.to!==b.from) {issues.push({at,reason:'disconnected'});continue}
      const legal=permission(a.key,b.key)
      const pairs=a.lanes.flatMap(u=>links.get(u)!.next.filter(v=>b.lanes.includes(v)).map(v=>[u,v]))
      if (legal==='forbidden'||!pairs.length) issues.push({at,reason:legal==='forbidden'?'forbidden':'disconnected'})
      const degree=arms.get(a.to)!.size
      if (degree<3) continue
      const turn=b.angle-a.angle, angle=Math.atan2(Math.sin(turn),Math.cos(turn))*180/Math.PI
      const movement=Math.abs(angle)<30?'直行':Math.abs(angle)>150?'掉头':angle>0?'右转':'左转'
      junctions.push({node:a.to,signal:matched.has(a.to),degree,at,from:prev.name,entry:a.lanes.length,exit:b.lanes.length,
        movement,angle,legal,pairs})
    }
    return {issues,junctions}
  }
  function lateral(lane:string){
    const arc=arcs.get(lane.split('/')[0]!)!
    return arc.offset+arc.width*arc.lanes.indexOf(lane)
  }
  return {inspect,intersection,trace,lateral,links,arcCount:arcs.size}
}
export {createAudit,sweep} from './audit'
export {connectTraffic,createEdgeAudit} from './crossing'
