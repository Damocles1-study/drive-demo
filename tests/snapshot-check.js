// Injected only by Playwright. Compare structured clones without losing undefined,
// signed zero or missing keys to JSON. Profiles can be shared across many ticks.
function compareFrames() {
  const seen=new WeakMap()
  return function compare(a,b,path) {
    if(Object.is(a,b))return
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){
      throw Error(path+' expected '+String(a)+' received '+String(b))
    }
    if(![Array,Object].includes(a.constructor)||a.constructor!==b.constructor)
      throw Error(path+' unsupported or mismatched object')
    if(seen.get(a)===b)return
    seen.set(a,b)
    if(Array.isArray(a)&&a.length!==b.length)throw Error(path+'.length '+a.length+' vs '+b.length)
    for(const k of Object.keys(a)){
      if(!Object.hasOwn(b,k))throw Error(path+'.'+k+' missing')
      compare(a[k],b[k],path+'.'+k)
    }
    for(const k of Object.keys(b))if(!Object.hasOwn(a,k))throw Error(path+'.'+k+' unexpected')
  }
}

async function checkSnapshots(runId,readFrame) {
  pause()
  const stage=N.stage,config=cfg(),original=frames
  const at=tick=>runId+'/'+stage+'/'+tick
  const pageSnapshot=snapshot,compare=compareFrames()
  let count=0,repeated=0
  // Rebuild in the same page, checking both serializers on the very same state.
  snapshot=s=>{
    const key=at(count),legacy=legacySnapshot(s),frame=pageSnapshot(s)
    compare(legacy,frame,key+' page')
    compare(original[count++],frame,key+' rebuild')
    repeated++
    return frame
  }
  try{build()}finally{snapshot=pageSnapshot}
  if(!run.done||count!==original.length||count!==frames.length)throw Error(at(count)+' incomplete rebuild')

  const worker=new Worker('test-worker.js')
  let next=0,matched=0,forward=0,lastMs,firstMs
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error(at(next)+' worker timeout')),60000)
      worker.onerror=e=>{clearTimeout(timer);reject(Error(at(next)+' '+e.message))}
      worker.onmessage=({data})=>{
        try{
          if(data.error)throw Error(at(next)+' '+data.error)
          if(data.runId!==runId||stage!==data.stage||data.tick!==next||!data.frames.length)
            throw Error(at(next)+' invalid worker sequence')
          const equal=compareFrames()
          for(const frame of data.frames){
            const tick=next++,key=at(tick),ctx={runId,stage,tick}
            equal(frames[tick],frame,key+' worker')
            const view=readFrame(frames[tick],ctx)
            equal(view,readFrame(frame,ctx),key+' telemetry')
            if(tick&&view.simMs!==lastMs+200)throw Error(key+' clock')
            if(view.simMs>lastMs)forward++
            matched++
            firstMs??=view.simMs
            lastMs=view.simMs
          }
          if(data.finished){
            if(next!==count)throw Error(at(next)+' missing worker frames')
            clearTimeout(timer)
            resolve()
          }
        }catch(e){clearTimeout(timer);reject(e)}
      }
      worker.postMessage({route:N.route,stage,config,replay:runId})
    })
  }finally{worker.terminate()}
  return {runId,stage,seed:config.seed,count,firstMs,lastMs,
    mismatches:count-matched,clockRegressions:count-1-forward,replayDrift:count-repeated}
}
