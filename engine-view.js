// The public page only replays measured checkpoints. No network requests to local services.
;(()=>{
  const get=id=>document.getElementById(id)
  const kind=get('engineKind'),cursor=get('engineCursor')
  const x=i=>24+266*i/50
  let reference,local
  function show(){
    const i=Number(cursor.value),mark=get('engineMark')
    mark.setAttribute('x1',x(i))
    mark.setAttribute('x2',x(i))
    get('engineValues').textContent='续算 '+(i*.2).toFixed(1)+' 秒 · 速度差 '+Math.abs(local[i]-reference[i]).toFixed(3)+' m/s\n'+
      '记录 '+reference[i].toFixed(3)+' m/s　浏览器 '+local[i].toFixed(3)+' m/s'
  }
  function compare(){
    const name=kind.value,{frame,future}=engineSamples[name]
    DriveEngine.validate(frame,name,frame.runId,415)
    const speeds=[frame.cars.at(-1).v]
    let current=frame
    for(let i=0;i<50;i++){
      current=DriveEngine.advance(current,name)
      speeds.push(current.cars.at(-1).v)
    }
    local=speeds
    reference=future
    const points=values=>values.map((v,i)=>x(i)+','+(86-v*4.75)).join(' ')
    get('engineActual').setAttribute('points',points(reference))
    get('engineLocal').setAttribute('points',points(local))
    get('engineSource').textContent=(name==='python'?'Python ':'')+frame.version+' 记录'
    get('engineNote').textContent=name==='python'?
      '单车按相同的转向和速度指令行驶。两端都用自行车模型，速度曲线重合。':
      '观察第 4 辆车。SUMO 决定跟车速度。浏览器接手后按车距和前车速度重新计算，差值反映两种跟车规则的区别。'
    show()
  }
  kind.onchange=compare
  cursor.oninput=show
  get('engineLab').addEventListener('toggle',()=>{if(get('engineLab').open)compare()})

  const time=get('engineTurnTime'),policy=get('turnPolicy')
  const gapIndex=get('gapIndex')
  let braking=true,playing=0,resumeAt=0
  function selectGap(){
    const sample=engineGaps.find(r=>r.gap===engineGaps[+gapIndex.value].gap&&r.brake===braking)
    get('gapMetres').textContent=sample.gap+' m'
    gapIndex.setAttribute('aria-valuetext',sample.gap+' 米')
    get('gapCruise').setAttribute('aria-pressed',String(!braking))
    get('gapBrake').setAttribute('aria-pressed',String(braking))
    get('arrivalGap').textContent=(sample.arrivalMs/1000).toFixed(1)+' s'
    get('bodyGap').textContent=sample.clearanceM.toFixed(3)+' m'
    get('contactCount').textContent=sample.contactSamples+' 次'
    const [a,b]=sample.pair
    get('gapClosest').textContent='橙车先后进入路口，相隔 '+(sample.arrivalMs/1000).toFixed(1)+' 秒。'+
      (sample.atMs/1000).toFixed(2)+' 秒时，蓝色'+(a?'后车':'首车')+'与橙色'+(b===2?'首车':'后车')+'最近。'
    return sample
  }
  function stopClip(paused=false){
    cancelAnimationFrame(playing)
    playing=0
    resumeAt=paused?Math.max(0,+time.value-sample.last):0
    get('gapPlay').textContent=paused?'继续播放':'播放遮挡片段'
  }
  function transform([x,z,ang]){
    return 'translate('+x+' '+z+') rotate('+ang*180/Math.PI+')'
  }
  function drawFleet(cars){
    const fleet=get('turnFleet')
    cars.forEach((car,i)=>fleet.children[i].setAttribute('transform',transform(car)))
  }
  function drawPrediction(measured,target,delta){
    const [x,z,angle,v]=measured
    const [tx,tz]=target
    const px=x+v*.2*delta*Math.cos(angle),pz=z+v*.2*delta*Math.sin(angle)
    get('gapGhost').setAttribute('transform',transform([px,pz,angle]))
    get('gapLine').setAttribute('d','M'+px+' '+pz+'L'+tx+' '+tz)
    return {cv:Math.hypot(tx-px,tz-pz),hold:Math.hypot(tx-x,tz-z)}
  }
  function showError(tick){
    const mark=get('gapMark'),delta=tick-sample.last
    const measured=sample.clip[sample.last-engineTurn.first][3]
    const shown=delta>0&&delta<=10
    mark.style.display=shown?'':'none'
    if(!shown){
      get('gapReadout').textContent=delta<=0?'仍可见 · 第 '+sample.last+' 步是遮挡前的最后一次观测。':'已恢复观测 · 点击下方的时间点回看缺测误差。'
      return
    }
    const estimate=drawPrediction(measured,sample.clip[tick-engineTurn.first][3],delta)
    const exact=sample.errors.find(e=>e.steps===delta)
    const cv=exact?.cvM??estimate.cv
    const hold=exact?.holdM??estimate.hold
    get('gapReadout').textContent='缺测 '+(delta*.2).toFixed(1)+' 秒　匀速外推误差 '+cv.toFixed(2)+' m\n保持原位置的误差 '+hold.toFixed(2)+' m'
  }
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  let sample=null
  get('gapPlay').onclick=()=>{
    if(playing){stopClip(true);showTurn();return}
    const start=performance.now()-resumeAt*200
    get('gapPlay').textContent='暂停片段'
    const play=now=>{
      const pos=Math.min(10,Math.max(0,(now-start)/200))
      const step=sample.last+Math.floor(pos)
      if(+time.value!==step){time.value=step;showTurn()}
      if(pos>=10){stopClip();return}
      // Smooth only the plot. Scores and time controls use the measured ticks.
      if(!reducedMotion.matches){
        const first=sample.last-engineTurn.first
        const index=step-engineTurn.first,alpha=pos-Math.floor(pos)
        const cars=sample.clip[index].map((car,i)=>car.map((v,k)=>{
          const change=sample.clip[index+1][i][k]-v
          return v+alpha*(k===2?Math.atan2(Math.sin(change),Math.cos(change)):change)
        }))
        drawFleet(cars)
        get('gapMark').style.display=pos>0?'':'none'
        drawPrediction(sample.clip[first][3],cars[3],pos)
      }
      playing=requestAnimationFrame(play)
    }
    playing=requestAnimationFrame(play)
  }
  get('gapNearest').onclick=()=>{
    const closest=engineGaps.reduce((a,b)=>a.clearanceM<b.clearanceM?a:b)
    gapIndex.value=engineGaps.findIndex(r=>r.gap===closest.gap)
    braking=closest.brake
    policy.onchange()
    time.value=Math.round(closest.atMs/200)
    showTurn()
  }
  gapIndex.oninput=()=>policy.onchange()
  get('gapCruise').onclick=()=>{braking=false;policy.onchange()}
  get('gapBrake').onclick=()=>{braking=true;policy.onchange()}
  get('engineJunction').addEventListener('toggle',()=>{if(!get('engineJunction').open)stopClip()})
  new MutationObserver(()=>{if(get('tests').hidden)stopClip()}).observe(get('tests'),{attributes:true,attributeFilter:['hidden']})
  function showTurn(){
    const tick=Number(time.value)
    const clip=policy.value==='original'?engineTurn.clip:engineYield[policy.value==='yield'?1:0]
    const [left,through,cars]=sample?['g','G',sample.clip[tick-engineTurn.first]]:clip[tick-engineTurn.first]
    if(sample)showError(tick)
    const light={g:['让行绿灯','#247558'],G:['绿灯','#247558'],y:['黄灯','#c77c08'],r:['红灯','#bc4035']}
    for(const [lamp,label,name,code] of [['turnLight','turnLeft','左转',left],['throughLight','turnThrough','直行',through]]){
      get(label).textContent=name+' · '+light[code][0]
      get(lamp).setAttribute('fill',light[code][1])
    }
    drawFleet(cars)
    get('turnInfo').textContent=engineTurn.version+' · 第 '+tick+' 步 · '+(tick*.2).toFixed(1)+' 秒\n'+
      '左转车速　首车 '+cars[0][3].toFixed(2)+' m/s　后车 '+cars[1][3].toFixed(2)+' m/s'
    for(const button of document.querySelectorAll('[data-turn-step]'))
      button.setAttribute('aria-pressed',String(button.dataset.turnStep===time.value))
    time.setAttribute('aria-valuetext',get('turnInfo').textContent)
  }
  policy.onchange=()=>{
    stopClip()
    const gaps=policy.value==='gaps'
    get('gapControls').hidden=get('gapResult').hidden=!gaps
    get('gapMark').style.display='none'
    get('junctionPlot').setAttribute('viewBox',gaps?'-23 -15 50 22':'-23 -15 40 22')
    sample=gaps?selectGap():null
    if(gaps){
      time.value=sample.last+10
      get('turnPolicyNote').textContent='如果对向后车消失两秒，它会在哪里？切换后车行为，比较同一段缺测的两种估计。'
      document.querySelectorAll('[data-turn-step]').forEach((button,i)=>{
        const {steps}=sample.errors[i]
        button.dataset.turnStep=sample.last+steps
        button.textContent='缺测 '+(steps*.2).toFixed(1)+' s'
      })
      showTurn()
      return
    }
    const yielding=policy.value==='yield'
    if(yielding&&Number(time.value)>77)time.value='51'
    get('turnPolicyNote').textContent=yielding?
      '两边同时为绿灯，蓝车左转须让橙车先行。第 51 步蓝车车头进入路口，对向末车到第 53 步才驶出。':
      '两辆蓝车等候左转，对向橙车先直行。近距两组的蓝车起点都前移 40 米，可以在同一步比较两种灯态。'
    const buttons=document.querySelectorAll('[data-turn-step]')
    for(const [index,[tick,label]] of (yielding?[[40,'对向直行'],[51,'同时在路口'],[62,'首车左转']]:
      [[40,'对向直行'],[95,'双向红灯'],[114,'首车左转']]).entries()){
      buttons[index].dataset.turnStep=tick
      buttons[index].textContent=label
    }
    showTurn()
  }
  time.oninput=()=>{stopClip();showTurn()}
  for(const button of document.querySelectorAll('[data-turn-step]')){
    button.onclick=()=>{stopClip();time.value=button.dataset.turnStep;showTurn()}
  }
  policy.onchange()

  if(location.hostname!=='127.0.0.1'||new URLSearchParams(location.search).get('engines')!=='local')return
  get('engineLive').hidden=false
  const status=get('engineStatus'),backend=get('engineBackend')
  DriveEngine.request({action:'capabilities'}).then(caps=>{
    if(caps.carla)backend.add(new Option('CARLA · 低速直道与惯性测量','carla'))
    if(!caps.sumo)backend.value='python'
  }).catch(()=>{status.textContent='本机服务未连接'})
  let session,busy=false
  function controls(){
    const mode=session?.status
    backend.disabled=busy||!!session
    get('engineOpen').disabled=busy||!!session
    get('engineEnd').disabled=busy||!session
    get('engineStep').disabled=busy||!['active','local'].includes(mode)||session.snapshot().tick>=1000
    get('enginePause').disabled=busy||mode!=='active'
    get('engineReconnect').disabled=busy||mode!=='paused'||session.name==='carla'
    get('engineExport').disabled=busy||!session
    get('engineResume').disabled=busy||mode!=='paused'
  }
  function display(){
    const f=session.snapshot(),where=session.status==='local'?'浏览器续算':
      session.status==='paused'?'已暂停 · 最后确认':f.backend==='python'?'Python '+f.version:f.version
    status.textContent=where+' · 第 '+f.tick+' 步 · '+(f.simUs/1e6).toFixed(1)+' 秒\n'+
      f.cars.map(c=>c.id+'　'+c.v.toFixed(2)+' m/s').join('　')
    const world=f.cars[0].world
    if(world&&session.status!=='local')
      status.textContent+='\n世界帧 '+world.frame+' · IMU 帧 '+world.imuFrame+' · 纵向加速度 '+world.imu[0].toFixed(2)+' m/s²'
  }
  addEventListener('pagehide',()=>{
    if(!session)return
    const runId=session.pendingRunId
    session=null
    fetch('engine',{method:'POST',headers:{'Content-Type':'application/json'},keepalive:true,
      body:JSON.stringify({action:'dispose',runId})}).catch(()=>{})
    controls()
  })
  function bind(id,fn){
    get(id).onclick=async()=>{
      if(busy)return
      busy=true
      controls()
      try{await fn()}
      catch(error){
        if(session?.status==='paused'){
          display()
          status.textContent+='\n'+(id==='engineReconnect'?'重连失败':'直连中断或返回异常')+' · '+error.message+'。可从确认步改用浏览器。'
        }else status.textContent='未完成 · '+error.message
      }finally{busy=false;controls()}
    }
  }
  bind('engineOpen',async()=>{
    status.textContent='正在启动本机引擎…'
    const caps=await DriveEngine.request({action:'capabilities'})
    if(!caps[backend.value])throw Error('本机缺少所选引擎')
    session=new DriveEngine.Session(backend.value)
    try{await session.reset()}
    catch(error){
      const failed=session
      session=null
      await failed.dispose().catch(()=>{})
      throw error
    }
    display()
  })
  bind('engineStep',async()=>{
    if(session.status==='active')await session.step(25)
    else for(let i=0;i<25;i++)session.localStep()
    display()
  })
  bind('enginePause',()=>{session.pause();display()})
  bind('engineReconnect',async()=>{
    status.textContent='正在重放并核对第 0 至 '+session.snapshot().tick+' 步…'
    await session.reconnect()
    display()
    status.textContent+='\n逐帧一致，已恢复直连。'
  })
  bind('engineExport',()=>{
    const report=session.report(),link=document.createElement('a')
    link.download='drive-'+session.name+'-'+report.current.tick+'.json'
    link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  })
  bind('engineResume',()=>{session.resumeLocal();display()})
  bind('engineEnd',async()=>{
    const old=session
    session=null
    try{await old.dispose();status.textContent='实验已结束'}
    catch{status.textContent='本页实验已结束，未确认本机释放。服务端空闲两分钟后自动释放。'}
  })
  controls()
})()
