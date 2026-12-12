// Runs inside the real offline page. Capture the objects delivered to renderers,
// then check the displayed values against the original pair of simulation ticks.
export async function checkPlayback({route,longRoute,seed}){
  const check=(ok,label)=>{if(!ok)throw Error(label+' '+JSON.stringify(playback.cursor))}
  const nextPaint=()=>new Promise(resolve=>requestAnimationFrame(resolve))
  await activateRoute(route,0,false,seed)
  jump(10)
  document.querySelector('[data-view="dual"]').click()
  const original={render:scene.draw,map,cab:drawCabPreview,update:window.updateCockpit,
    algo:AlgorithmView.draw,book:BookLab.draw,observe:ObservationView.update,track:TrackingView.update}
  let seen={},live=0,partial=0
  const spy=(name,fn)=>function(s,...args){
    seen[name]=s
    return fn.call(this,s,...args)
  }
  scene.draw=spy('world',original.render)
  map=spy('navigation',map)
  drawCabPreview=spy('cab',drawCabPreview)
  window.updateCockpit=spy('cockpit',original.update)
  AlgorithmView.draw=spy('algorithm',original.algo)
  BookLab.draw=spy('bookLab',original.book)
  ObservationView.update=spy('observe',original.observe)
  TrackingView.update=spy('track',original.track)
  function verify(panel){
    const {tick,nextTick,alpha,localMs}=playback.cursor
    const a=frames[tick],b=frames[nextTick],f=seen.cab
    check(f&&seen.world?.p===f.p&&seen.world.actors===f.actors,'driver/display')
    check([seen.cockpit,seen.observe,seen.track].every(v=>v===f),'cockpit/observations')
    check(f.t===localMs/1000&&f.mode===a.mode&&f.tracks===a.tracks&&f.rules===a.rules,'sample time/evidence')
    for(const [val,x,y] of [[f.v,a.v,b.v],[f.p.x,a.p.x,b.p.x],[f.p.z,a.p.z,b.p.z],[f.energy,a.energy,b.energy]])
      check(Math.abs(val-(x*(1-alpha)+y*alpha))<1e-9,'interpolation')
    check($('cabSpeed').textContent===String(Math.round(f.v*3.6))&&+$('scrub').value===tick,'instruments')
    if(panel==='systems'){
      check($('hardware').textContent.includes('动力系统电池 '+f.energy.toFixed(1)+'%'),'systems')
    }else{
      check(seen[panel]===f,panel)
      if(panel!=='navigation')check($(panel==='algorithm'?'algoTime':'bookTime').textContent===f.t.toFixed(1)+' s',panel+' time')
    }
  }
  try{
    $('rate').value='1'
    start()
    for(const name of ['navigation','algorithm','systems','bookLab']){
      if($(name).hidden)document.querySelector('[data-panel="'+name+'"]').click()
      for(let i=0;i<8;i++){
        seen={}
        await nextPaint()
        check(playback.playing,'unexpected pause')
        verify(name)
        live++
        if(playback.cursor.alpha>0)partial++
      }
    }
    check(partial>0,'no live interpolation')
    $('play').click()
    const frozen=playback.cursor
    await nextPaint()
    check(!playback.playing&&playback.cursor.localMs===frozen.localMs,'paused clock')
    $('play').click()
    check(playback.playing&&playback.cursor.localMs===frozen.localMs,'resume changed time')
    $('scrub').value='22'
    $('scrub').dispatchEvent(new Event('input'))
    check(!playback.playing&&playback.tick===22&&playback.cursor.alpha===0,'scrub')
    const before=playback.cursor.runId
    await build()
    check(playback.tick===0&&!playback.playing&&before!==playback.cursor.runId,'rebuild')
    // Deliver deterministic timestamps through the same animation callback.
    for(const rate of [1,4,12,24]){
      jump(10)
      $('rate').value=String(rate)
      playback.start(1000)
      tick(1017)
      check(playback.cursor.localMs===2000+17*rate,'rate '+rate)
      verify('bookLab')
      pause()
    }
    $('rate').value='1'
    document.querySelector('[data-app="perception"]').click()
    const targetTick=frames.findIndex(f=>f.tracks.length)
    check(targetTick>=0,'no clickable target')
    jump(targetTick)
    const button=$('trackList').querySelector('.targetEntry:last-child')
    playback.start(1000)
    tick(1050)
    check(button.isConnected,'target replaced during interpolation')
    button.click()
    check(!playback.playing&&playback.cursor.alpha===.25&&button.getAttribute('aria-pressed')==='true','target selection')
    const renderer=scene.renderer,setTarget=renderer.setRenderTarget
    const mirrors=new Set()
    try{
      renderer.setRenderTarget=function(target,...args){
        if(target?.width===128&&target.height===72)mirrors.add(target)
        return setTarget.call(this,target,...args)
      }
      jump(123)
      check(mirrors.size===3,'seek mirrors')
    }finally{renderer.setRenderTarget=setTarget}
  }finally{
    pause()
    scene.draw=original.render;map=original.map;drawCabPreview=original.cab
    window.updateCockpit=original.update;AlgorithmView.draw=original.algo;BookLab.draw=original.book
    ObservationView.update=original.observe;TrackingView.update=original.track
  }

  await activateRoute(longRoute,0,false,seed)
  jump(frames.length-2)
  const lastMs=Math.round(frames.at(-1).t*1000),id=playback.cursor.runId
  playback.start(1000)
  tick(1250)
  pause()
  await tripReady
  const c=playback.cursor
  check(c.stage===1&&c.runId===id&&c.tick===0&&c.alpha===.25&&c.simMs===lastMs+50,'stage carry')
  check($('clock').textContent.startsWith(time(c.simMs/1000)+' / '),'cumulative time')
  for(const [panel,label] of [['algorithm','algoTime'],['bookLab','bookTime']]){
    if($(panel).hidden)document.querySelector('[data-panel="'+panel+'"]').click()
    check($(label).textContent===(c.simMs/1000).toFixed(1)+' s',panel+' elapsed time')
  }
  $('trackingLesson').click();await tripReady
  $('returnTrip').click();await tripReady
  check(playback.cursor.simMs===c.simMs&&!playback.playing,'return from lesson')
  return {live,partial,boundaryMs:lastMs,resumedMs:c.simMs}
}
