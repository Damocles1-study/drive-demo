import {readFileSync} from 'node:fs'
import vm from 'node:vm'

export const read = path => readFileSync(path,/\.(png|webp)$/.test(path)?null:'utf8')
export const config = {seed:20261212, comfort:2}
const load = names => names.map(f=>read(f)).join('\n;\n')
export const maps = new Function(load(['shanghai-data.js','mainland-roads.js','route-planner.js'])+';return Routes')()
export const route = maps.offline([121.46,31.23],[121.47,31.225])
export const longRoute = maps.offline([121.46,31.23],[121.478,31.22])

// Execute the classic worker and its own dependency list in a fresh realm.
export function worker(input) {
  const results=[],timers=new Set()
  const ctx=vm.createContext({structuredClone,postMessage:r=>results.push(structuredClone(r)),
    // Drain legacy auto-push turns synchronously in this Node-only fixture.
    setTimeout:fn=>{timers.add(fn);return fn},clearTimeout:fn=>timers.delete(fn),
    importScripts:(...files)=>vm.runInContext(load(files),ctx)})
  ctx.self=ctx
  vm.runInContext(read('test-worker.js'),ctx)
  ctx.onmessage({data:input})
  for(const task of timers){timers.delete(task);task()}
  if(results.at(-1)?.error) throw Error(results.at(-1).error,{cause:results.at(-1)})
  return results
}

export function core(r=route,stage=0) {
  const files=[...read('test-worker.js').match(/importScripts\(([^)]+)\)/)[1].matchAll(/'([^']+)'/g)].map(m=>m[1])
  const api=new Function(load(files)+`;return {createSimulation,createRun,createRelay,serializeSnapshot,
    createContinuous(route){
      const split=Routes.stages
      try{
        Routes.stages=r=>[split(r).flat()]
        return createSimulation(route)
      }finally{Routes.stages=split}
    }}`)()
  return {...api,...api.createSimulation(r,stage)}
}
