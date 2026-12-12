// Loaded only by Playwright, after the normal page has reloaded offline.
async function checkChunks(loadReplay, longRoute) {
  const check=(ok,msg)=>{if(!ok)throw Error(msg)}
  const input={route:N.route,stage:N.stage,config:cfg(),runId:'first'}
  const signal=()=>new AbortController().signal
  const rejects=async(p,pattern)=>{
    try{await p}catch(e){check(pattern.test(String(e)),String(e));return}
    throw Error('accepted invalid replay '+pattern)
  }

  // Send a stale cancellation, then a real one. The new run acts as a FIFO
  // barrier so any data from the cancelled run will fail the next assertion.
  const worker=new Worker('test-worker.js')
  try{
    await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('control timeout')),10000)
      let index=0
      worker.onerror=e=>reject(Error(e.message))
      worker.onmessage=({data})=>{
        try{
          const key={runId:'first',stage:0}
          switch(++index){
            case 1:
              check(data.runId==='first'&&data.tick===0&&data.count===128,'first chunk')
              worker.postMessage({...key,action:'cancel',stage:1})
              worker.postMessage({...key,action:'next',tick:128})
              break
            case 2:
              check(data.runId==='first'&&data.tick===128&&data.count===128,'second chunk')
              worker.postMessage({...key,action:'cancel'})
              worker.postMessage({...key,action:'next',tick:256})
              worker.postMessage({...input,replay:'replacement',pull:true})
              break
            case 3:
              check(data.runId==='first'&&data.cancelled&&data.tick===256,'cancel ack')
              break
            case 4:
              check(data.runId==='replacement'&&data.tick===0,'late chunk')
              worker.postMessage({...key,runId:'replacement',action:'next',tick:129})
              break
            case 5:
              check(data.runId==='replacement'&&data.tick===128&&data.error==='Unexpected request tick','bad next')
              clearTimeout(timer)
              resolve()
          }
        }catch(e){clearTimeout(timer);reject(e)}
      }
      worker.postMessage({...input,replay:'first',pull:true})
    })
  }finally{worker.terminate()}

  // Simulate an invalid decision inside batch two, after a valid prefix.
  const progress=[]
  await rejects(loadReplay({...input,runId:'fault',fork:{tick:150,bay:'B'}},signal(),
    n=>progress.push(n)),/Invalid parking decision/)
  check(String(progress)==='128','fault leaked partial batch')
  await rejects(loadReplay({...input,runId:'invalid',stage:999},signal()),/Invalid stage/)

  // Ordinary navigation ends at osm0's destination without docking. Exercise
  // the existing parking branch starting one node later, through raw Trip.
  const config={...input.config,start:'osm1',dest:N.roads.at(-1).b}
  const state=Tp.create(config),expected=[]
  let fork
  while(expected.length<=7500){
    expected.push(snapshot(state))
    if(state.done)break
    if(!fork&&state.dock&&state.available?.includes('B')){
      fork={tick:expected.length-1,bay:'B'}
      state.cfg={...state.cfg,bay:fork.bay}
    }
    Tp.step(state)
  }
  check(fork&&state.done&&state.dock.chosen==='B','parking fixture')
  const parked=await loadReplay({...input,config,fork,runId:'parking'},signal())
  compareFrames()(expected,parked.frames,'parking frames')
  compareFrames()(state,parked.state,'parking state')

  await build({config})
  jump(fork.tick)
  const decision=frames[playback.tick]
  await chooseBay('B')
  check(playback.tick===fork.tick+1&&!playback.playing&&run.dock.chosen==='B','page parking')
  compareFrames()(decision,frames[fork.tick],'retained decision')
  compareFrames()(expected,frames,'page parking frames')
  compareFrames()(state,run,'page parking state')
  for(const mode of ['full','window']){
    $('replayCache').value=mode
    $('replayCache').dispatchEvent(new Event('change'))
    await tripReady
    check(playback.tick===fork.tick+1&&!!replayWindow===(mode==='window'),'mode switch')
    compareFrames()(expected,frames,'retained parking fork '+mode)
  }
  await build()

  // Trial binding only. A rebuild and a route switch invalidate staged work,
  // while pause and seek affect only the displayed trip.
  async function trial(runId,act){
    const controller=new AbortController()
    const cancel=()=>controller.abort()
    const result=[]
    for(const event of ['itinerarychange','tripbuild'])document.addEventListener(event,cancel,{signal:controller.signal})
    try{
      return await loadReplay({...input,runId},controller.signal,n=>{
        result.push(n)
        if(n===128)act()
      })
    }finally{
      if(controller.signal.aborted)check(String(result)==='128','continued after abort')
      cancel()
    }
  }
  await rejects(trial('rebuild',()=>build()),/AbortError/)
  await tripReady
  start()
  const current=frames
  const complete=await trial('scrub',()=>{
    $('play').click()
    check(!playback.playing,'did not pause')
    $('scrub').value='123'
    $('scrub').dispatchEvent(new Event('input'))
  })
  check(frames===current&&playback.tick===123&&!playback.playing,'worker moved cursor')
  compareFrames()(current,complete.frames,'seek')
  await rejects(trial('route',()=>activateRoute(longRoute,0,false,input.config.seed)),/AbortError/)
  await tripReady
  pause()
  check(N.route===longRoute&&frames.length===1273,'stale route')
  await activateRoute(input.route,0,false,input.config.seed)
  pause()
  return {cancelledAt:256,forkTick:fork.tick,parkingFrames:expected.length}
}
