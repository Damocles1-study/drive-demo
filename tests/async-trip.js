// Drive the published page's actual receiver. Intercept only the first request
// for more data, after Chrome delivers a real 128-frame batch.
async function checkAsyncTrip(longRoute){
  const Native=window.Worker,local=simulateHere,original=frames,route=N.route,config=cfg()
  const check=(ok,label)=>{if(!ok)throw Error('async trip: '+label)}
  const engine=()=>$('runTag').dataset.engine
  let fallback=0,intercept,stopped=0
  simulateHere=input=>{fallback++;return local(input)}
  try{
    window.Worker=class {constructor(){throw Error('worker blocked')}}
    await build()
    check(engine()==='local'&&fallback===1,'startup fallback')
    compareFrames()(original,frames,'startup')
    window.Worker=class extends Native {
      postMessage(message){
        if(message.action==='next'&&intercept){
          const action=intercept
          intercept=null
          // Simulate an error from inside the worker or withhold this reply.
          action(this,message)
        }else super.postMessage(message)
      }
      terminate(){stopped++;super.terminate()}
    }
    intercept=(worker,key)=>worker.onmessage({data:{...key,error:'simulation interrupted'}})
    await build()
    check(engine()==='local'&&fallback===2&&stopped===1,'mid-run fallback')
    compareFrames()(original,frames,'mid-run')

    const first=new Promise(resolve=>{intercept=(worker,key)=>resolve({worker,key})})
    const old=build({play:true})
    const {worker,key}=await Promise.race([first,old.then(()=>{throw Error('missing batch boundary')})])
    check(key.tick===128&&frames.length===1&&!run&&$('export').disabled&&!$('buildStatus').hidden,'partial data exposed')
    const second=build()
    const latest=activateRoute(longRoute,0,false,config.seed)
    worker.onmessage({data:{...key,error:'late'}})
    worker.onerror({message:'late'})
    $('play').click()
    check(!willPlay(),'pause during load')
    check(!await old&&!await second&&await latest,'supersession')
    check(!playback.playing&&N.route===longRoute&&frames.length===1273&&engine()==='worker','route switch')
    check(fallback===2&&stopped===4,'cancelled request used fallback')

    const fresh=activateRoute(route,0,false,config.seed)
    for(const value of [250,750]){
      $('scrub').value=value
      $('scrub').dispatchEvent(new Event('input'))
    }
    await fresh
    check(!playback.playing&&playback.tick===Math.round((frames.length-1)*.75),'latest seek')
    check(!$('export').disabled&&$('buildStatus').hidden,'controls after load')
    compareFrames()(original,frames,'fresh')

    jump(73)
    const comfort=$('comfort').value
    $('comfort').value='1.5'
    $('comfort').dispatchEvent(new Event('change'))
    await tripReady
    check(playback.tick===73&&!playback.playing&&run.cfg.comfort===1.5,'comfort seek')
    $('comfort').value=comfort
    await build()
    $('hearEvent').click()
    await tripReady
    const siren=frames.findIndex(f=>f.siren?.identified)
    check(siren>=0&&playback.playing&&playback.tick===Math.max(0,siren-8),'siren seek')
    pause()
    $('trip').value=config.trip
    await build()
    check(engine()==='worker'&&fallback===2,'unexpected fallback')
    document.querySelector('[data-panel="audit"]').click()
    $('laneAudit').open=true
    draw(false)
    const junctions=$('laneRows').children.length
    check(junctions===16&&$('laneSummary').textContent.includes('未知'),'junction list')
    $('laneRows').lastElementChild.click()
    check(!playback.playing&&playback.tick>128,'junction seek')
    $('trackingLesson').click()
    await tripReady
    document.querySelector('[data-panel="audit"]').click()
    check(!$('laneRows').childElementCount&&$('laneSummary').textContent.includes('缺少'),'unmapped lesson')
    $('returnTrip').click()
    await tripReady
    check($('laneRows').children.length===16,'junction list after return')
    $('laneAudit').open=false
    return {fallback,cancelled:2,siren,junctions}
  }finally{
    window.Worker=Native
    simulateHere=local
  }
}
