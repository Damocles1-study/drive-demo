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
    const runId=session.runId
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
          status.textContent+='\n直连中断或返回异常。可从确认步改用浏览器。'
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
  bind('engineResume',()=>{session.resumeLocal();display()})
  bind('engineEnd',async()=>{
    const old=session
    session=null
    try{await old.dispose();status.textContent='实验已结束'}
    catch{status.textContent='本页实验已结束，未确认本机释放。服务端空闲两分钟后自动释放。'}
  })
  controls()
})()
