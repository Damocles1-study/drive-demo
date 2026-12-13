// Self-contained so Playwright and the second device run the same checks.
export async function deviceProbe({route,config,manual=false}){
  const check=(ok,label)=>{if(!ok)throw Error(label)}
  const trials=DriveVehicle.maneuvers.map((name,i)=>{
    const trial=DriveVehicle.vehicleTrial(i)
    const steps=trial.frames.slice(1).map((frame,k)=>{
      const prev=trial.frames[k].state
      const force=(frame.state.v-prev.v)/.2+9.81*Math.sin(Math.atan(frame.grade))
      const rate=Math.abs(frame.state.steer-prev.steer)/.2
      return {force,rate,angle:Math.abs(frame.state.steer),square:frame.error**2}
    })
    return {name,steps:steps.length,sumSquares:steps.reduce((n,x)=>n+x.square,0),
      maxForce:Math.max(...steps.map(s=>s.force)),minForce:Math.min(...steps.map(s=>s.force)),
      rate:Math.max(...steps.map(s=>s.rate)),angle:Math.max(...steps.map(s=>s.angle)),
      violations:steps.filter(s=>s.force>1.674001||s.force< -4.600001||s.rate>.450001||s.angle>.520001).length}
  })
  await tripReady
  jump(10)
  check(!$('projectLog').open,'log')
  document.querySelector('[data-panel=systems]').click()
  $('vehicleLab').open=true
  for(let i=0;i<6;i++){
    $('vehicleChoice').value=i
    $('vehicleChoice').onchange()
    $('vehicleTick').value=10
    $('vehicleTick').oninput()
    check($('vehicleTime').textContent==='2.0 s'&&$('vehicleStats').textContent.includes('RMS'),'trial')
    check($('systems').scrollWidth<=$('systems').clientWidth+1,'panel overflow')
  }
  check(playback.tick===10,'bench changed trip')
  $('vehicleCheck').click()
  check($('vehicleReport').textContent.includes('反馈末速'),'audit')
  $('vehicleReport').querySelector('button').click()
  check(playback.tick>0,'jump')
  document.querySelector('[data-panel=systems]').click()
  $('motion').value='integrated'
  $('meeting').value='priority'
  $('motion').onchange()
  await tripReady
  check(run.motion&&run.done&&run.v===0&&run.gear==='P'&&$('runTag').dataset.engine==='worker','integrated trip')
  const end=frames.at(-1).p
  jump(1);jump(450);jump(100)
  check(JSON.stringify(frames.at(-1).p)===JSON.stringify(end),'checkpoint restore')
  $('vehicleCheck').click()
  check($('vehicleReport').textContent.includes('车道横向 RMS'),'missing integrated report')
  $('vehicleReport').querySelector('button').click()
  check(playback.tick>0,'integrated peak')
  $('motion').value='path';$('meeting').value='legacy'
  await build()
  check(!run.motion,'return to original control')
  document.querySelector('[data-view=driver]').click()
  const renderer=scene.renderer,gl=renderer.getContext(),render=renderer.render
  const cameras=[],checks=[],pixel=new Uint8Array(4)
  let pose
  renderer.render=function(graph,cam){
    render.call(this,graph,cam)
    const target=this.getRenderTarget()
    if(target?.width===128&&target.height===72){
      const side=cameras.length%3-1
      const dx=Math.cos(pose.ang),dz=Math.sin(pose.ang)
      const ray=cam.getWorldDirection(new THREE.Vector3())
      const offset=(cam.position.z-pose.z)*dx-(cam.position.x-pose.x)*dz
      check(Math.abs(offset-side*1.03)<1e-6&&ray.x*dx+ray.z*dz<-.98&&
        Math.abs(ray.z*dx-ray.x*dz-side*.14833)<.001,'rear camera '+side)
      cameras.push(side)
      // Inject an asymmetric pattern into the actual render target before compositing.
      const old=gl.getParameter(gl.COLOR_CLEAR_VALUE),box=gl.getParameter(gl.SCISSOR_BOX)
      gl.enable(gl.SCISSOR_TEST)
      for(const x of [0,64]){
        gl.scissor(x,0,64,72);gl.clearColor(x?0:1,0,x?1:0,1);gl.clear(gl.COLOR_BUFFER_BIT)
      }
      gl.clearColor(...old);gl.scissor(...box);gl.disable(gl.SCISSOR_TEST)
    }else if(!target&&cam.isOrthographicCamera&&graph.children[0]?.material.map?.isRenderTargetTexture){
      const [x,y,w,h]=gl.getParameter(gl.VIEWPORT)
      for(const frac of [.25,.75]){
        gl.readPixels(x+w*frac,y+h*.5,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
        check(frac<.5?pixel[2]>240&&pixel[0]<15:pixel[0]>240&&pixel[2]<15,'mirror pixels '+pixel)
      }
      checks.push([x,w])
    }
  }
  try{
    for(let i=0;i<10;i++){
      const tick=10+100*i
      pose=frames[tick].p
      jump(tick)
      check(checks.length===3*(i+1)&&cameras.length===checks.length,'three mirrors')
      check(checks.at(-3)[0]<checks.at(-2)[0]&&checks.at(-2)[0]<checks.at(-1)[0],'screen order')
    }
  }finally{renderer.render=render}
  const paint=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  jump(10)
  $('rate').value='1'
  const times=new Map(),refresh=[],gaps=[]
  renderer.render=function(graph,cam){
    render.call(this,graph,cam)
    const t=this.getRenderTarget()
    if(t?.width===128&&t.height===72){
      const now=performance.now()
      if(times.has(t))refresh.push(now-times.get(t))
      times.set(t,now)
    }
  }
  start()
  const first=await paint()
  const repeated=[]
  let t=first
  while(t-first<3000){
    const n=await paint()
    check(n>=t,'rAF clock regressed')
    // Two callbacks can share a presentation timestamp. Record duplicates
    // separately so zero-length callbacks cannot lower the frame P95.
    if(n===t)repeated.push(gaps.length)
    else gaps.push(n-t)
    t=n
  }
  pause();renderer.render=render
  check(times.size===3&&refresh.length>3,'refresh')
  const p95=a=>[...a].sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]

  const contexts=[],Native=window.AudioContext
  window.AudioContext=class extends Native{
    constructor(){super();contexts.push(this)}
    createGain(){
      const gain=super.createGain()
      this.meter=this.createAnalyser()
      this.meter.smoothingTimeConstant=0
      this.meter.fftSize=4096
      gain.connect(this.meter)
      return gain
    }
  }
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const audio=[]
  $('trip').value='rescue'
  await build()
  check(!$('vehicleReport').textContent,'stale report')
  const ticks=[]
  for(let i=0;i<frames.length&&ticks.length<10;i++){
    const s=frames[i].siren
    if(s&&s.hz!==frames[ticks.at(-1)??0].siren?.hz)ticks.push(i)
  }
  check(ticks.length===10,'tones '+ticks)
  for(const tick of ticks){
    jump(tick)
    if(manual)await window.openProbeAudio(audio.length+1)
    else await $('sound').onclick()
    const a=contexts.at(-1)
    check(a?.state==='running','sound unavailable')
    start();cancelAnimationFrame(raf)
    // Compare draw submission with the first audible signal inside the graph.
    // This does not measure speaker or physical panel latency.
    const submitted=performance.now(),wave=new Float32Array(a.meter.fftSize)
    let onsetMs=null
    while(performance.now()-submitted<220){
      a.meter.getFloatTimeDomainData(wave)
      if(wave.some(v=>Math.abs(v)>.001)){
        onsetMs=performance.now()-submitted
        break
      }
      await delay(4)
    }
    await delay(Math.max(0,submitted+220-performance.now()))
    const bins=new Float32Array(a.meter.frequencyBinCount)
    a.meter.getFloatFrequencyData(bins)
    const db=Math.max(...bins),hz=bins.indexOf(db)*a.sampleRate/a.meter.fftSize
    const expected=frames[tick].siren.hz
    check(Math.abs(hz-expected)<15&&db> -65,'tone '+JSON.stringify({tick,hz,expected,db}))
    check(playback.tick===tick,'audio cursor')
    $('play').click()
    await delay(300)
    a.meter.getFloatFrequencyData(bins)
    check(Math.max(...bins)<db-35,'paused sound')
    audio.push({tick,hz,expected,db,pausedDb:Math.max(-200,...bins),onsetMs})
    await $('sound').onclick()
    check(a.state==='closed','audio context')
  }
  let webglReuses=0
  for(let i=0;i<5;i++){
    await activateRoute(route,0,false,config.seed,0,{play:false})
    check(scene.renderer.getContext()===gl&&!gl.isContextLost(),'renderer replaced')
    webglReuses++
  }
  return {trials,mirrors:checks,gaps,repeated,mirrorChecks:checks.length,frames:gaps.length,p95FrameMs:p95(gaps),p95MirrorRefreshMs:p95(refresh),
    audio,closed:contexts.filter(a=>a.state==='closed').length,webglReuses}
}
