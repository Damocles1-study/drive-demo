import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'

export async function measure(){
  execFileSync('pnpm',['run','build'],{stdio:'inherit'})
  execFileSync(process.execPath,['--test',...['lanes','conflicts','meeting','corridor','audit',
    'drivers','world','integration','crosswalk','relay'].map(name=>'tests/'+name+'.test.mjs')],{stdio:'inherit'})
  execFileSync(process.execPath,['tests/priority-failures.mjs'],{stdio:'inherit'})
  const {measureTraffic}=await import('./priority.mjs')
  const {summary,rows,far,extended,issues,input}=measureTraffic()
  console.log({input,node:process.version})
  assert.equal(rows.length,72)
  assert.equal(summary.visits,363)
  assert.equal(summary.narrow,27*6)
  assert.equal(summary.side,79*6)
  assert.ok(rows.every(r=>r.maxAgents>=20))
  assert.ok(rows.some(r=>r.queue)&&rows.some(r=>r.holds))
  for(const r of [far,extended])assert.ok(r.keys&&r.transfers.length>=2)
  for(const r of [...rows,far,extended]){
    const label=r.index+'/'+r.weather
    assert.deepEqual(r.pending,[],label)
    assert.equal(r.side,r.sideExits,label)
    assert.equal(r.exits,r.narrow.length,label)
    assert.deepEqual(r.misses,[],label)
    assert.equal(r.rejected,0,label)
    for(const c of r.narrow)assert.ok(c.request<=c.grant&&c.grant<c.line&&c.line<c.clear,label)
    if(r.red.length||r.findings.length||r.jumps.length)console.error(label,r.red,r.findings,r.jumps)
  }
  if(issues.length)console.error(issues)
  return summary.metrics
}
