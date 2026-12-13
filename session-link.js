// Manual WebRTC signaling, with no signaling service, STUN or TURN.
// Both pages independently reconstruct one public fixture. No route is exchanged.
;(()=>{
  const get=id=>document.getElementById(id)
  const state=get('peerState'),input=get('peerInput'),output=get('peerOutput')
  const say=text=>{state.textContent=text}
  let install
  addEventListener('beforeinstallprompt',event=>{
    event.preventDefault()
    install=event
    get('installDrive').hidden=false
  })
  get('installDrive').onclick=async()=>{
    if(!install)return
    const event=install
    install=null
    get('installDrive').hidden=true
    await event.prompt()
  }
  navigator.serviceWorker?.ready.then(()=>{
    get('installNote').textContent='离线资源已就绪。可从浏览器菜单安装或添加到主屏幕。离线使用本地路网，在线影像需联网。'
  })
  const version='drive-mainland-20261213-32'
  let peer,wire,host=false,session='',digest='',log=[],accepted=0,ack=0
  let attempt='',retryTimer,lossTimer,connectTimer,retries=0
  let connections=[],resends=0
  const randomId=()=>crypto.randomUUID().replaceAll('-','')
  // Only the fixed demonstration's command history can survive a reload.
  const key='drive.sync.v1',keep=get('peerKeep'),note=get('peerKeepNote')
  let resumed=false
  function readSaved(){
    let row
    try{row=JSON.parse(sessionStorage.getItem(key))}catch{return}
    if(!row||row.version!==version||typeof row.host!=='boolean'||
      typeof row.session!=='string'||!/^[0-9a-f]{32}$/.test(row.session)||
      typeof row.digest!=='string'||!/^[0-9a-f]{64}$/.test(row.digest)||
      !Array.isArray(row.log)||row.log.length>2048||row.log.some(t=>!Number.isInteger(t)||t<0)||
      !Number.isInteger(row.count)||row.count<0||row.count>row.log.length||
      (!row.host&&row.count!==row.log.length))return
    return row
  }
  function showSaved(){
    const row=readSaved()
    if(!row){
      try{sessionStorage.removeItem(key)}catch{}
    }
    get('peerSaved').hidden=!row
    get('peerDemo').hidden=!!row
    if(row)get('peerSavedInfo').textContent=row.host?
      '发送端暂存 '+row.log.length+' 条定位，待确认 '+(row.log.length-row.count)+' 条。':
      '接收端暂存 '+row.count+' 条定位。恢复后请交换新码。'
  }
  function forget(){
    try{sessionStorage.removeItem(key)}catch{say('无法删除暂存，请检查浏览器存储设置')}
    keep.checked=false
    note.textContent=''
    showSaved()
  }
  function checkpoint(){
    if(!keep.checked)return
    if(!session){
      note.textContent='配对时开始暂存。只保存会话编号、示例摘要和定位进度，不保存连接码。'
      return
    }
    try{
      sessionStorage.setItem(key,JSON.stringify({version,host,session,digest,log,count:host?ack:accepted}))
      note.textContent='已暂存 '+log.length+' 条定位。刷新后需重新配对。取消勾选或切换行程会清除暂存。'
    }catch{
      forget()
      note.textContent='暂存失败，当前队列只在本页有效。请检查存储空间和权限。'
    }
  }
  keep.onchange=()=>keep.checked?checkpoint():forget()
  get('peerForget').onclick=forget
  showSaved()
  function controls(){
    get('peerStamp').disabled=get('peerRead').disabled=!!peer
    get('peerSend').disabled=!host||log.length>=2048
    get('peerOffer').textContent=host?'重新生成邀请':'生成邀请'
    get('peerAnswer').disabled=host&&ack<log.length
    get('peerAccept').disabled=!host||peer?.signalingState!=='have-local-offer'
    get('peerCopy').disabled=!output.value
    get('peerClose').disabled=!peer
  }
  function disconnect(){
    clearTimeout(retryTimer)
    clearTimeout(lossTimer)
    clearTimeout(connectTimer)
    retries=0
    const old=peer
    peer=wire=null
    old?.close()
    input.value=output.value=''
    controls()
  }
  function clear(){
    disconnect()
    resumed=false
    keep.checked=false
    note.textContent=''
    digest=session=''
    log=[]
    accepted=ack=0
    host=false
    connections=[]
    resends=0
    state.textContent=''
    get('peerReport').textContent=''
    get('peerControls').hidden=true
    delete state.dataset.ack
    delete state.dataset.received
    controls()
  }
  document.addEventListener('tripbuild',()=>{
    if(digest)forget()
    clear()
  })
  addEventListener('pagehide',clear)
  addEventListener('pageshow',()=>{if(!digest)showSaved()})
  document.addEventListener('freeze',()=>{
    if(peer)pause('页面已冻结，直连已断开')
  })
  addEventListener('offline',()=>{
    if(session)say('浏览器报告离线，定位队列保留。直连状态以回执为准。')
  })
  addEventListener('online',()=>{
    if(!session)return
    if(!peer)say(host?'已联网，请重新生成邀请。':'已联网，请使用对方的新邀请。')
    else if(host&&ack<log.length&&wire?.readyState==='open')flush()
    else if(wire?.readyState==='open')say('已联网 · 已'+(host?'确认 '+ack:'接收 '+accepted)+' 条定位')
  })
  async function fingerprint(samples){
    const round=n=>Math.round(n*1e6)
    const payload=samples.map(f=>[f.id,f.t,round(f.p.x),round(f.p.z),round(f.p.ang),
      round(f.v),round(f.energy),round(f.steer),f.gear,f.mode,f.actual,
      f.actors.map(a=>[a.id,round(a.x),round(a.pz),round(a.ang)])])
    return sha256(JSON.stringify(payload))
  }
  async function sha256(text){
    const bytes=new TextEncoder().encode(text)
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
  }
  // One snapshot per page, with no persistent identifier, IP address or signaling data.
  const launch={
    opened:new Date(performance.timeOrigin).toISOString(),
    offline:!navigator.onLine,
    standalone:matchMedia('(display-mode: standalone)').matches||navigator.standalone===true,
    viaWorker:performance.getEntriesByType('navigation')[0]?.workerStart>0
  }
  function checkFiles(fix){
    const worker=navigator.serviceWorker?.controller
    if(fix&&!navigator.onLine)throw Error('当前离线，请联网后再修复')
    if(!worker)throw Error('请联网等待离线资源就绪后刷新')
    return new Promise((resolve,reject)=>{
      const {port1,port2}=new MessageChannel()
      const timer=setTimeout(()=>{
        port1.close()
        reject(Error('检查超时，请联网更新后刷新'))
      },fix?90000:15000)
      port1.onmessage=({data})=>{
        clearTimeout(timer)
        port1.close()
        if(data.error||data.version!==version||worker!==navigator.serviceWorker.controller)
          reject(Error(data.error||'版本已变化，请刷新后重新检查'))
        else resolve(data)
      }
      worker.postMessage(fix?{action:'drive-repair',version}:'drive-audit',[port2])
    })
  }
  async function inspect(save,fix=false){
    const report=get('peerReport')
    get('peerRepair').disabled=get('peerCheck').disabled=get('peerSave').disabled=true
    report.textContent=fix?'正在核对并补齐本版文件…':'正在逐项检查离线文件…'
    const record={version,launch}
    try{
      try{record.cache=await checkFiles(fix)}
      catch(e){record.cache={error:e.message}}
      const job=tripReady
      if(!await job||job!==tripReady)throw Error('行程已切换，请在预演完成后重试')
      record.checked=new Date().toISOString()
      record.engine=get('runTag').dataset.engine
      if(digest){
        record.example={digest,ticks:frames.length-1}
        if(session){
          record.sync={resumed,role:host?'sender':'receiver',connections:structuredClone(connections),
            commands:[...log],confirmed:host?ack:accepted,resends}
          record.sync.pair=await sha256(session)
        }
      }
      report.textContent=[
        record.cache.error||record.cache.files+' 项离线文件校验通过',
        fix&&!record.cache.error?'已修复 '+record.cache.restored+' 项':'',
        launch.offline?'打开时离线':'打开时联网',
        launch.standalone?'独立窗口':'浏览器窗口',
        launch.viaWorker?'经服务线程启动':'未检测到服务线程启动',
        record.sync?'连接 '+record.sync.connections.length+' 次，已'+(record.sync.role==='sender'?'确认':'接收')+' '+record.sync.confirmed+' / '+record.sync.commands.length+' 条定位':''
      ].filter(Boolean).join(' · ')
      if(save){
        const link=document.createElement('a')
        link.href=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}))
        link.download='止线本机记录-'+record.checked.replaceAll(':','-')+'.json'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),1000)
      }
    }catch(e){report.textContent='检查未完成 · '+e.message}
    finally{get('peerRepair').disabled=get('peerCheck').disabled=get('peerSave').disabled=false}
  }
  get('peerRepair').onclick=()=>inspect(false,true)
  get('peerCheck').onclick=()=>inspect(false)
  get('peerSave').onclick=()=>inspect(true)
  function bind(id,action){
    get(id).onclick=async()=>{
      try{await action()}
      catch(e){say('未完成 · '+e.message)}
      finally{controls()}
    }
  }
  bind('peerDemo',()=>startDemo())
  bind('peerResume',async()=>{
    const row=readSaved()
    if(!row){forget();throw Error('暂存已过期或损坏，请重新开始')}
    await startDemo(row)
  })
  async function startDemo(row){
    if(!crypto.subtle)throw Error('需要通过安全页面打开示例')
    const route=Routes.offline([121.46,31.23],[121.47,31.225])
    const config={seed:20261212,comfort:2,trip:'auto',period:'rush',weather:'soft',body:'sedan',
      drive:'front',power:'ev',energy:'normal',sensor:'fusion',motion:'path',meeting:'legacy'}
    for(const k of Object.keys(fields))get(k).value=config[k]
    get('comfort').value=config.comfort
    get('replayCache').value='full'
    const job=activateRoute(route,0,false,config.seed,0,{play:false})
    say('正在独立复算上海示例…')
    if(!await job||job!==tripReady)return
    const samples=frames,hash=await fingerprint(samples)
    if(samples!==frames||job!==tripReady)return
    if(row&&(row.digest!==hash||row.log.some(t=>t>=samples.length))){
      forget()
      throw Error('暂存与本次复算不符，已清除。请重新开始')
    }
    if(row&&!get('peerSaved').hidden){
      session=row.session
      host=row.host
      log=row.log
      if(host)ack=row.count
      else accepted=row.count
      jump(log.at(-1)??0)
      resumed=keep.checked=true
      get('peerSaved').hidden=true
      get('peerDemo').hidden=false
    }
    digest=hash
    get('peerControls').hidden=false
    if(resumed){
      checkpoint()
      say(host?'已恢复发送队列 · 待确认 '+(log.length-ack)+' 条，请重新生成邀请。':
        '已恢复接收记录 · 请使用新邀请继续。')
    }else say('示例已就绪 · '+(samples.length-1)+' 步 · '+digest.slice(0,12))
  }
  function pause(reason){
    disconnect()
    say(reason+(host?' · 待确认 '+(log.length-ack)+' 条。请重新生成邀请。':' · 请粘贴发送端的新邀请。')+'也可使用离线定位码。')
  }
  function flush(retry=false){
    if(!host)return
    if(wire?.readyState!=='open'){
      say('已确认 '+ack+' / '+log.length+' 条定位 · 等待重连')
      return
    }
    clearTimeout(retryTimer)
    if(!retry)retries=0
    try{wire.send(JSON.stringify({version,session,digest,ticks:log}))}
    catch{return pause('发送中断')}
    say('已确认 '+ack+' / '+log.length+' 条定位'+(retry?' · 正在重试 '+retries+' / 3':' · 等待回执'))
    const current=wire
    retryTimer=setTimeout(()=>{
      if(wire!==current)return
      if(retries>=3)return pause('确认超时')
      retries++
      resends++
      flush(true)
    },2000)
  }
  function attach(pc,channel){
    if(pc!==peer||channel.label!=='drive-sync-v1'||wire){channel.close();return}
    wire=channel
    let confirmed=false
    function confirm(count){
      if(!confirmed){
        connections.push({first:count,at:new Date().toISOString()})
        confirmed=true
      }
      connections.at(-1).last=count
    }
    channel.onopen=()=>{
      if(wire!==channel)return
      clearTimeout(connectTimer)
      if(host)flush()
      else say('已连接，核对示例摘要…')
    }
    channel.onclose=channel.onerror=()=>{
      if(wire===channel)pause('连接已断开')
    }
    channel.onmessage=({data})=>{
      if(wire!==channel)return
      try{
        if(typeof data!=='string'||data.length>16000)throw Error('无效消息')
        const m=JSON.parse(data)
        if(m.version!==version||m.digest!==digest)throw Error('版本或轨迹摘要不同')
        if(m.session!==session)throw Error('会话不同')
        if(host){
          if(!Number.isInteger(m.ack)||m.ack<ack||m.ack>log.length||m.tick!==(log[m.ack-1]??0))
            throw Error('确认序号或位置异常')
          ack=m.ack
          if(ack===log.length)clearTimeout(retryTimer)
          confirm(ack)
          checkpoint()
          controls()
          state.dataset.ack=ack
          say('已连接 · 已确认 '+ack+' / '+log.length+' 条定位 · 第 '+m.tick+' 步')
        }else{
          const ticks=m.ticks
          if(!Array.isArray(ticks)||ticks.length>2048||ticks.length<accepted||
            ticks.some((t,i)=>!Number.isInteger(t)||t<0||t>=frames.length||(i<accepted&&log[i]!==t)))
            throw Error('定位历史异常')
          // Apply only the unseen suffix. Rendering the final cursor avoids a burst of paints.
          const changed=!confirmed||accepted<ticks.length
          for(;accepted<ticks.length;accepted++)playback.seek(ticks[accepted])
          log=ticks
          // A duplicate means the receipt may have been lost. Don't rewind local playback.
          if(changed)jump(log.at(-1)??0)
          confirm(accepted)
          checkpoint()
          state.dataset.received=accepted
          say('已同步 '+accepted+' 条定位 · 第 '+(log.at(-1)??0)+' 步')
          channel.send(JSON.stringify({version,digest,session,ack:accepted,tick:log.at(-1)??0}))
        }
      }catch(e){disconnect();say('同步已暂停 · '+e.message)}
    }
  }
  function readCode(type){
    let value
    try{value=JSON.parse(input.value)}catch{}
    if(!value||value.version!==version||value.digest!==digest||value.type!==type||
      typeof value.attempt!=='string'||!/^[a-f0-9]{32}$/.test(value.attempt)||
      typeof value.sdp!=='string'||typeof value.session!=='string'||!/^[a-f0-9]{32}$/.test(value.session))
      throw Error('检查连接码、示例摘要和版本')
    return value
  }
  function watchConnection(pc){
    clearTimeout(connectTimer)
    connectTimer=setTimeout(()=>{
      if(pc!==peer||wire?.readyState==='open')return
      if(host)pause('等待直连超时，请核对局域网')
      else say('仍在等待发送端接入应答。若对方已超时，请交换新码。')
    },20000)
  }
  function create(sender,id,nonce){
    if(!globalThis.RTCPeerConnection)throw Error('浏览器不支持直连，请使用离线定位码')
    disconnect()
    if(session!==id||host!==sender){
      resumed=false
      session=id;log=[];ack=accepted=resends=0
      connections=[]
      delete state.dataset.ack
      delete state.dataset.received
    }
    attempt=nonce
    host=sender
    checkpoint()
    const pc=peer=new RTCPeerConnection({iceServers:[]})
    pc.onconnectionstatechange=()=>{
      if(pc!==peer)return
      clearTimeout(lossTimer)
      if(pc.connectionState==='failed')return pause('直连失败，请核对局域网')
      if(pc.connectionState==='disconnected'){
        say('连接暂时中断 · 等待网络恢复')
        lossTimer=setTimeout(()=>{
          if(pc===peer&&pc.connectionState==='disconnected')pause('网络持续中断')
        },8000)
      }else if(pc.connectionState==='connected'&&wire?.readyState==='open'){
        if(host)flush()
        else say('直连已恢复 · 已同步 '+accepted+' 条定位')
      }
    }
    if(sender)attach(pc,pc.createDataChannel('drive-sync-v1'))
    else pc.ondatachannel=e=>attach(pc,e.channel)
    return pc
  }
  async function publish(pc,description){
    if(pc!==peer)return
    await pc.setLocalDescription(description)
    if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
      const timer=setTimeout(resolve,5000)
      pc.onicegatheringstatechange=()=>{
        if(pc.iceGatheringState==='complete'){clearTimeout(timer);resolve()}
      }
    })
    if(pc!==peer)return
    const {type,sdp}=pc.localDescription
    output.value=JSON.stringify({version,session,attempt,digest,type,sdp})
    if(type==='answer')watchConnection(pc)
    say(type==='offer'?'请把邀请交给接收端，再粘贴对方的应答。':'请把应答交回发送端。')
  }
  bind('peerStamp',()=>{
    jump(playback.tick)
    output.value=JSON.stringify({version,digest,tick:playback.tick,type:'position'})
    say('离线定位码已就绪 · 第 '+playback.tick+' 步')
  })
  bind('peerRead',()=>{
    let code
    try{code=JSON.parse(input.value)}catch{}
    if(code?.type!=='position'||code.version!==version||code.digest!==digest||
      !Number.isInteger(code.tick)||code.tick<0||code.tick>=frames.length)
      throw Error('定位码版本、摘要或帧号不匹配')
    jump(code.tick)
    say('已离线定位 · 第 '+playback.tick+' 步')
  })
  bind('peerOffer',async()=>{
    const pc=create(true,host?session:randomId(),randomId())
    await publish(pc,await pc.createOffer())
  })
  bind('peerAnswer',async()=>{
    const code=readCode('offer'),pc=create(false,code.session,code.attempt)
    await pc.setRemoteDescription(code)
    if(pc===peer)await publish(pc,await pc.createAnswer())
  })
  bind('peerAccept',async()=>{
    const code=readCode('answer')
    if(!host||code.session!==session)throw Error('应答与邀请不匹配')
    if(code.attempt!==attempt)throw Error('应答已过期，请使用本次邀请的应答')
    const pc=peer
    await pc.setRemoteDescription(code)
    if(pc!==peer)return
    watchConnection(pc)
    say('正在直连 · 等待对方确认')
    input.value=output.value=''
  })
  bind('peerSend',()=>{
    if(!host||!digest||log.length>=2048)throw Error('请重新载入示例')
    jump(playback.tick)
    log.push(playback.tick)
    checkpoint()
    flush()
  })
  bind('peerClose',()=>pause('已断开'))
  bind('peerCopy',async()=>{
    output.select()
    try{await navigator.clipboard.writeText(output.value);say('已复制本机连接码')}
    catch{say('请手动复制选中的连接码')}
  })
  controls()
})()
