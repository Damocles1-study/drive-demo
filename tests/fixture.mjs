import {readFileSync} from 'node:fs'
import vm from 'node:vm'

export const read = path => readFileSync(path,'utf8')
export const config = {seed:20261212, comfort:2}
const load = names => names.map(f=>read(f)).join('\n;\n')
const maps = new Function(load(['shanghai-data.js','mainland-roads.js','route-planner.js'])+';return Routes')()
export const route = maps.offline([121.46,31.23],[121.47,31.225])
export const longRoute = maps.offline([121.46,31.23],[121.478,31.22])

// Execute the original classic worker and its own dependency list in a fresh realm.
export function worker(input) {
  const results=[]
  const ctx=vm.createContext({postMessage:r=>results.push(structuredClone(r)),
    importScripts:(...files)=>vm.runInContext(load(files),ctx)})
  ctx.self=ctx
  vm.runInContext(read('test-worker.js'),ctx)
  ctx.onmessage({data:input})
  if(results.at(-1)?.error) throw Error(results.at(-1).error)
  return results
}

export function core(r=route,stage=0) {
  const files=[...read('test-worker.js').match(/importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
  return new Function('self',load(files)+';return {Trip,Network,DriveChecks,StreetLife,MotorTracking,serializeSnapshot}')({workerRoute:r,workerStage:stage})
}
