// Only numeric fields and the three known site names occur in this CSV projection.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs'

export const manifest=JSON.parse(readFileSync('docs/ngsim-source.json'))
export const sha=x=>createHash('sha256').update(x).digest('hex')
const dir='.private/ngsim-v1/'
const root='https://data.transportation.gov/'
const fields='location,vehicle_id,frame_id,global_time,local_x,local_y,global_x,global_y,v_class'
const foot=1200/3937
export function checkRights(m,meta){
  assert.equal(m.dataset,'8ect-6jqj')
  assert.equal(meta.id,m.dataset)
  assert.equal(meta.licenseId,'CC_30_BY_SA')
  assert.equal(m.licenseId,meta.licenseId)
  assert.equal(m.terms,'http://creativecommons.org/licenses/by-sa/3.0/legalcode')
  assert.equal(meta.license.termsLink,m.terms)
  assert.equal(meta.rowsUpdatedAt,m.rowsUpdatedAt)
  assert.ok(m.citation.includes('Federal Highway Administration')&&m.changes&&m.accessed)
  assert.equal(m.doi,'https://doi.org/10.21949/1504477')
  assert.deepEqual(m.sources.map(s=>s.site),['us-101','lankershim','i-80'])
  assert.deepEqual(m.sources.map(s=>s.role),['train','validation','test'])
}
function query({site,start,mod}){
  return ['$select='+fields,
    "$where=location='"+site+"' AND global_time between "+start+' and '+(start+599999)+
      ' AND global_time % 200 = 0 AND (global_time - '+start+') % 15000 <= 6000 AND vehicle_id % '+mod+' = 0',
    '$order=vehicle_id,global_time,frame_id','$limit=50000']
}
function download(path,params=[]){
  return execFileSync('curl',['-fsSL','--compressed','--retry','2','--max-time','90','-G',root+path,
    ...params.flatMap(s=>['--data-urlencode',s])],{maxBuffer:16e6})
}
export function verify(bytes,s){
  assert.equal(sha(bytes),s.sha256,'NGSIM source drift: '+s.site)
}
export function fetchData(){
  mkdirSync(dir,{recursive:true})
  const meta=download('api/views/8ect-6jqj.json')
  checkRights(manifest,JSON.parse(meta))
  const files=manifest.sources.map(s=>{
    const data=download('resource/8ect-6jqj.csv',query(s))
    verify(data,s)
    return [s.site+'.csv',data]
  })
  for(const [name,data] of [['meta.json',meta],...files]){
    writeFileSync(dir+name,data,{mode:0o600})
    console.log(name,data.length)
  }
}

export function clean(csv,s){
  const lines=csv.trimEnd().split(/\r?\n/)
  assert.equal(lines.shift(),fields.split(',').map(k=>'"'+k+'"').join(','))
  assert.ok(lines.length>0&&lines.length<50000)
  const groups=new Map()
  for(const line of lines){
    const cols=line.split(',').map(v=>{
      assert.match(v,/^"[^"]+"$/)
      return v.slice(1,-1)
    })
    assert.equal(cols.length,9)
    assert.equal(cols.shift(),s.site)
    assert.ok(cols.every(v=>/^-?\d+(\.\d+)?$/.test(v)&&Number.isFinite(+v)))
    const [id,frame,ms,u,v,x,y,kind]=cols.map(Number)
    const offset=ms-s.start,slot=Math.floor(offset/15000)
    assert.ok([id,frame,ms].every(Number.isSafeInteger)&&id>0&&id%s.mod===0&&[1,2,3].includes(kind))
    assert.ok(slot>=0&&slot<40&&offset%15000<=6000&&offset%200===0)
    const key=slot+'/'+id
    if(!groups.has(key))groups.set(key,{id,slot,points:[]})
    groups.get(key).points.push({ms,frame,kind,u:u*foot,v:v*foot,x:x*foot,y:y*foot})
  }
  const rejected={partial:0,sequence:0,jump:0}
  const candidates=[]
  for(const g of groups.values()){
    const p=g.points
    if(p.length!==31){rejected.partial++;continue}
    if(p.some((q,i)=>q.frame!==p[0].frame+i*2||q.ms!==s.start+g.slot*15000+i*200||q.kind!==p[0].kind)){
      rejected.sequence++;continue
    }
    if(p.some((q,i)=>i&&Math.hypot(q.x-p[i-1].x,q.y-p[i-1].y)>12)){rejected.jump++;continue}
    candidates.push({...g,rank:sha('ngsim-v1/'+s.site+'/'+g.slot+'/'+g.id)})
  }
  candidates.sort((a,b)=>a.slot-b.slot||(a.rank<b.rank?-1:1))
  const used=new Set(),clips=[]
  for(let slot=0;slot<40;slot++){
    const g=candidates.find(r=>r.slot===slot&&!used.has(r.id))
    assert.ok(g,'No unique complete track '+s.site+'/'+slot)
    used.add(g.id)
    clips.push({key:g.rank,site:s.site,role:s.role,license:manifest.licenseId,
      source:s.sha256,slot,id:g.id,points:g.points})
  }
  return {clips,summary:{site:s.site,role:s.role,rows:lines.length,groups:groups.size,rejected,
    eligible:candidates.length,selected:clips.length}}
}

export function audit(clips){
  const sites=new Map(),cars=new Set(),times=new Set(),keys=new Set(),paths=new Set()
  let unlicensed=0,splitOverlap=0
  for(const c of clips){
    const s=manifest.sources.find(s=>s.site===c.site)
    if(!s||s.sha256!==c.source||c.license!==manifest.licenseId)unlicensed++
    if(s?.role!==c.role||sites.has(c.site)&&sites.get(c.site)!==c.role)splitOverlap++
    sites.set(c.site,c.role)
    const vehicle=c.site+'/'+c.id,hash=sha(JSON.stringify(c.points.map(p=>[p.x,p.y])))
    if(cars.has(vehicle)||keys.has(c.key)||paths.has(hash))splitOverlap++
    cars.add(vehicle);keys.add(c.key);paths.add(hash)
    for(const p of c.points){
      const key=c.site+'/'+p.ms
      if(times.has(key))splitOverlap++
      times.add(key)
    }
  }
  return {realClips:keys.size,splits:new Set(sites.values()).size,unlicensed,splitOverlap}
}
export function load(){
  if(!existsSync(dir+'meta.json')||manifest.sources.some(s=>!existsSync(dir+s.site+'.csv')))
    throw Error('Missing local NGSIM files. Run pnpm run dataset-fetch.')
  checkRights(manifest,JSON.parse(readFileSync(dir+'meta.json')))
  const groups=manifest.sources.map(s=>{
    const bytes=readFileSync(dir+s.site+'.csv')
    verify(bytes,s)
    return clean(bytes.toString(),s)
  })
  const clips=groups.flatMap(g=>g.clips),metrics=audit(clips)
  assert.equal(metrics.splitOverlap+metrics.unlicensed,0)
  return {clips,metrics,summary:groups.map(g=>g.summary)}
}
if(import.meta.main)fetchData()
