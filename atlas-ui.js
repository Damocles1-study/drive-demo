const $=id=>document.getElementById(id),N=Network,Tp=Trip;
const fields={
 start:['出发地',{garage:'小区地下车位',school:'学校路口',round:'青禾环岛',osm0:'柏林联网示例'}],dest:['目的地',{auto:'到场目的地择优',lot:'村口停车场',market:'集市停车场'}],
 trip:['复合工况',{school:'放学高峰＋灯态滞后',closure:'积水封路＋无灯会车',jam:'城区拥堵＋重规划',tidal:'潮汐车道反向',animals:'乡道大动物',late:'信号迟报越线回放'}],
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
const cfg=()=>{const o=Object.fromEntries(Object.keys(fields).map(k=>[k,$(k).value]));if(o.start==='osm0')o.dest=N.roads.at(-1).b;return o};
const group=c=>c.weather+'-'+c.period;
const time=t=>Math.floor(t/60)+':'+Math.floor(t%60).toString().padStart(2,'0');
function snapshot(s){return {t:s.t,id:s.id,p:Tp.pose(s),cfg:{...s.cfg},path:[...s.path],ban:[...s.ban],mode:s.mode,reason:s.reason,actual:s.actual||'—',cloud:s.cloud||'—',gear:s.gear,v:s.v,km:s.km,energy:s.energy,equip:s.equip||[],lamp:s.lamp,feedback:s.feedback,brake:s.brake,marking:s.marking,surface:s.surface||'干燥铺装',viewRange:s.viewRange||80,light:s.light,gate:s.gate??1,tracks:s.tracks,actors:s.actors,rules:s.rules,dock:s.dock?{...s.dock}:null,available:s.available||[],done:s.done}}
function pause(){playing=false;cancelAnimationFrame(raf);carry=0}
function build(){
 pause();const c=cfg();$('dest').disabled=c.start==='osm0';run=Tp.create(c,learned[group(c)]||{});frames=[snapshot(run)];
 while(!run.done&&run.t<1500){Tp.step(run);frames.push(snapshot(run))}
 idx=0;events=run.events;$('result').replaceChildren();$('scrub').max=frames.length-1;$('events').replaceChildren();$('chapters').replaceChildren();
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
function map(s){
 const cv=$('map'),w=cv.clientWidth,h=cv.clientHeight,pr=Math.min(devicePixelRatio||1,2);
 if(cv.width!==Math.round(w*pr)||cv.height!==Math.round(h*pr)){cv.width=Math.round(w*pr);cv.height=Math.round(h*pr)}
 const g=cv.getContext('2d');g.setTransform(pr,0,0,pr,0,0);g.fillStyle='#172b23';g.fillRect(0,0,w,h);
 const net=s.cfg.start==='osm0',roads=N.roads.filter(e=>e.id.startsWith('net')===net),pts=roads.flatMap(e=>e.pts);
 const xs=pts.map(p=>p[0]),zs=pts.map(p=>p[1]);const lo=Math.min(...xs),hi=Math.max(...xs),top=Math.min(...zs),bot=Math.max(...zs);
 const zoom=$('map').dataset.zoom==='near',scale=zoom?Math.min(w,h)/115:Math.min((w-42)/(hi-lo||1),(h-45)/(bot-top||1));
 const mx=zoom?s.p.x:(hi+lo)/2,mz=zoom?s.p.z:(top+bot)/2;
 const pt=(x,z)=>[w/2+(x-mx)*scale,h/2+(z-mz)*scale];
 function line(pts,c,width){g.beginPath();pts.forEach(([x,z],i)=>i?g.lineTo(...pt(x,z)):g.moveTo(...pt(x,z)));g.strokeStyle=c;g.lineWidth=width;g.lineJoin='round';g.stroke()}
 for(let x=0;x<w;x+=24)linePixel(x,0,x,h);for(let y=0;y<h;y+=24)linePixel(0,y,w,y);
 function linePixel(x,y,xx,yy){g.strokeStyle='#23392e';g.lineWidth=1;g.beginPath();g.moveTo(x,y);g.lineTo(xx,yy);g.stroke()}
 roads.forEach(e=>line(e.pts,s.ban.includes(e.id)?'#e87960':'#69786a',s.ban.includes(e.id)?4:2.5));
 s.path.forEach(id=>line(N.byId[id].pts,'#f3b169',3));const trail=[];for(let i=0;i<=idx;i+=4)trail.push([frames[i].p.x,frames[i].p.z]);line(trail,'#89c7a2',2.2);
 g.font='10px sans-serif';g.textAlign='center';for(const [id,[x,z,name]] of Object.entries(N.nodes)){
  if(id.startsWith('osm')!==net||(!zoom&&!net&&!['garage','round','toll','exit','village','lot','south'].includes(id)))continue;
  const [a,b]=pt(x,z);g.fillStyle='#c6d1bb';g.fillRect(a-1.5,b-1.5,3,3);g.fillText(name,a,b+(id==='south'?14:-6))}
 const [x,y]=pt(s.p.x,s.p.z);g.save();g.translate(x,y);g.rotate(s.p.ang);g.beginPath();g.moveTo(8,0);g.lineTo(-6,-4.5);g.lineTo(-4,0);g.lineTo(-6,4.5);g.closePath();g.fillStyle='#f8efd6';g.fill();g.restore();
 g.font='10px sans-serif';g.textAlign='left';g.fillStyle='#b8c9b7';g.fillText('北 ↑　点击地图切换局部 / 全程',8,16);
}
function draw(){
 const s=frames[idx];if(!s)return;scene?.draw(s,view,reconstruct);map(s);$('scrub').value=idx;
 $('mapSource').textContent=s.cfg.start==='osm0'?'OSRM 路线几何':'离线路网';$('edge').textContent=N.byId[s.id].name+'　'+s.km.toFixed(2)+' km';
 $('decision').textContent=s.mode;$('reason').textContent=s.reason||'驶出起点';$('speed').textContent=(s.v*3.6).toFixed(1)+' km/h · '+s.gear;
 $('energyText').textContent=(s.cfg.power==='ev'?'电量 ':'油量 ')+s.energy.toFixed(1)+'%';$('cloud').textContent=s.cloud;$('actual').textContent=s.actual;
 $('equip').textContent=[...s.equip,s.lamp].filter(Boolean).join(' · ');$('clock').textContent=time(s.t)+' / '+time(frames.at(-1).t);$('play').textContent=playing?'Ⅱ 暂停':s.done?'↻ 重播':idx?'▶ 继续':'▶ 发车';
 $('frameLabel').textContent=Tp.climates[s.cfg.weather][0]+' · '+(reconstruct?(s.cfg.sensor==='fusion'?'右屏　立体像素＋稀疏深度':'右屏　双目像素重建'):'路面　'+(s.surface||'车库'));
 $('roadInfo').textContent=(s.marking||'泊位线')+' · '+(s.surface||'混凝土')+' · '+(s.feedback||'按现场条件通行');
 $('rules').replaceChildren(...s.rules.slice(0,5).map(r=>{const d=document.createElement('div');d.textContent=(r.v*3.6).toFixed(1)+' km/h　'+r.action+'　'+r.cause;return d}));
 $('targets').textContent='当前观测　'+(s.tracks.map(t=>t.id+'（'+t.source+'）').join('、')||'暂无动态目标');
 $('parking').hidden=!s.dock;$('choices').replaceChildren();
 if(s.dock){$('bayText').textContent=s.dock.chosen?'已选择 '+s.dock.chosen+' 位':'剩余 '+Math.max(0,Math.ceil(8-s.t+s.dock.since))+' 仿真秒';
  if(!s.dock.chosen)for(const bay of s.available){const b=document.createElement('button');b.textContent='选 '+bay;b.onclick=()=>chooseBay(bay);$('choices').append(b)}}
 const ei=events.findLastIndex(e=>e.t<=s.t);eventRows.forEach((b,i)=>b.classList.toggle('here',i===ei));
}
function chooseBay(bay){
 // Fork exactly at the current decision instant so a choice never rewrites earlier frames.
 const frame=frames[idx];if(!frame.dock||frame.dock.chosen||!frame.available.includes(bay))return;
 const resume=playing;pause();const c=cfg(),s=Tp.create(c,learned[group(c)]||{});while(s.t<frame.t&&!s.done)Tp.step(s);
 s.cfg={...s.cfg,bay};frames.length=idx+1;while(!s.done){Tp.step(s);frames.push(snapshot(s))}run=s;events=s.events;$('scrub').max=frames.length-1;
 refreshJournal();
 if(resume)start();else{idx=Math.min(frames.length-1,idx+1);draw()}
}
function tick(now){
 if(!playing)return;carry+=Math.min(.6,(now-last)/1000)*Number($('rate').value);last=now;
 let n=Math.floor(carry/Tp.dt);if(n){carry-=n*Tp.dt;idx=Math.min(frames.length-1,idx+n);if(idx===frames.length-1)playing=false;draw()}
 if(playing)raf=requestAnimationFrame(tick);
}
function start(){if(idx===frames.length-1)idx=0;playing=true;last=performance.now();raf=requestAnimationFrame(tick);draw()}
$('play').onclick=()=>{if(playing){pause();draw()}else start()};$('home').onclick=()=>jump(0);$('scrub').oninput=()=>jump(+$('scrub').value);
$('map').onclick=()=>{$('map').dataset.zoom=$('map').dataset.zoom==='near'?'all':'near';draw()};
$('vision').onclick=()=>{reconstruct=!reconstruct;$('vision').setAttribute('aria-pressed',reconstruct);$('vision').textContent=reconstruct?'收起重建':'打开环境重建';draw()};
document.querySelectorAll('[data-view]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.view===view);b.onclick=()=>{view=b.dataset.view;document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',x===b));draw()}});
$('world').addEventListener('orbit',()=>{if(view==='chase')draw()});for(const key of Object.keys(fields))$(key).onchange=build;
$('go').onclick=()=>{jump(+$('chapters').value);$('lab').scrollIntoView()};$('parkJump').onclick=()=>{jump(frames.findIndex(f=>f.dock&&!f.dock.chosen&&f.available.length));$('parking').scrollIntoView({block:'center'})};
$('compare').onclick=()=>{const rows=['camera','fusion'].map(sensor=>{const c={...cfg(),sensor},s=Tp.create(c,learned[group(c)]||{});let detected=0,geometry=0,stopped=0;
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
build();new ResizeObserver(draw).observe($('world'));
