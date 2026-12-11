const $=id=>document.getElementById(id),N=Network,Tp=Trip;
const fields={
 start:['出发地',{garage:'小区地下车位',school:'学校路口',round:'青禾环岛',osm0:'柏林 · 米特区'}],dest:['目的地',{auto:'到场目的地择优',lot:'村口停车场',market:'集市停车场'}],
 trip:['路况重点',{auto:'随机组合',rescue:'警笛识别与让行',crosswalk:'绿灯横道行人',right:'右转骑手',shops:'店前混行',cutin:'邻车并入',slope:'坡道施工导改',school:'放学高峰＋灯态滞后',closure:'积水封路＋无灯会车',jam:'城区拥堵＋重规划',tidal:'潮汐车道反向',animals:'乡道大动物',late:'信号迟报越线回放'}],
 period:['出发时段',{rush:'上学高峰',day:'日间平峰',late:'夜间'}],weather:['环境强度',Object.fromEntries(Object.entries(Tp.climates).map(([k,v])=>[k,v[0]]))],
 body:['车身',{sedan:'轿车',suv:'SUV'}],drive:['驱动',{front:'前驱',rear:'后驱',all:'四驱'}],
 power:['动力',{ev:'纯电',fuel:'燃油'}],energy:['初始余量',{normal:'充足 · 74%',low:'偏低 · 8.2%'}],
 sensor:['感知方案',{fusion:'双目视觉＋模拟激光',camera:'纯双目视觉'}],route:['路线偏好',{fast:'预计用时最短',rural:'优先乡间路'}],
 stop:['中途停留',{none:'直接到达',meal:'餐厅用餐',brief:'临时靠边停'}],bay:['选位偏好',{auto:'到场选择 / 超时自动',A:'A 位 · 步行最近',B:'B 位 · 宽车位',C:'C 位 · 靠近出口'}]
};
const controls=$('settings');
for(const [id,[label,choices]] of Object.entries(fields)){const l=document.createElement('label');l.textContent=label;const sel=document.createElement('select');sel.id=id;
 for(const [value,name] of Object.entries(choices))sel.add(new Option(name,value));sel.value=Tp.defaults[id];l.append(sel);controls.append(l)}
let scene;try{scene=makeAtlasWorld($('world'))}catch(err){$('err').hidden=false;console.error(err)}
let frames=[],events=[],run,idx=0,playing=false,raf=0,last=0,carry=0,view='chase',reconstruct=false,eventRows=[],learned={};
try{learned=JSON.parse(localStorage.getItem('atlasTravelCosts')||'{}')||{}}catch{}
function shuffleSeed(){$('seed').value=crypto.getRandomValues(new Uint32Array(1))[0]||1}
shuffleSeed();
let activeCosts={};
const cfg=()=>{const o=Object.fromEntries(Object.keys(fields).map(k=>[k,$(k).value]));o.seed=Math.min(4294967295,Math.max(1,Number($('seed').value)>>>0));if(o.start==='osm0')o.dest=N.roads.at(-1).b;return o};
const group=c=>c.weather+'-'+c.period;
const time=t=>Math.floor(t/60)+':'+Math.floor(t%60).toString().padStart(2,'0');
function snapshot(s){const e=N.byId[s.id],a=N.sample(e,s.d-1),b=N.sample(e,s.d+1);const pitch=Math.atan2(b.h-a.h,Math.hypot(b.x-a.x,b.z-a.z));return {pitch,d:s.d,steer:s.steer||0,accel:s.accel||0,siren:s.siren,t:s.t,id:s.id,p:Tp.pose(s),slope:s.encounters.slope,cfg:{...s.cfg},path:s.path,ban:[...s.ban],mode:s.mode,reason:s.reason,actual:s.actual||'—',cloud:s.cloud||'—',gear:s.gear,v:s.v,km:s.km,energy:s.energy,equip:s.equip||[],lamp:s.lamp,feedback:s.feedback,brake:s.brake,marking:s.marking,surface:s.surface||'干燥铺装',viewRange:s.viewRange||80,light:s.light,gate:s.gate??1,tracks:s.tracks,actors:s.actors,rules:s.rules,dock:s.dock?{...s.dock}:null,available:s.available||[],done:s.done}}
function pause(){playing=false;cancelAnimationFrame(raf);carry=0}
function build(replayCosts=null){
 pause();const c=cfg();for(const o of $('dest').options)o.textContent=fields.dest[1][o.value];$('dest').disabled=c.start==='osm0';$('dest').options[$('dest').selectedIndex].textContent=c.start==='osm0'?'米特区 · 路线终点':fields.dest[1][c.dest];activeCosts=replayCosts||learned[group(c)]||{};run=Tp.create(c,activeCosts);frames=[snapshot(run)];
 while(!run.done&&run.t<1500){Tp.step(run);frames.push(snapshot(run))}
 idx=0;$('parkJump').disabled=!run.dock;events=run.events;$('result').replaceChildren();$('scrub').max=frames.length-1;$('events').replaceChildren();$('chapters').replaceChildren();
 refreshJournal();
 $('memory').textContent=Object.keys(learned[group(c)]||{}).length+' 条同类路段有历史样本';
 draw();
}
function refreshJournal(){
 $('events').replaceChildren();$('chapters').replaceChildren();
 eventRows=events.map(e=>{const button=document.createElement('button');button.innerHTML='<time>'+time(e.t)+'</time><b>'+e.who+'</b><span></span>';button.lastChild.textContent=e.msg;button.onclick=()=>jump(Math.round(e.t/Tp.dt));$('events').append(button);
 if(e.who!=='控制'||/让行|超车|检查|现场灯态|动物|涉水/.test(e.msg))$('chapters').add(new Option(time(e.t)+'　'+e.msg.slice(0,30),Math.round(e.t/Tp.dt)));return button});
}
function jump(i){pause();idx=Math.min(frames.length-1,Math.max(0,i));draw()}
let mapFactor=1,mapCenter=null,mapScale=1;
function map(s){
 const cv=$('map'),w=cv.clientWidth,h=cv.clientHeight,pr=Math.min(devicePixelRatio||1,2);
 if(cv.width!==Math.round(w*pr)||cv.height!==Math.round(h*pr)){cv.width=Math.round(w*pr);cv.height=Math.round(h*pr)}
 const g=cv.getContext('2d');g.setTransform(pr,0,0,pr,0,0);g.fillStyle='#daddd3';g.fillRect(0,0,w,h);
 const net=s.cfg.start==='osm0',roads=N.roads.filter(e=>e.id.startsWith('net')===net),pts=roads.flatMap(e=>e.pts);
 const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);const lo=Math.min(...xs),hi=Math.max(...xs),top=Math.min(...zs),bot=Math.max(...zs);
 const zoom=$('map').dataset.zoom==='near',scale=mapFactor*(zoom?Math.min(w,h)/215:Math.min((w-42)/(hi-lo||1),(h-60)/(bot-top||1)));mapScale=scale;
 const mx=mapCenter?.x??(zoom?s.p.x:(hi+lo)/2),mz=mapCenter?.z??(zoom?s.p.z:(top+bot)/2);cv.dataset.centerX=mx;cv.dataset.centerZ=mz;
 const pt=(x,z)=>[w/2+(x-mx)*scale,h/2+(z-mz)*scale];
 function line(pts,c,width){g.beginPath();pts.forEach(([x,z],i)=>i?g.lineTo(...pt(x,z)):g.moveTo(...pt(x,z)));g.strokeStyle=c;g.lineWidth=width;g.lineJoin='round';g.stroke()}
 // River, blocks, tracks and symbols stay in the same east/south projection.
 if(net)District.paint(g,scale,mx,mz,w,h);
 if(!net){line([[582,-218],[582,-104]],'#9ebfca',30*scale)}
 // Parcel outlines and road widths use the very same survey as the 3D view.
 for(const park of CityLayout.parks){const [x,y]=pt(park.x,park.z);g.fillStyle='#adbea0';g.fillRect(x-park.l*scale/2,y-park.w*scale/2,park.l*scale,park.w*scale);if(scale>.8){g.fillStyle='#b0c5ab';g.fillText(park.name,x,y)}}
 for(const lot of CityLayout.sites){
   const [px,py]=pt(lot.x,lot.z);
   if(px< -16||px>w+16||py< -16||py>h+16)continue;
   g.save();g.translate(px,py);g.rotate(lot.ang);g.fillStyle=lot.shop?'#c9c0ae':lot.rural?'#bdc5b6':'#c5c4bc';
   g.fillRect(-lot.l*scale/2,-lot.w*scale/2,lot.l*scale,lot.w*scale);g.restore();
 }
 for(const e of net?[]:roads){
   line(e.pts,'#b5b9b0',Math.max(3,(CityLayout.width(e)*2+1)*scale));
   line(e.pts,s.ban.includes(e.id)?'#e87960':'#f6f4ea',Math.max(1.5,CityLayout.width(e)*2*scale));
 }
 s.path.forEach(id=>line(N.byId[id].pts,'#307bd5',5));const trail=[];for(let i=0;i<=idx;i+=4)trail.push([frames[i].p.x,frames[i].p.z]);line(trail,'#53a88c',2.5);
 g.font='10px sans-serif';g.textAlign='center';for(const [id,[x,z,name]] of Object.entries(N.nodes)){
  if(net||id.startsWith('osm')!==net||(!zoom&&!net&&!['garage','round','toll','exit','village','lot','south'].includes(id)))continue;
  const [a,b]=pt(x,z);g.fillStyle='#384d50';g.fillRect(a-1.5,b-1.5,3,3);g.fillText(name,a,b+(id==='south'?14:-6))}
 if(net&&$('metro').getAttribute('aria-pressed')==='true'){
  g.save();g.setLineDash([5,3]);for(const track of MitteData.metro)line(track,'#9b669a',2.4);g.restore();
  for(const [a,b,name] of MitteData.pois){if(!name.startsWith('U '))continue;const [x,y]=pt(a,b);g.fillStyle='#65568b';g.fillRect(x-3,y-3,6,6)}
 }
 for(const q of StreetLife.signals){if((q.edge.type==='network')!==net)continue;const [x,y]=pt(q.p.x,q.p.z);g.beginPath();g.arc(x,y,3.2,0,2*Math.PI);g.fillStyle={红:'#c8443c',绿:'#408467',黄:'#cb903e'}[StreetLife.phase(s.t,q.offset).color];g.fill()}
 if(net)District.labels(g,pt,w,h,scale);
 for(const a of s.actors){const [x,y]=pt(a.x,a.pz);g.beginPath();g.arc(x,y,zoom?3:1.5,0,2*Math.PI);g.fillStyle=a.type==='fire'||a.type==='ambulance'?'#cf433d':'#489196';g.fill()}
 const [x,y]=pt(s.p.x,s.p.z);g.save();g.translate(x,y);g.rotate(s.p.ang);g.beginPath();g.moveTo(8,0);g.lineTo(-6,-4.5);g.lineTo(-4,0);g.lineTo(-6,4.5);g.closePath();g.fillStyle='#175cbc';g.fill();g.restore();
 g.font='10px sans-serif';g.textAlign='left';g.fillStyle='#40575c';g.fillText('N ↑',10,17);
 const metres=[5,10,20,50,100,200,500].find(m=>m*scale>=38)||500;
 g.fillStyle='#5c7378';g.fillRect(10,h-10,metres*scale,2);g.fillText(metres+' m',10,h-15);
 if(!net && scale>.42){
  for(const [key,name] of [['school','学校'],['service','补能'],['cafe','餐厅'],['lot','P'],['market','P']]){
   const q=N.nodes[key],[a,b]=pt(q[0],q[1]);g.fillStyle='#72988b';g.fillRect(a-3,b-3,6,6);
   g.fillStyle='#435858';g.fillText(name,a+5,b+12);
  }
 }
}
function draw(render=true){
 const s=frames[idx];if(!s)return;if(render)scene?.draw(s,view,reconstruct);if(!$('navigation').hidden)map(s);$('scrub').value=idx;
 window.updateCockpit?.(s);
 $('runTag').textContent='种子 '+s.cfg.seed;
 $('cab').hidden=view!=='driver';$('cab').style.right=reconstruct?'37%':'0';
 $('cabSpeed').textContent=Math.round(s.v*3.6);$('cabGear').textContent=s.gear;$('cabMode').textContent=s.mode;
 $('sensorState').textContent=fields.sensor[1][s.cfg.sensor];
 $('trackState').textContent=s.tracks.length+' 个目标 · '+Math.round(s.viewRange)+' m 视距';
 $('planState').textContent=s.mode;$('motorState').textContent=s.gear==='P'?'驻车锁止':s.brake?'制动减速':s.gear==='R'?'倒车驱动':s.v<.1?'保持静止':'驱动控制 · '+fields.drive[1][s.cfg.drive];
 $('mapSource').textContent=s.cfg.start==='osm0'?'米特区 · 离线街图':'城乡 · 多层路网';$('edge').textContent=N.byId[s.id].name+'　'+s.km.toFixed(2)+' km';
 $('decision').textContent=s.mode;$('reason').textContent=s.reason||'驶出起点';$('speed').textContent=(s.v*3.6).toFixed(1)+' km/h · '+s.gear;
 $('energyText').textContent=(s.cfg.power==='ev'?'电量 ':'油量 ')+s.energy.toFixed(1)+'%';$('cloud').textContent=s.cloud;$('actual').textContent=s.actual;
 $('equip').textContent=[...s.equip,s.lamp].filter(Boolean).join(' · ');$('clock').textContent=time(s.t)+' / '+time(frames.at(-1).t);$('play').textContent=playing?'Ⅱ 暂停':s.done?'↻ 重播':idx?'▶ 继续':'▶ 发车';
 $('frameLabel').textContent=(view==='inside'?'剖视 · 前排中控 / 后舱计算单元 / '+(s.cfg.power==='ev'?'底部电池':'前舱发动机')+'　':view==='detail'?'整车 · 拖动旋转　':'')+Tp.climates[s.cfg.weather][0]+' · '+(reconstruct?(s.cfg.sensor==='fusion'?'右屏　立体像素＋稀疏深度':'右屏　双目像素重建'):'路面　'+(s.surface||'车库'));
 $('roadInfo').textContent=(s.marking||'泊位线')+' · '+(s.surface||'混凝土')+' · '+(s.feedback||'按现场条件通行');
 $('rules').replaceChildren(...s.rules.slice(0,5).map(r=>{const d=document.createElement('div');d.textContent=(r.v*3.6).toFixed(1)+' km/h　'+r.action+'　'+r.cause;return d}));
 $('targets').textContent='当前观测　'+(s.tracks.map(t=>t.id+'（'+t.source+'）').join('、')||'暂无动态目标');
 $('osmCredit').hidden=s.cfg.start!=='osm0';
 $('parking').hidden=!s.dock;$('choices').replaceChildren();
 if(s.dock){$('bayText').textContent=s.dock.chosen?'已选择 '+s.dock.chosen+' 位':'剩余 '+Math.max(0,Math.ceil(8-s.t+s.dock.since))+' 仿真秒';
  if(!s.dock.chosen)for(const bay of s.available){const b=document.createElement('button');b.textContent='选 '+bay;b.onclick=()=>chooseBay(bay);$('choices').append(b)}}
 const ei=events.findLastIndex(e=>e.t<=s.t);if(eventRows[ei]&&!eventRows[ei].classList.contains('here')){$('events').querySelector('.here')?.classList.remove('here');eventRows[ei].classList.add('here')}
}
function chooseBay(bay){
 // Fork exactly at the current decision instant so a choice never rewrites earlier frames.
 const frame=frames[idx];if(!frame.dock||frame.dock.chosen||!frame.available.includes(bay))return;
 const resume=playing;pause();const c=cfg(),s=Tp.create(c,activeCosts);while(s.t<frame.t&&!s.done)Tp.step(s);
 s.cfg={...s.cfg,bay};frames.length=idx+1;while(!s.done){Tp.step(s);frames.push(snapshot(s))}run=s;events=s.events;$('scrub').max=frames.length-1;
 refreshJournal();
 if(resume)start();else{idx=Math.min(frames.length-1,idx+1);draw()}
}
let ratio=Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1:1.35),slowFrames=0,renderAt=0;
function angle(a,b,u){return a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*u}
function renderBetween(a,b,u){
 if(a.id!==b.id)return scene?.draw(a,view,reconstruct);
 const mix=(x,y)=>x+(y-x)*u,p={};
 for(const k of ['x','h','z'])p[k]=mix(a.p[k],b.p[k]);
 p.ang=angle(a.p.ang,b.p.ang,u);
 const actors=a.actors.map(actor=>{
   const n=b.actors.find(o=>o.id===actor.id);
   return n?{...actor,x:mix(actor.x,n.x),y:mix(actor.y,n.y),pz:mix(actor.pz,n.pz),ang:angle(actor.ang,n.ang,u)}:actor;
 });
 scene?.draw({...a,p,actors,t:mix(a.t,b.t),km:mix(a.km,b.km)},view,reconstruct);
}
function tick(now){
 if(!playing)return;
 const elapsed=Math.max(0,now-last);carry+=Math.min(.35,elapsed/1000)*Number($('rate').value);last=now;
 if($('quality').value==='auto'){
   slowFrames=elapsed>44?slowFrames+1:Math.max(0,slowFrames-1);
   if(slowFrames>=12&&ratio>.65){ratio=Math.max(.65,ratio-.15);scene?.quality(ratio);slowFrames=0}
 }
 const n=Math.floor(carry/Tp.dt);
 if(n){carry-=n*Tp.dt;idx=Math.min(frames.length-1,idx+n);if(idx===frames.length-1)playing=false;draw(false)}
 if(now-renderAt>=1000/65||!playing){renderBetween(frames[idx],frames[Math.min(idx+1,frames.length-1)],carry/Tp.dt);renderAt=now}
 if(playing)raf=requestAnimationFrame(tick);
}
function start(){if(idx===frames.length-1)idx=0;playing=true;last=performance.now();raf=requestAnimationFrame(tick);draw()}
$('play').onclick=()=>{if(playing){pause();draw()}else start()};$('home').onclick=()=>jump(0);$('scrub').oninput=()=>jump(+$('scrub').value);
const mapCanvas=$('map'),mapPanel=mapCanvas.parentElement;
function mapView(kind){mapCanvas.dataset.zoom=kind;mapCenter=null;mapFactor=1;map(frames[idx])}
$('mapFollow').onclick=()=>mapView('near');$('mapAll').onclick=()=>mapView('all');
function mapZoom(f){mapFactor=Math.max(.4,Math.min(6,mapFactor*f));map(frames[idx])}
$('mapMinus').onclick=()=>mapZoom(1/1.45);$('mapPlus').onclick=()=>mapZoom(1.45);
function expandMap(){const open=mapPanel.classList.toggle('expandedMap');$('expandMap').textContent=open?'收起地图':'展开地图';mapView(open?'all':'near')}
$('expandMap').onclick=expandMap;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mapPanel.classList.contains('expandedMap'))expandMap()});
let mapDrag=null;
mapCanvas.onpointerdown=e=>{mapDrag={x:e.clientX,y:e.clientY,cx:Number(mapCanvas.dataset.centerX),cz:Number(mapCanvas.dataset.centerZ)};mapCanvas.setPointerCapture(e.pointerId)};
mapCanvas.onpointermove=e=>{if(mapDrag){mapCenter={x:mapDrag.cx-(e.clientX-mapDrag.x)/mapScale,z:mapDrag.cz-(e.clientY-mapDrag.y)/mapScale};map(frames[idx])}};
mapCanvas.onpointerup=mapCanvas.onpointercancel=()=>{mapDrag=null};
$('vision').onclick=()=>{reconstruct=!reconstruct;$('vision').setAttribute('aria-pressed',reconstruct);$('vision').textContent=reconstruct?'收起重建':'打开环境重建';draw()};
document.querySelectorAll('[data-view]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.view===view);b.onclick=()=>{view=b.dataset.view;document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',x===b));draw()}});
$('world').addEventListener('orbit',()=>{if(['chase','detail','inside'].includes(view))draw()});for(const key of Object.keys(fields))$(key).onchange=()=>{
 const resume=playing;
 if(key==='trip'&&$('start').value==='osm0'&&!['auto','rescue'].includes($('trip').value))$('start').value='garage';
 $('regionSelect').value=$('start').value==='osm0'?'osm0':'garage';mapCenter=null;build();if(resume)start()
};
$('go').onclick=()=>{jump(+$('chapters').value);$('lab').scrollIntoView()};$('parkJump').onclick=()=>{const i=frames.findIndex(f=>f.dock&&!f.dock.chosen&&f.available.length);if(i<0)return;jump(i);$('parking').scrollIntoView({block:'center'})};
$('compare').onclick=()=>{const rows=['camera','fusion'].map(sensor=>{const c={...cfg(),sensor},s=Tp.create(c,activeCosts);let detected=0,geometry=0,stopped=0;
 while(!s.done&&s.t<1500){Tp.step(s);if(s.tracks.length)detected+=Tp.dt;if(s.tracks.some(t=>t.source==='激光几何'))geometry+=Tp.dt;if(s.v<.1)stopped+=Tp.dt}
 return '<div>'+fields.sensor[1][sensor]+'　行程 '+time(s.t)+'　停车 '+stopped.toFixed(1)+' s　目标可见 '+detected.toFixed(1)+' s　仅测距可见 '+geometry.toFixed(1)+' s</div>'});$('result').innerHTML=rows.join('')};
$('learn').onclick=()=>{const key=group(run.cfg),values={...learned[key]};for(const [id,t] of Object.entries(run.waits)){const e=N.byId[id],delay=Math.max(0,t-e.len/e.speed);values[id]=Math.round(((values[id]||0)*.6+delay*.4)*10)/10}learned[key]=values;
 try{localStorage.setItem('atlasTravelCosts',JSON.stringify(learned))}catch{}build();$('memory').textContent+='，已据此重算'};
$('clearLearn').onclick=()=>{learned={};try{localStorage.removeItem('atlasTravelCosts')}catch{}build()};
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify({config:run.cfg,routes:run.history,blocked:run.ban,events:run.events,violations:run.violations,parking:run.dock,trajectory:frames.map(f=>({t:f.t,x:f.p.x,z:f.p.z,heading:f.p.ang,gear:f.gear,v:f.v,energy:f.energy,road:f.id,mode:f.mode,cloud:f.cloud,signal:f.actual,rules:f.rules}))})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='路网行程复盘.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
$('fetchRoad').onclick=async()=>{const b=$('fetchRoad');b.disabled=true;$('netStatus').textContent='正在向路由服务请求示例路线…';try{
 const response=await fetch('https://routing.openstreetmap.de/routed-car/route/v1/driving/13.388860,52.517037;13.397634,52.520629?geometries=geojson&overview=full&steps=true',{signal:AbortSignal.timeout(10000)});
 const data=await response.json();if(!response.ok||data.code!=='Ok')throw Error();
 const route=data.routes[0],steps=route.legs[0].steps.filter(s=>new Set(s.geometry.coordinates.map(p=>p.join(','))).size>1).map(s=>({name:s.name||'路口',coords:s.geometry.coordinates}));
 if(!steps.length)throw Error();sessionStorage.setItem('atlasRemote',JSON.stringify({steps,distance:route.distance}));sessionStorage.setItem('atlasOpenRemote','1');location.reload()
 }catch{$('netStatus').textContent='联网更新未完成，可从出发地选择已附的柏林道路快照。'}finally{b.disabled=false}};
try{if(sessionStorage.getItem('atlasOpenRemote')){$('start').value='osm0';sessionStorage.removeItem('atlasOpenRemote');$('netStatus').textContent='已载入在线路线。'}}catch{}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){pause();draw()}});
$('quality').onchange=()=>{ratio=$('quality').value==='auto'?Math.min(devicePixelRatio,1.25):Number($('quality').value);scene?.quality(ratio);draw()};
$('seed').onchange=()=>{$('seed').value=cfg().seed;build()};
$('randomize').onclick=()=>{shuffleSeed();build();start()};
$('start').value='osm0';
build();start();new ResizeObserver(()=>draw()).observe($('world'));
