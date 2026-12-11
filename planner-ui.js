(() => {
  const dialog=$('planner');
  let map,tiles,drawing,overview,markers,path,selection,preview,picking='start',request=0;
  let pins={start:N.route.start,end:N.route.end};
  const latLng=([lon,lat])=>[lat,lon];
  const routeLine=r=>r.steps.flatMap(s=>s.coords.map(latLng));
  const message=t=>$('routeStatus').textContent=t;
  function mode(key){
    picking=key;$('pickA').setAttribute('aria-pressed',key==='start');$('pickB').setAttribute('aria-pressed',key==='end');
  }
  function paint(){
    markers.clearLayers();
    for(const [k,p] of Object.entries(pins)){
      const label=k==='start'?'起':'终',color=k==='start'?'#167f6e':'#bd603d';
      L.circleMarker(latLng(p),{radius:7,color:'white',weight:3,fillColor:color,fillOpacity:1}).bindTooltip(label,{permanent:true,direction:'top'}).addTo(markers);
      $(k==='start'?'originLabel':'destLabel').textContent=label+'　'+p.map(v=>v.toFixed(5)).join(', ');
    }
    if(path)path.remove();
    if(preview)path=L.polyline(routeLine(preview),{color:'#087d91',weight:5}).addTo(map);
    $('applyRoute').disabled=!preview;
  }
  function invalidate(){request++;preview=null;paint();message('选好两点后计算路线。')}
  function layers(){
    const online=$('provider').value==='online';
    if(online){tiles.addTo(map);drawing.remove();overview.remove()}else{tiles.remove();overview.addTo(map);drawing.addTo(map);map.fitBounds([[31.218,121.454],[31.236,121.479]])}
  }
  function open(){
    dialog.showModal();
    if(!map){
      map=L.map('geoMap',{preferCanvas:true,zoomControl:true}).setView([31.227,121.4665],15);
      tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
      tiles.on('tileerror',()=>{if(dialog.open&&$('provider').value==='online')message('部分联网底图未载入。可重试或切换上海离线街图。')});
      overview=L.layerGroup();
      L.polyline(MainlandRoads.map(([,pts])=>pts.map(latLng)),{color:'#a7b7a5',weight:1.2,interactive:false,smoothFactor:2}).addTo(overview);
      for(const [name,lon,lat] of [['北京',116.4,39.9],['上海',121.47,31.23],['广州',113.26,23.13],['成都',104.07,30.67],['武汉',114.3,30.6],['西安',108.94,34.34],['昆明',102.83,24.88],['乌鲁木齐',87.62,43.83],['哈尔滨',126.53,45.8],['兰州',103.83,36.06],['拉萨',91.14,29.65]])
        L.circleMarker([lat,lon],{radius:2,color:'#49765f'}).bindTooltip(name,{permanent:true}).addTo(overview);
      $('countryView').onclick=()=>map.fitBounds([[18.2,73.5],[53.5,135]]);
      drawing=L.layerGroup();markers=L.layerGroup().addTo(map);
      for(const [type,name,width,,points] of ShanghaiData.roads){
        const pedestrian=['cycleway','footway','path','pedestrian'].includes(type);
        const line=L.polyline(points.map(p=>latLng(Routes.geo(p))),{color:pedestrian?'#c7d2c1':'#fcfaf2',weight:pedestrian?1:Math.max(2,Math.min(6,width*.5)),interactive:!!name});
        if(name){const label=document.createElement('span');label.textContent=name;line.bindTooltip(label)}line.addTo(drawing);
      }
      map.on('click',e=>{
        pins[picking]=[e.latlng.lng,e.latlng.lat];mode(picking==='start'?'end':'start');invalidate();
      });
      $('provider').onchange=()=>{layers();invalidate()};
      $('fitTrip').onclick=()=>map.fitBounds(preview?routeLine(preview):Object.values(pins).map(latLng),{padding:[25,25],maxZoom:17});
    }
    $('provider').value=N.route.source.includes('联网')?'online':'offline';
    layers();pins={start:N.route.start,end:N.route.end};preview=N.route;mode('start');paint();
    message('点击地图设置起点和终点。离线街图 © OpenStreetMap contributors，干线概图来自 Natural Earth。');
    requestAnimationFrame(()=>{map.invalidateSize();$('fitTrip').click()});
  }
  $('planTrip').onclick=open;$('closePlanner').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{request++});
  $('pickA').onclick=()=>mode('start');$('pickB').onclick=()=>mode('end');
  $('calculate').onclick=async()=>{
    const seq=++request;preview=null;paint();message('正在规划道路路线…');
    try{
      if($('provider').value==='offline')selection=Routes.offline(pins.start,pins.end,learned[group(cfg())]||{});
      else{
        const coords=[pins.start,pins.end].map(p=>p.map(n=>n.toFixed(6)).join(',')).join(';');
        const r=await fetch('https://router.project-osrm.org/route/v1/driving/'+coords+'?geometries=geojson&overview=full&steps=true',{signal:AbortSignal.timeout(18000)});
        const data=await r.json();if(seq!==request)return;
        if(!r.ok||data.code!=='Ok')throw Error('联网服务未找到可驾驶路线，请移动端点重试。');
        const steps=data.routes[0].legs[0].steps.filter(s=>s.distance>.1&&s.geometry.coordinates.length>1).map(s=>({name:s.name||'道路连接段',coords:s.geometry.coordinates}));
        if(!steps.length)throw Error('两点过近，请重新选点。');
        selection={...pins,source:'OSRM 联网路线',steps,distance:data.routes[0].distance};
      }
      if(seq!==request)return;
      preview=selection;paint();$('fitTrip').click();message(preview.steps[0].name+' → '+preview.steps.at(-1).name+(preview.snaps?'　·　选点距道路 '+preview.snaps.map(d=>d<1000?Math.round(d)+' m':(d/1000).toFixed(1)+' km').join(' / '):'　·　按道路吸附端点'));
    }catch(e){if(seq===request)message(e.message.includes('fetch')||e.name==='TimeoutError'?'联网路由暂不可用。可重试，或在上海离线覆盖区选点。':e.message)}
  };
  $('applyRoute').onclick=()=>{
    if(!preview)return;
    dialog.close();activateRoute(preview);
  };
  $('lookRight').onclick=()=>{
    const cv=$('world'),on=cv.dataset.look!=='right';
    cv.dataset.look=on?'right':'';document.querySelector('[data-view="driver"]').click();
    $('lookRight').textContent=on?'看正前方':'看副驾';$('cab').classList.toggle('lookRight',on);draw();
  };
  const log=$('projectLog');log.open=false;
  window.addEventListener('pageshow',()=>{log.open=false});
  let journalKey=null;
  const bytes=b64=>Uint8Array.from(atob(b64.trim()),c=>c.charCodeAt(0));
  async function showJournal(){
    const el=$('journalEntries');el.replaceChildren();if(!log.open)return;
    if(!journalKey){
      const label=document.createElement('label'),input=document.createElement('input');
      label.textContent='选择本机日志钥匙　';input.type='file';input.accept='.txt,text/plain';label.append(input);el.append(label);
      input.onchange=async()=>{
        try{journalKey=await crypto.subtle.importKey('raw',bytes(await input.files[0].text()),'AES-GCM',false,['decrypt']);await showJournal()}
        catch{journalKey=null;input.value='';label.append(' 无法读取此钥匙')}
      };return;
    }
    let projectJournal;
    try{
      const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes(sealedJournal.nonce)},journalKey,bytes(sealedJournal.payload));
      projectJournal=JSON.parse(new TextDecoder().decode(data));
    }catch{journalKey=null;await showJournal();if(log.open)el.append(' 钥匙不匹配');return}
    if(!log.open)return;
    for(const entry of projectJournal){
      const h=document.createElement('h3');h.textContent=entry.date;el.append(h);
      for(const [key,label] of [['command','原始命令'],['request','需求理解'],['changes','处理与功能变化'],['next','潜在升级需求']]){
        const b=document.createElement('b'),p=document.createElement('p');b.textContent=label;p.textContent=entry[key];el.append(b,p);
      }
    }
  }
  log.addEventListener('toggle',showJournal);
})();
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('offline-worker.js').catch(()=>{});
