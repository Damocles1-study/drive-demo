// Deterministic injection at the Worker boundary. The browser smoke test runs
// both real jobs together. This test controls the order of delayed callbacks.
export async function checkLateReplies(){
  const Native=window.Worker,jobs=[]
  const launch=()=>{$('testStart').click();$('probeRun').click()}
  const status=()=>[$('testStatus').textContent,$('probeOut').textContent,
    $('testStart').disabled,$('probeRun').disabled,$('testRuns').childElementCount].join('|')
  window.Worker=class {
    constructor(url){if(url==='test-worker.js')return new Native(url)}
    postMessage(input){this.id=input.runId;jobs.push(this)}
    terminate(){this.stopped=true}
  }
  try{
    launch()
    await build()
    if(jobs.length!==2||jobs.some(job=>!job.stopped)||$('testStart').disabled||$('probeRun').disabled)
      throw Error('rebuild did not cancel both tasks')
    launch()
    if(jobs.length!==4||jobs.some(j=>!j.id)||new Set(jobs.map(j=>j.id)).size!==4)
      throw Error('expected a unique id per job')
    const pending=status()
    for(let i=0;i<2;i++){
      const old=jobs[i],current=jobs[i+2]
      old.onmessage({data:{runId:old.id,error:'late'}})
      old.onerror()
      current.onmessage({data:{runId:old.id,error:'wrong runId'}})
      if(status()!==pending||current.stopped)throw Error('stale reply affected UI')
    }
    for(const job of jobs.slice(2)){
      job.onmessage({data:{runId:job.id,error:'accepted'}})
      if(!job.stopped)throw Error('active response ignored')
    }
    if($('testStatus').textContent!=='accepted'||$('probeOut').textContent!=='accepted')
      throw Error('active response not shown')
    // A synthetic failure at 12 s should open the run two seconds earlier.
    $('testStart').click()
    const batch=jobs.at(-1)
    batch.onmessage({data:{runId:batch.id,c:cfg(),done:true,t:240.6,first:12,contacts:['R1'],red:0,laneFrames:0,minMargin:null}})
    batch.onmessage({data:{runId:batch.id,finished:true}})
    $('testRuns').firstElementChild.click()
    await tripReady
    if(!playback.playing||playback.tick!==50||$('perception').hidden)throw Error('batch failure seek')
  }finally{
    window.Worker=Native
    document.dispatchEvent(new Event('itinerarychange'))
    await build()
  }
}
