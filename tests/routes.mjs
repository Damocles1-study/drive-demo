import {maps,read} from './fixture.mjs'

export const signals=new Function(read('shanghai-data.js')+';return ShanghaiData.signals')()
export const fixedRoutes=()=>Array.from({length:12},(_,i)=>
  maps.offline([121.456,31.220+i*.0012],[121.477,31.234-i*.0012]))
export const pieces=stages=>stages.flatMap(stage=>stage.flatMap(e=>e.coords.slice(1).map((b,i)=>({
  id:e.ids[i],a:maps.project(e.coords[i]),b:maps.project(b),name:e.name
}))))
