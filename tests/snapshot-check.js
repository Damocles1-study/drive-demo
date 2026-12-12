// Injected only by Playwright. Compare structured clones without losing undefined,
// signed zero or missing keys to JSON. Profiles can be shared across many ticks.
function compareFrames() {
  const seen=new WeakMap()
  return function compare(a,b,path) {
    if(Object.is(a,b))return
    if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b)){
      throw Error(path+' expected '+String(a)+' received '+String(b))
    }
    if(a instanceof Map && b instanceof Map)return compare([...a],[...b],path+'.entries')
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

async function checkSnapshots(runId,{readFrame,loadReplay}) {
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
  if(pendingTrip||$('runTag').dataset.engine!=='worker')throw Error(at(0)+' missing primary worker')
  let reference
  try{reference=simulateHere({config})}finally{snapshot=pageSnapshot}
  compare(run,reference.state,at(count-1)+' local final state')
  await build()
  if($('runTag').dataset.engine!=='worker')throw Error(at(0)+' rebuilt with fallback')
  compare(original,frames,at(0)+' repeated worker')
  if(!run.done||count!==original.length||count!==frames.length)throw Error(at(count)+' incomplete rebuild')

  let matched=0,forward=0,lastMs,firstMs,batches=0
  const result=await loadReplay({runId,stage,config,route:N.route},new AbortController().signal,
    n=>{if(n!==Math.min(++batches*128,count))throw Error(at(n)+' batch size')})
  if(result.frames.length!==count)throw Error(at(count)+' missing worker frames')
  const equal=compareFrames()
  for(const [tick,frame] of result.frames.entries()){
    const key=at(tick),ctx={runId,stage,tick}
    if(![frames,frames[tick],frames[tick].p,frames[tick].tracks,frames[tick].rules].every(Object.isFrozen))
      throw Error(key+' mutable frame')
    equal(frames[tick],frame,key+' worker')
    const view=readFrame(frames[tick],ctx)
    equal(view,readFrame(frame,ctx),key+' telemetry')
    if(tick&&view.simMs!==lastMs+200)throw Error(key+' clock')
    if(view.simMs>lastMs)forward++
    matched++
    firstMs??=view.simMs
    lastMs=view.simMs
  }
  const stats=replayWindow.stats
  if(stats.checkpoints!==batches||stats.cached>256||batches>2&&!stats.restores)
    throw Error('window limits '+JSON.stringify(stats))
  equal(run,result.state,at(count-1)+' final state')
  return {result:reference,row:{runId,stage,seed:config.seed,count,batches,firstMs,lastMs,
    mismatches:count-matched,clockRegressions:count-1-forward,replayDrift:count-repeated}}
}
