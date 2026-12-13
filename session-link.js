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
  const version='drive-mainland-20261213-30'
  let peer,wire,host=false,session='',digest='',log=[],accepted=0,ack=0
  function controls(){
    get('peerStamp').disabled=get('peerRead').disabled=!!peer
    get('peerSend').disabled=!host
    get('peerAccept').disabled=!host||peer?.signalingState!=='have-local-offer'
    get('peerCopy').disabled=!output.value
    get('peerClose').disabled=!peer
  }
  function disconnect(){
    const old=peer
    peer=wire=null
    old?.close()
    input.value=output.value=''
    controls()
  }
  function clear(){
    disconnect()
    digest=session=''
    log=[]
    accepted=ack=0
    host=false
    state.textContent=''
    get('peerControls').hidden=true
    delete state.dataset.ack
    delete state.dataset.received
  }
  document.addEventListener('tripbuild',clear)
  addEventListener('pagehide',clear)
  async function fingerprint(samples){
    const round=n=>Math.round(n*1e6)
    const payload=samples.map(f=>[f.id,f.t,round(f.p.x),round(f.p.z),round(f.p.ang),
      round(f.v),round(f.energy),round(f.steer),f.gear,f.mode,f.actual,
      f.actors.map(a=>[a.id,round(a.x),round(a.pz),round(a.ang)])])
    const bytes=new TextEncoder().encode(JSON.stringify(payload))
    const hash=await crypto.subtle.digest('SHA-256',bytes)
    return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
  }
  function bind(id,action){
    get(id).onclick=async()=>{
      try{await action()}
      catch(e){say('未完成 · '+e.message)}
      finally{controls()}
    }
  }
  bind('peerDemo',async()=>{
    if(!crypto.subtle)throw Error('需要通过安全页面打开示例')
    const route=Routes.offline([121.46,31.23],[121.47,31.225])
    const config={seed:20261212,comfort:2,trip:'auto',period:'rush',weather:'soft',body:'sedan',
      drive:'front',power:'ev',energy:'normal',sensor:'fusion',motion:'path',meeting:'legacy'}
    for(const k of Object.keys(fields))get(k).value=config[k]
    get('comfort').value=config.comfort
    get('replayCache').value='full'
    const job=activateRoute(route,0,false,config.seed,0,{play:false})
    say('正在独立复算上海示例…')
    if(!await job)return
    const samples=frames,hash=await fingerprint(samples)
    if(samples!==frames)return
    digest=hash
    get('peerControls').hidden=false
    say('示例已就绪 · '+(samples.length-1)+' 步 · '+digest.slice(0,12))
  })
  function flush(){
    if(wire?.readyState==='open'&&host)
      wire.send(JSON.stringify({version,session,digest,ticks:log}))
    say('已确认 '+ack+' / '+log.length+' 条定位'+(wire?.readyState==='open'?'':' · 等待重连'))
  }
  function attach(pc,channel){
    if(pc!==peer||channel.label!=='drive-sync-v1'||wire){channel.close();return}
    wire=channel
    channel.onopen=()=>{
      if(wire!==channel)return
      if(host)flush()
      else say('已连接，核对示例摘要…')
    }
    channel.onclose=()=>{
      if(wire!==channel)return
      disconnect()
      say('连接已断开，可重新交换连接码')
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
          state.dataset.ack=ack
          say('已连接 · 已确认 '+ack+' / '+log.length+' 条定位 · 第 '+m.tick+' 步')
        }else{
          const ticks=m.ticks
          if(!Array.isArray(ticks)||ticks.length>2048||ticks.length<accepted||
            ticks.some((t,i)=>!Number.isInteger(t)||t<0||t>=frames.length||(i<accepted&&log[i]!==t)))
            throw Error('定位历史异常')
          // Apply only the unseen suffix. Rendering the final cursor avoids a burst of paints.
          for(;accepted<ticks.length;accepted++)playback.seek(ticks[accepted])
          log=ticks
          jump(log.at(-1)??0)
          state.dataset.received=accepted
          say('已同步 '+accepted+' 条定位 · 第 '+playback.tick+' 步')
          channel.send(JSON.stringify({version,digest,session,ack:accepted,tick:playback.tick}))
        }
      }catch(e){disconnect();say('同步已暂停 · '+e.message)}
    }
  }
  function readCode(type){
    let value
    try{value=JSON.parse(input.value)}catch{}
    if(!value||value.version!==version||value.digest!==digest||value.type!==type||
      typeof value.sdp!=='string'||typeof value.session!=='string'||!/^[a-f0-9]{32}$/.test(value.session))
      throw Error('检查连接码、示例摘要和版本')
    return value
  }
  function create(sender,id){
    disconnect()
    if(session!==id||host!==sender){
      session=id;log=[];ack=accepted=0
      delete state.dataset.ack
      delete state.dataset.received
    }
    host=sender
    if(!globalThis.RTCPeerConnection)throw Error('浏览器不支持直连，请使用离线定位码')
    const pc=peer=new RTCPeerConnection({iceServers:[]})
    setTimeout(()=>{
      if(pc===peer&&pc.remoteDescription&&wire?.readyState!=='open')
        say('仍未连通。请核对局域网，或断开后改用离线定位码。')
    },20000)
    pc.onconnectionstatechange=()=>{
      if(pc===peer&&pc.connectionState==='failed'){
        disconnect()
        say('连接失败，请在同一局域网内重新交换连接码')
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
    output.value=JSON.stringify({version,session,digest,type,sdp})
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
    const pc=create(true,host?session:crypto.randomUUID().replaceAll('-',''))
    await publish(pc,await pc.createOffer())
  })
  bind('peerAnswer',async()=>{
    const code=readCode('offer'),pc=create(false,code.session)
    await pc.setRemoteDescription(code)
    if(pc===peer)await publish(pc,await pc.createAnswer())
  })
  bind('peerAccept',async()=>{
    const code=readCode('answer')
    if(!host||code.session!==session)throw Error('应答与邀请不匹配')
    await peer.setRemoteDescription(code)
    input.value=output.value=''
  })
  bind('peerSend',()=>{
    if(!host||!digest||log.length>=2048)throw Error('请重新载入示例')
    jump(playback.tick)
    log.push(playback.tick)
    flush()
  })
  bind('peerClose',()=>{disconnect();say('已断开。再次生成邀请可恢复本次会话。')})
  bind('peerCopy',async()=>{
    output.select()
    try{await navigator.clipboard.writeText(output.value);say('已复制本机连接码')}
    catch{say('请手动复制选中的连接码')}
  })
  controls()
})()
