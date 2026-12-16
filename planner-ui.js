(() => {
  const dialog=$('planner');
  let map,tiles,imagery,drawing,overview,markers,path,selection,preview,picking='start',request=0;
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
    for(const layer of [tiles,imagery,drawing,overview])layer.remove();
    if($('satellite').checked)imagery.addTo(map);
    else if(online)tiles.addTo(map);
    else {overview.addTo(map);drawing.addTo(map)}
    markers.eachLayer(m=>m.bringToFront());path?.bringToFront();
  }
  function open(){
    dialog.showModal();
    if(!map){
      map=L.map('geoMap',{preferCanvas:true,zoomControl:true}).setView([31.227,121.4665],15);
      tiles=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap contributors'});
      imagery=L.tileLayer(RouteImagery.url,{maxZoom:19,attribution:RouteImagery.credit});
      imagery.on('tileerror',()=>{if(dialog.open && map.hasLayer(imagery))message('部分影像未载入，可取消勾选卫星影像查看街图。')});
      $('satellite').onchange=layers;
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
    $('satellite').checked=!!N.route.imagery;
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
    dialog.close();activateRoute({...preview,imagery:$('satellite').checked});
  };
  for(const button of document.querySelectorAll('#seatModes button')){
    button.onclick=()=>{
      const right=button.id==='lookRight';
      $('world').dataset.look=right?'right':'';
      $('cab').classList.toggle('lookRight',right);
      selectView(document.querySelector('[data-view="driver"]'));
    };
  }
  const log=$('projectLog'),date=$('journalDate'),topic=$('journalTopic'),entries=$('journalEntries');
  const prev=$('journalPrev'),next=$('journalNext');
  const days=new Map();
  for(const entry of projectJournal){
    if(!days.has(entry.date))days.set(entry.date,[]);
    const groups=days.get(entry.date);
    // Keep a day boundary even when the first entry continues yesterday’s work.
    const launch=/^继续[。！!]*$/.test(entry.command.trim());
    if(launch&&groups.length)groups.at(-1).items.push(entry);
    else groups.push({launch,items:[entry]});
  }
  for(const day of [...days.keys()].sort())date.add(new Option(day,day));

  function add(parent,tag,text){
    const el=document.createElement(tag);
    el.textContent=text;
    parent.append(el);
    return el;
  }
  function addResult(block,item){
    add(block,'b','处理与功能变化');
    add(block,'p',item.changes);
    add(block,'b','潜在升级需求');
    add(block,'p',item.next);
  }
  function showRecord(){
    const {launch,items}=days.get(date.value)[topic.selectedIndex];
    prev.disabled=date.selectedIndex===0&&topic.selectedIndex===0;
    next.disabled=date.selectedIndex===date.length-1&&topic.selectedIndex===topic.length-1;
    entries.replaceChildren();
    if(!launch){
      add(entries,'b','原始命令');
      add(entries,'p',items[0].command);
      add(entries,'b','需求理解');
      add(entries,'p',items[0].request);
      addResult(entries,items[0]);
    }
    const followups=launch?items:items.slice(1);
    if(!followups.length)return;
    const parent=launch?entries:add(entries,'details','');
    if(!launch)add(parent,'summary','后续进展 · '+followups.length+' 次');
    add(parent,'b','原始命令 · '+followups.length+' 次');
    add(parent,'p',[...new Set(followups.map(item=>item.command))].join('、'));
    for(const [i,item] of followups.entries()){
      const block=add(parent,'details','');
      add(block,'summary','第 '+(i+1)+' 次 · '+item.request);
      block.open=i===0;
      addResult(block,item);
    }
  }
  function showDay(last=false){
    topic.replaceChildren();
    const groups=days.get(date.value);
    for(const [i,{launch,items}] of groups.entries()){
      const title=launch?'接续进度 · '+items[0].request:items[0].command;
      topic.add(new Option((i+1)+' / '+groups.length+'　'+title.replace(/\s+/g,' ').slice(0,36),i));
    }
    topic.selectedIndex=last?groups.length-1:0;
    showRecord();
  }
  function moveRecord(delta){
    const index=topic.selectedIndex+delta;
    if(index<0||index>=topic.length){
      date.selectedIndex+=delta;
      showDay(delta<0);
    }else{
      topic.selectedIndex=index;
      showRecord();
    }
  }
  date.onchange=()=>showDay();
  topic.onchange=showRecord;
  prev.onclick=()=>moveRecord(-1);
  next.onclick=()=>moveRecord(1);
  log.open=false;
  window.addEventListener('pageshow',()=>{log.open=false});
  log.addEventListener('toggle',()=>{
    entries.replaceChildren();
    if(log.open&&days.size){
      date.selectedIndex=0;
      showDay();
      // Keep the summary under the finger. Native page scrolling owns the expansion.
    }
  });
})();
if('serviceWorker' in navigator&&location.protocol!=='file:')navigator.serviceWorker.register('offline-worker.js').catch(()=>{});
