// Counterfactuals in isolated classic-script scopes. Only disable one guard
// at a time. Use the unchanged independent audit, including its initial frame.
import assert from 'node:assert/strict'
import {config,read} from './fixture.mjs'
import {fixedRoutes} from './routes.mjs'
import {createAudit} from '../dist/replay.mjs'
const files=[...read('test-worker.js').match(/importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
const code=files.map(read).join('\n;')
for(const [route,weather,pattern,change] of [
  [2,'soft',/if\(along<p.reverse\+9\)continue;[^]*?if\(active.some/,'if(along<p.reverse+6)continue;\n       if(active.some'],
  [5,'glare',/if\(priority\)for\(const a of others\)/,'if(false)for(const a of others)']
]){
  assert.match(code,pattern)
  const create=new Function(code.replace(pattern,change)+';return createSimulation')()
  const {Trip,DriveChecks}=create({...fixedRoutes()[route],continuous:true})
  const s=Trip.create({...config,weather,meeting:'priority'}),score=createAudit(DriveChecks.sizes)
  for(;;){
    score.add({p:Trip.pose(s),cfg:s.cfg,actors:s.actors.concat(s.life.outside),mode:s.mode})
    if(s.done||s.t>=1500)break
    Trip.step(s)
  }
  const {findings}=score.report()
  console.log({route,weather,findings:JSON.stringify(findings)})
  assert.deepEqual(findings.map(f=>[f.tick,...f.ids]),route===2?[[350,'窄道来车3','自车']]:[[2331,'对向车30·5','横向车5']])
}
