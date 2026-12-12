import {execFileSync} from 'node:child_process'
import {snapshots} from './snapshots.mjs'

export async function measure(){
  execFileSync('pnpm',['run','build'],{stdio:'inherit'})
  execFileSync(process.execPath,['--test','tests/isolation.test.mjs','tests/clock.test.mjs','tests/chunks.test.mjs','tests/window.test.mjs'],{stdio:'inherit'})
  const rows=await snapshots(true)
  const consumers=Object.keys(rows[0].visits).filter(k=>rows.every(r=>r.visits[k]===r.count))
  const total=key=>rows.reduce((sum,r)=>sum+r[key],0)
  return {
    routes:new Set(rows.map(r=>r.runId)).size,
    ticks:total('count')-rows.length,
    consumers:consumers.length,
    mismatches:total('mismatches'),
    clockRegressions:total('clockRegressions'),
    replayDrift:total('replayDrift')
  }
}
