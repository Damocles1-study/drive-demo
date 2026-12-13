import {execFileSync} from 'node:child_process'
import {collect} from './engines.mjs'
import {offlineControls} from './engine-ui.mjs'

export async function measure(){
  execFileSync('pnpm',['run','build'],{stdio:'inherit'})
  const {runs,metrics}=await collect()
  await offlineControls()
  const missing=['python','sumo','carla'].filter(name=>!runs.some(r=>r.backend===name))
  if(missing.length){
    console.error('BLOCKED Stage 7 — missing live runs:',missing.join(', '))
    process.exit(2)
  }
  return metrics
}
