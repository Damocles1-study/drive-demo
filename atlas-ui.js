// Only the classic page restores browser state or chooses a random starting route.
const guidedEntry=new URLSearchParams(location.search).get("demo")==="1";
const {Network,DriveChecks,Roadside,SceneSensing,MotorTracking,StreetLife,Encounters,Trip}=(()=>{
 let route,stage=0;
 try{route=JSON.parse(sessionStorage.getItem('drive.route'));stage=Number(sessionStorage.getItem('drive.stage'))||0}catch{}
 return createSimulation(route?.steps?.length?route:guidedEntry?Routes.offline([121.46,31.23],[121.47,31.225]):Routes.random(),stage);
})();
const $=id=>document.getElementById(id),N=Network,Tp=Trip;
const fields={
 motion:['自车运动',{path:'沿路径行驶 · 原控制',integrated:'转角受限 · 车身积分实验',terminal:'车身积分 · 终点急弯对准实验'}],
 meeting:['周边交通',{legacy:'原始控制',yield:'提前让行 · 仿真真值',smooth:'渐进让行 · 互见实验',traffic:'独立驾驶 · 让行与守灯',world:'全段交通 · 入场与绕行',junction:'路口预约 · 横向来车实验',crosswalk:'路口预约 · 过街位置对照',priority:'窄道让行 · 无信号路口与换段'}],
 trip:['训练工况',{auto:'混合交通',rescue:'紧急车辆让行',works:'施工占道控速'}],
 period:['出发时段',{rush:'上学高峰',day:'日间平峰',late:'夜间'}],weather:['环境强度',Object.fromEntries(Object.entries(Tp.climates).map(([k,v])=>[k,v[0]]))],
 body:['车身',{sedan:'轿车',suv:'SUV'}],drive:['驱动',{front:'前驱',rear:'后驱',all:'四驱'}],
 power:['动力',{ev:'纯电',fuel:'燃油'}],energy:['初始余量',{normal:'充足 · 74%',low:'偏低 · 8.2%'}],
 sensor:['感知方案',{fusion:'双目视觉＋模拟激光',camera:'纯双目视觉'}]
};
const controls=$('settings');
for(const [id,[label,choices]] of Object.entries(fields)){const l=document.createElement('label');l.textContent=label;const sel=document.createElement('select');sel.id=id;
 for(const [value,name] of Object.entries(choices))sel.add(new Option(name,value));sel.value=Tp.defaults[id]??sel.options[0].value;l.append(sel);controls.append(l)}
function refreshTerrain(){if(playback && !playback.playing)drawWorld(currentFrame())}
let frames=[],events=[],run,playback,runSequence=0,raf=0,view=matchMedia('(min-width:1100px)').matches?'dual':'driver',reconstruct=false,eventRows=[],learned={};
let scene;try{scene=makeAtlasWorld($('world'),undefined,refreshTerrain)}catch(err){$('err').hidden=false;console.error(err)}
try{learned=JSON.parse(localStorage.getItem('atlasTravelCosts')||'{}')||{}}catch{}
function shuffleSeed(){$('seed').value=crypto.getRandomValues(new Uint32Array(1))[0]||1}
if(guidedEntry)$('seed').value=20261212;else shuffleSeed();
let activeCosts={},arrival={};
const cfg=()=>{const o=Object.fromEntries(Object.keys(fields).map(k=>[k,$(k).value]));o.seed=Math.min(4294967295,Math.max(1,Number($('seed').value)>>>0));Object.assign(o,arrival);o.comfort=Number($('comfort').value);o.start='osm0';o.dest=N.roads.at(-1).b;return o};
const group=c=>'cn-v1-'+c.weather+'-'+c.period;
const time=t=>Math.floor(t/60)+':'+Math.floor(t%60).toString().padStart(2,'0');
function snapshot(s){return serializeSnapshot(N,Tp,s)}
let pendingTrip=null,tripReady,replayWindow=null,tripInput;
// Long-range searches, chart histories and export must not page in detail.
function frameIndex(){return replayWindow?.frames===frames?replayWindow.index:frames}
function indexSample(f){
 const {t,id,d,p,v,mode,reason,gear,energy,cloud,actual,rules,kw,steer,brake,dock,available}=f;
 const sight=f.sight&&{corner:f.sight.corner,
   staticHits:f.sight.rays.filter(ray=>SceneSensing.catalog.has(ray.id)).length};
 const tracks=f.tracks.map(({source,vx,vz})=>({source,vx,vz}));
 const motorTracks=f.motorTracks.map(({phase,match,seen,key,obstruction,age})=>({phase,match,seen,key,obstruction,age}));
 return {t,id,d,p,v,mode,reason,gear,energy,cloud,actual,rules,kw,steer,brake,dock,available,
   tracks,motorTracks,sight,siren:f.siren?.identified?{identified:true}:null};
}
function updateCacheDetail(){
 if($('config').hidden)return;
 const stats=replayWindow?.stats;
 const detail=pendingTrip?'正在预演…':stats?
   '共 '+frames.length+' 帧，已缓存 '+stats.cached+' 帧细节。每 128 帧保存一次，共 '+stats.checkpoints+' 个恢复点。全段轨迹可导出。':
   '保留本段全部 '+frames.length+' 帧。';
 if($('cacheDetail').textContent!==detail)$('cacheDetail').textContent=detail;
}
function resetClock(runId){
 playback=new DrivePlayback.PlaybackClock({runId,stage:N.stage,lastTick:frames.length-1,
   elapsedMs:Math.round((frames[0].cfg.elapsed||0)*1000)});
 $('clock').title='累计播放时间 / 本段结束时的累计时间';
 scene?.invalidateMirrors();
}
function currentFrame(cursor=playback.cursor){return DrivePlayback.displayFrame(frames,cursor)}
function willPlay(){return pendingTrip?.play??playback?.playing??false}
function pause(){
 if(pendingTrip)pendingTrip.play=false;
 if(playback?.playing)scene?.invalidateMirrors();
 playback?.pause();cancelAnimationFrame(raf);
}
// Keep the original fixed-step implementation as an independent fallback.
// Neither implementation exposes a partially computed segment to the views.
function simulateHere({config,fork}){
 const state=Tp.create(config,activeCosts),samples=[];
 for(;;){
   samples.push(snapshot(state));
   if(fork&&samples.length-1===fork.tick){
     if(!state.dock||state.dock.chosen||!state.available?.includes(fork.bay))throw Error('Invalid parking decision');
     state.cfg={...state.cfg,bay:fork.bay};
   }
   if(state.done||state.t>=1500)break;
   Tp.step(state);
 }
 if(fork&&fork.tick>=samples.length)throw Error('Missing parking decision tick');
 return {frames:samples,state};
}
function showSeams(){
 const toggle=$('joinRoute'),list=$('seamList'),joined=!!N.route.continuous;
 const parts=Routes.canJoin(N.route)?Routes.stages({...N.route,continuous:false}):[];
 list.replaceChildren();
 toggle.disabled=parts.length<2;
 toggle.textContent=joined?'恢复分段并从起点重算':'连续预演整条路线';
 $('joinInfo').textContent=parts.length<2?'多段上海离线行程可切换连续预演。':
   (joined?'已连续预演，点击接缝可暂停定位。':'原分段会停车并重建交通。切换后从起点重算，保持同一时钟、车速和交通状态。')+
   ' 整条路线共 '+parts.length+' 段，连续预演上限 1500 秒，交通分布可能变化。';
 if(!joined)return;
 if(run.cfg.meeting==='priority'&&run.transfers)$('joinInfo').textContent+=' 已交接 '+run.transfers.length+' 次路网和交通状态。';
 if(!run.done)$('joinInfo').textContent+=' 已到时间上限，未完成全程。';
 let edge=0;
 for(const [i,part] of parts.slice(0,-1).entries()){
   edge+=part.length;
   const tick=frameIndex().findIndex(f=>f.id===N.roads[edge].id);
   const button=document.createElement('button');
   button.disabled=tick<0;
   button.textContent='接缝 '+(i+1)+' · '+(tick<0?'未到达':time(frameIndex()[tick].t)+' · '+(frameIndex()[tick].v*3.6).toFixed(1)+' km/h');
   button.onclick=()=>jump(tick);
   list.append(button);
 }
}
$('joinRoute').onclick=()=>{
 const route={...N.route,continuous:!N.route.continuous};
 activateRoute(route,0,false,cfg().seed,0,{play:false});
};
function loading(busy){
 $('motion').disabled=!!N.route.trackingLesson;
 if(busy){$('joinRoute').disabled=true;$('seamList').replaceChildren();$('joinInfo').textContent='正在计算行程…'}
 for(const id of ['export','go','chapters','bookNext','bookPrev','bookFind','nextDecision','findBend','inspectMoment']){
   $(id).disabled=busy;
 }
 $('parkJump').disabled=busy||!run?.dock;
 $('clock').hidden=busy;
 $('buildStatus').hidden=!busy;
 $('scrub').max=busy?1000:frames.length-1;
 $('scrub').value=0;paintProgress();
 $('scrub').title=busy?'预演完成后按所选比例定位':'拖动以暂停并定位';
}
function build({continuing=false,play=false,overflowUs=0,fork,position,prepare,config=cfg()}={}){
 pendingTrip?.controller.abort();
 pause();
 document.dispatchEvent(new Event('tripbuild'));
 const runId=continuing?playback.cursor.runId:'page-'+(++runSequence);
 const input=tripInput={runId,stage:N.stage,route:N.route,config,fork};
 const job=pendingTrip={controller:new AbortController(),play,overflowUs,position,prepare};
 savedStage=false;activeCosts={};replayWindow=null;
 // One local still for the installed network. No integration or old route data.
 SceneSensing.prepare();
 frames=[snapshot(Tp.create(config,activeCosts))];run=null;events=[];
 resetClock(runId);refreshJournal();loading(true);
 $('result').replaceChildren();
 $('memory').textContent=Object.keys(learned[group(config)]||{}).length+' 条同类路段有历史样本';
 $('buildStatus').textContent='正在预演…';
 $('runTag').dataset.engine='pending';$('runTag').title='预演完成后可导出本段行程';
 draw();
 tripReady=computeTrip(input,job);
 return tripReady;
}
async function computeTrip(input,job){
 let result,storage,engine='worker';
 try{
   if($('replayCache').value==='window')
     storage=new DriveChunks.ReplayWindow(input,createRun,indexSample);
   result=await DriveChunks.loadReplay(input,job.controller.signal,count=>{
     if(pendingTrip===job)$('buildStatus').textContent='预演 '+count+' 帧';
   },storage);
 }catch(error){
   if(pendingTrip!==job||job.controller.signal.aborted)return false;
   engine='local';storage=null;
   console.warn('后台预演不可用，改用本地同步预演',error);
   try{
     result=simulateHere(input);
     window.DriveChunks?.freezeSample(result.frames);
   }
   catch(localError){
     console.error('同步预演失败',localError);
     job.play=false;
     $('buildStatus').textContent='预演失败，请调整设置或换路';
     $('runTag').dataset.engine='failed';
     draw(false);
     return false;
   }
 }
 if(pendingTrip!==job||job.controller.signal.aborted)return false;
 if(storage)Object.freeze(storage.index);
 pendingTrip=null;replayWindow=storage;
 frames=result.frames;run=result.state;events=run.events;
 resetClock(input.runId);loading(false);refreshJournal();showSeams();
 $('runTag').dataset.engine=engine;
 $('runTag').title=engine==='worker'?'后台分块预演':'后台不可用，已使用同步预演';
 if(!job.sought)job.prepare?.(job);
 const at=job.position;
 if(at)playback.seek(at.tick??Math.round(at.ratio*(frames.length-1)),at.phaseUs);
 if(job.play)start(job.overflowUs);
 else{
   if(job.overflowUs)playback.seek(Math.floor(job.overflowUs/200000),job.overflowUs%200000);
   draw();
 }
 return true;
}
function refreshJournal(){
 $('events').replaceChildren();$('chapters').replaceChildren();
 eventRows=events.map(e=>{const button=document.createElement('button');button.innerHTML='<time>'+time(playback.simSeconds(e.t))+'</time><b>'+e.who+'</b><span></span>';button.lastChild.textContent=e.msg;button.onclick=()=>jump(Math.round(e.t/Tp.dt));$('events').append(button);
 if(e.who!=='控制'||/让行|超车|检查|现场灯态|动物|涉水/.test(e.msg))$('chapters').add(new Option(time(playback.simSeconds(e.t))+'　'+e.msg.slice(0,30),Math.round(e.t/Tp.dt)));return button});
}
function jump(i,phaseUs=0){
 pause();
 if(pendingTrip){
   pendingTrip.position={tick:i,phaseUs};pendingTrip.sought=true;pendingTrip.overflowUs=0;
   $('scrub').value=0;paintProgress();
 }else playback.seek(i,phaseUs);
 scene?.invalidateMirrors();draw();
}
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
 if(N.route.source.includes('联网'))NavigationTiles.paint(g,w,h,mx,mz,scale);else if(Math.abs(mx)<2500&&Math.abs(mz)<2500)District.paint(g,scale,mx,mz,w,h);
 s.path.forEach(id=>line(N.byId[id].pts,'#307bd5',5));const trail=[],index=frameIndex();for(let i=0;i<=playback.tick;i+=4)trail.push([index[i].p.x,index[i].p.z]);line(trail,'#53a88c',2.5);
 g.font='10px sans-serif';g.textAlign='center';for(const [id,[x,z,name]] of Object.entries(N.nodes)){
  if(net||id.startsWith('osm')!==net||(!zoom&&!net&&!['garage','round','toll','exit','village','lot','south'].includes(id)))continue;
  const [a,b]=pt(x,z);g.fillStyle='#384d50';g.fillRect(a-1.5,b-1.5,3,3);g.fillText(name,a,b+(id==='south'?14:-6))}
 for(const q of StreetLife.signals){if((q.edge.type==='network')!==net)continue;const [x,y]=pt(q.p.x,q.p.z);g.beginPath();g.arc(x,y,3.2,0,2*Math.PI);g.fillStyle={红:'#c8443c',绿:'#408467',黄:'#cb903e'}[StreetLife.phase(s.t,q.offset).color];g.fill()}
 if(!N.route.source.includes('联网')&&Math.abs(mx)<2500&&Math.abs(mz)<2500)District.labels(g,pt,w,h,scale);
 ObservationView.paint(g,s,pt);
 for(const a of s.tracks){const [x,y]=pt(a.x,a.pz);g.beginPath();g.arc(x,y,zoom?3:1.5,0,2*Math.PI);g.fillStyle=a.type==='fire'||a.type==='ambulance'?'#cf433d':'#489196';g.fill()}
 const [x,y]=pt(s.p.x,s.p.z);g.save();g.translate(x,y);g.rotate(s.p.ang);g.beginPath();g.moveTo(8,0);g.lineTo(-6,-4.5);g.lineTo(-4,0);g.lineTo(-6,4.5);g.closePath();g.fillStyle='#175cbc';g.fill();g.restore();
 g.font='10px sans-serif';g.textAlign='left';g.fillStyle='#40575c';g.fillText('N ↑',10,17);
 const metres=[5,10,20,50,100,200,500].find(m=>m*scale>=38)||500;
 g.fillStyle='#5c7378';g.fillRect(10,h-10,metres*scale,2);g.fillText(metres+' m',10,h-15);
}
// Bind once to the persistent canvas, after Three's renderer handlers.
let graphicsLost=false;
$('world').addEventListener('webglcontextlost',event=>{
 event.preventDefault();
 graphicsLost=true;
 // Release the old scene before Three builds fresh GPU caches on restoration.
 scene?.dispose();
 pause();
 $('err').hidden=false;
 if(playback)draw(false);
});
$('world').addEventListener('webglcontextrestored',()=>{
 graphicsLost=false;
 try{
   scene=makeAtlasWorld($('world'),scene?.renderer,refreshTerrain);
   scene.quality(ratio);
   if(playback)drawWorld(currentFrame());
   $('err').hidden=true;
 }catch(err){scene=null;$('err').hidden=false;console.error(err)}
});
// Only the compositor reads this transient split. The playback clock owns time.
let liveSplit=null,dualShare=.58;
function drawWorld(frame){
 if(!scene||graphicsLost)return;
 if(view==='dual'||view==='display'||liveSplit!==null){
   const actorTrails=frame.actors.filter(a=>a.type!=='cone').slice(0,24).map(a=>{
     const points=[a];
     for(let i=playback.tick-1;i>=0&&i>=playback.tick-15;i--){
       const last=frames[i].actors.find(q=>q.id===a.id);if(!last)break;
       points.push(last);
     }
     return points;
   });
   frame={...frame,actorTrails};
 }
 scene.draw(frame,view,reconstruct,liveSplit,dualShare);
}
function drawCabPreview(s){
 const g=$('cabPreview').getContext('2d'),p=s.p,ax=Math.cos(p.ang),az=Math.sin(p.ang);
 const project=(x,z)=>{
   const dx=x-p.x,dz=z-p.z,forward=dx*ax+dz*az,side=dz*ax-dx*az;
   const scale=155/Math.max(1,forward+12);
   return [100+side*scale,19+5.4*scale,forward,scale];
 };
 g.fillStyle='#1c3037';g.fillRect(0,0,200,108);
 let j=0,d=s.d;const route=s.path.length?s.path:[s.id];
 g.beginPath();
 for(let i=0;i<35;i++,d+=1.6){
   let edge=N.byId[route[j]];
   while(d>edge.len&&j+1<route.length){d-=edge.len;edge=N.byId[route[++j]]}
   const q=N.drivingPoint(edge,d),[x,y]=project(q.x,q.z);
   if(i===0)g.moveTo(x,y);else g.lineTo(x,y);
 }
 g.strokeStyle='#59aafa';g.lineWidth=5;g.stroke();
 for(const a of s.tracks){
   const [x,y,forward,scale]=project(a.x,a.pz);
   if(forward<1||forward>70)continue;
   g.fillStyle='#eac992';g.fillRect(x-scale*.5,y-scale,Math.max(3,scale),Math.max(3,scale));
 }
 g.fillStyle='#e5f2ee';g.fillRect(93,78,14,19);
}
$('openDisplay').onclick=()=>document.querySelector('[data-view="display"]').click();
function layoutCockpit(){
 const cab=$('cab'),share=liveSplit;
 cab.hidden=share===null?!['driver','dual'].includes(view):share<=0;
 $('displayTag').hidden=share===null?view!=='display'&&view!=='dual':share>.8;
 const width=share===null?(view==='dual'?dualShare:reconstruct?.63:1):Math.max(dualShare,share);
 const divider=$('divider')
 divider.hidden=view!=='dual'||share!==null
 if(!divider.hidden)divider.style.left=(dualShare*100)+'%'
 cab.style.right=(100-width*100)+'%';
 cab.style.clipPath=share!==null&&share<width?'inset(0 '+(100-100*share/width)+'% 0 0)':'';
}
let lastRules,choiceKey;
function paintProgress(){
 const scrub=$('scrub');
 scrub.style.setProperty('--played',(100*scrub.value/Math.max(1,scrub.max))+'%');
}
function draw(render=true){
 const cursor=playback.cursor,s=currentFrame(cursor);updateCacheDetail();if(render)drawWorld(s);if(!$('navigation').hidden)map(s);if(!pendingTrip&&+$('scrub').value!==playback.tick){$('scrub').value=playback.tick;paintProgress()}
 ObservationView.update(s);
 window.updateCockpit?.(s);
 TrackingView.update(s);
 $('runTag').textContent='种子 '+s.cfg.seed+($('runTag').dataset.engine==='local'?' · 同步预演':'');
 layoutCockpit();
 if(!$('cab').hidden)drawCabPreview(s);

 $('cabSpeed').textContent=Math.round(s.v*3.6);$('cabGear').textContent=s.gear;$('cabMode').textContent=s.mode;
 $('sensorState').textContent=fields.sensor[1][s.cfg.sensor];
 $('trackState').textContent=(s.sight?.faces.length||0)+' 栋建筑 · '+s.tracks.length+' 个交通目标';
 $('planState').textContent=s.mode;$('motorState').textContent=s.gear==='P'?'驻车锁止':s.brake?'制动减速':s.gear==='R'?'倒车驱动':s.v<.1?'保持静止':'驱动控制 · '+fields.drive[1][s.cfg.drive];
 $('mapSource').textContent=N.route.source;$('edge').textContent=N.byId[s.id].name+'　'+s.km.toFixed(2)+' km';
 $('decision').textContent=s.mode;$('reason').textContent=s.reason||'驶出起点';$('speed').textContent=(s.v*3.6).toFixed(1)+' km/h · '+s.gear;
 $('energyText').textContent=(s.cfg.power==='ev'?'电量 ':'油量 ')+s.energy.toFixed(2)+'%';$('cloud').textContent=s.cloud;$('actual').textContent=s.actual;
 $('equip').textContent=[...s.equip,s.lamp].filter(Boolean).join(' · ');$('clock').textContent=time(cursor.simMs/1000)+' / '+time(playback.simSeconds(frameIndex().at(-1).t));$('play').textContent=willPlay()?'Ⅱ 暂停':s.done?'↻ 重播':cursor.localMs?'▶ 继续':'▶ 发车';
 $('frameLabel').textContent=(view==='inside'?'剖视 · 前排中控 / 后舱计算单元 / '+(s.cfg.power==='ev'?'底部电池':'前舱发动机')+'　':view==='detail'?'整车 · 拖动旋转　':'')+Tp.climates[s.cfg.weather][0]+' · '+(reconstruct?(s.cfg.sensor==='fusion'?'右屏　立体像素＋稀疏深度':'右屏　双目像素重建'):'路面　'+(s.surface||'车库'));
 $('roadInfo').textContent=(s.marking||'泊位线')+' · '+(s.surface||'混凝土')+' · '+(s.feedback||'按现场条件通行');
 if(lastRules!==s.rules)$('rules').replaceChildren(...s.rules.slice(0,5).map(r=>{const d=document.createElement('div');d.textContent=(r.v*3.6).toFixed(1)+' km/h　'+r.action+'　'+r.cause;return d}));
 lastRules=s.rules;
 $('targets').textContent='当前观测　'+(s.tracks.map(t=>t.id+'（'+t.source+'）').join('、')||'暂无动态目标');
 $('osmCredit').hidden=s.cfg.start!=='osm0';
 $('parking').hidden=!s.dock;
 const choices=s.dock&&!s.dock.chosen?s.available.join(','):'';
 if(choices!==choiceKey){choiceKey=choices;$('choices').replaceChildren(...(choices?s.available:[]).map(bay=>{
   const b=document.createElement('button');b.textContent='选 '+bay;b.onclick=()=>chooseBay(bay);return b;
 }))}
 if(s.dock){$('bayText').textContent=s.dock.chosen?'已选择 '+s.dock.chosen+' 位':'剩余 '+Math.max(0,Math.ceil(8-s.t+s.dock.since))+' 仿真秒';
 }
 const ei=events.findLastIndex(e=>e.t<=s.t);if(eventRows[ei]&&!eventRows[ei].classList.contains('here')){$('events').querySelector('.here')?.classList.remove('here');eventRows[ei].classList.add('here')}
}
function chooseBay(bay){
 // Fork exactly at the current decision instant so a choice never rewrites earlier frames.
 const frame=frames[playback.tick];if(!frame.dock||frame.dock.chosen||!frame.available.includes(bay))return;
 const tick=playback.tick,play=playback.playing;
 return build({config:frame.cfg,fork:{tick,bay},play,position:{tick:play?tick:tick+1}});
}
let ratio=Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1:1.35),slowFrames=0;
let statsAt=0,renderCount=0;
function tick(now){
 if(!playback.playing)return;
 const {elapsedMs:elapsed,overflowUs}=playback.advance(now,Number($('rate').value));
 if($('quality').value==='auto'){
   slowFrames=elapsed>44?slowFrames+1:Math.max(0,slowFrames-1);
   if(slowFrames>=4&&ratio>.65){ratio=Math.max(.65,ratio-.15);scene?.quality(ratio);slowFrames=0}
 }
 renderCount++;
 if(!statsAt)statsAt=now;if(now-statsAt>1600){$('fpsReadout').textContent=Math.round(renderCount*1000/(now-statsAt))+' FPS';renderCount=0;statsAt=now}
 present(overflowUs);
}
function present(overflowUs){
 if(!playback.playing && run.done && playback.tick===frames.length-1){
   const before=N.stage;
   finishStage(overflowUs);
   if(N.stage!==before)return;
 }
 draw();
 if(playback.playing)raf=requestAnimationFrame(tick);
}
function start(overflowUs=0){
 if(pendingTrip){
   if($('runTag').dataset.engine==='failed')return build({play:true});
   pendingTrip.play=true;draw();return;
 }
 if(playback.playing)return;
 if(playback.tick===frames.length-1)scene?.invalidateMirrors();
 statsAt=0;renderCount=0;
 playback.start(performance.now());
 present(playback.consume(overflowUs));
}
$('play').onclick=()=>{if(willPlay()){pause();draw()}else start()};
$('home').onclick=()=>jump(0);
$('scrub').oninput=()=>{
 paintProgress();
 if(!pendingTrip)return jump(+$('scrub').value);
 pause();
 const ratio=+$('scrub').value/+$('scrub').max;
 Object.assign(pendingTrip,{position:{ratio},sought:true,overflowUs:0});
 draw(false);
};
const mapCanvas=$('map'),mapPanel=mapCanvas.parentElement;
function mapView(kind){mapCanvas.dataset.zoom=kind;mapCenter=null;mapFactor=1;map(currentFrame())}
$('mapFollow').onclick=()=>mapView('near');$('mapAll').onclick=()=>mapView('all');
function mapZoom(f){mapFactor=Math.max(.4,Math.min(6,mapFactor*f));map(currentFrame())}
$('mapMinus').onclick=()=>mapZoom(1/1.45);$('mapPlus').onclick=()=>mapZoom(1.45);
function expandMap(){const open=mapPanel.classList.toggle('expandedMap');$('expandMap').textContent=open?'收起地图':'展开地图';mapView(open?'all':'near')}
$('expandMap').onclick=expandMap;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&mapPanel.classList.contains('expandedMap'))expandMap()});
let mapDrag=null;
mapCanvas.onpointerdown=e=>{mapDrag={x:e.clientX,y:e.clientY,cx:Number(mapCanvas.dataset.centerX),cz:Number(mapCanvas.dataset.centerZ)};mapCanvas.setPointerCapture(e.pointerId)};
mapCanvas.onpointermove=e=>{if(mapDrag&&Math.hypot(e.clientX-mapDrag.x,e.clientY-mapDrag.y)>4){mapDrag.moved=true;mapCenter={x:mapDrag.cx-(e.clientX-mapDrag.x)/mapScale,z:mapDrag.cz-(e.clientY-mapDrag.y)/mapScale};map(currentFrame())}};
mapCanvas.onpointercancel=()=>{mapDrag=null};
mapCanvas.onpointerup=e=>{
 const drag=mapDrag;mapDrag=null;if(!drag||drag.moved)return;
 const rect=mapCanvas.getBoundingClientRect(),s=currentFrame();
 const x=Number(mapCanvas.dataset.centerX)+(e.clientX-rect.left-rect.width/2)/mapScale;
 const z=Number(mapCanvas.dataset.centerZ)+(e.clientY-rect.top-rect.height/2)/mapScale;
 const marks=[...s.tracks.map(a=>({id:a.trackKey||a.id,x:a.x,z:a.pz})),...s.motorTracks.filter(t=>t.phase==='predict').map(t=>({id:t.key,x:t.px,z:t.pz})),...(s.sight?.rays||[]).filter(r=>r.id)];
 let closest=null,radius=12/mapScale;
 for(const m of marks){const d=Math.hypot(m.x-x,m.z-z);if(d<radius){closest=m;radius=d}}
 if(closest)ObservationView.choose(closest.id);
};
$('vision').onclick=()=>{if(view==='dual')document.querySelector('[data-view="driver"]').click();window.driveMotion?.reset();reconstruct=!reconstruct;$('vision').setAttribute('aria-pressed',reconstruct);$('vision').textContent=reconstruct?'收起重建':'打开环境重建';draw()};
function selectView(button){
 window.driveMotion?.select(button);
 view=button.dataset.view;
 scene?.invalidateMirrors();
 if(reconstruct&&['dual','display'].includes(view)){
   reconstruct=false;
   $('vision').setAttribute('aria-pressed','false');
   $('vision').textContent='打开环境重建';
 }
 document.querySelectorAll('[data-view]').forEach(x=>x.setAttribute('aria-pressed',x===button));
 draw();
}
document.querySelectorAll('[data-view]').forEach(b=>{
 b.setAttribute('aria-pressed',b.dataset.view===view);
 b.onclick=()=>selectView(b);
});
$('world').addEventListener('orbit',()=>{if(['chase','detail','inside'].includes(view))draw()});for(const key of Object.keys(fields))$(key).onchange=()=>{
 const resume=willPlay();$('preset').value='custom';
 mapCenter=null;build({play:resume})
};
$('go').onclick=()=>{jump(+$('chapters').value);$('lab').scrollIntoView()};$('parkJump').onclick=()=>{const i=frameIndex().findIndex(f=>f.dock&&!f.dock.chosen&&f.available.length);if(i<0)return;jump(i);$('parking').scrollIntoView({block:'center'})};
$('compare').onclick=()=>{const rows=['camera','fusion'].map(sensor=>{const c={...cfg(),sensor},s=Tp.create(c,activeCosts);let detected=0,geometry=0,stopped=0;
 while(!s.done&&s.t<1500){Tp.step(s);if(s.tracks.length)detected+=Tp.dt;if(s.tracks.some(t=>t.source==='激光几何'))geometry+=Tp.dt;if(s.v<.1)stopped+=Tp.dt}
 return '<div>'+fields.sensor[1][sensor]+'　行程 '+time(s.t)+'　停车 '+stopped.toFixed(1)+' s　目标可见 '+detected.toFixed(1)+' s　仅测距可见 '+geometry.toFixed(1)+' s</div>'});$('result').innerHTML=rows.join('')};
$('preset').onchange=()=>{
 const presets={rush:['rush','soft','fusion','auto'],night:['late','storm','fusion','auto'],glare:['day','glare','camera','auto'],siren:['rush','fog','fusion','rescue']};
 const values=presets[$('preset').value];if(!values)return;
 const resume=willPlay();['period','weather','sensor','trip'].forEach((k,i)=>$(k).value=values[i]);build({play:resume});
};
let savedStage=false;
function finishStage(overflowUs=0){
 if(pendingTrip)return tripReady;
 if(!savedStage){
   savedStage=true;const key=group(run.cfg),costs=learned[key]||{};
   for(const [road,t] of Object.entries(run.waits)){
     const e=N.byId[road],delay=Math.min(4,Math.max(0,t/(e.len/e.speed)-1));
     for(const id of new Set(e.ids))if(id!=null)costs[id]=(costs[id]||0)*.65+delay*.35;
   }
   learned[key]=costs;
   try{localStorage.setItem('atlasTravelCosts',JSON.stringify(learned))}catch{}
   $('memory').textContent=Object.keys(costs).length+' 条街段已更新';
 }
 if(N.stage+1<N.stages.length){
   arrival={initialKm:run.km,initialEnergy:run.energy,elapsed:(run.cfg.elapsed||0)+run.t};
   return activateRoute(N.route,N.stage+1,true,null,overflowUs);
 }
}
function activateRoute(route,stage=0,continuing=false,seed=null,overflowUs=0,options={}){
 pause();
 if(!continuing){arrival=options.arrival||{};if(seed==null)shuffleSeed();else $('seed').value=seed}
 N.install(route,stage);StreetLife.reset();mapCenter=null;mapFactor=1;
 if(!graphicsLost){
   const renderer=scene?.renderer;scene?.dispose();
   try{scene=makeAtlasWorld($('world'),renderer,refreshTerrain);scene.quality(ratio);$('err').hidden=true}catch(err){scene=null;$('err').hidden=false;console.error(err)}
 }
 try{sessionStorage.setItem('drive.route',JSON.stringify(route));sessionStorage.setItem('drive.stage',String(stage));sessionStorage.setItem('drive.config',JSON.stringify(cfg()))}catch{}
 document.dispatchEvent(new Event('itinerarychange'));return build({play:true,continuing,overflowUs,...options});
}
$('clearLearn').onclick=()=>{learned={};try{localStorage.removeItem('atlasTravelCosts')}catch{}build()};
$('export').onclick=()=>{if(!run)return;const url=URL.createObjectURL(new Blob([JSON.stringify({config:run.cfg,routes:run.history,blocked:run.ban,events:run.events,violations:run.violations,parking:run.dock,trajectory:frameIndex().map(f=>({t:f.t,x:f.p.x,z:f.p.z,heading:f.p.ang,gear:f.gear,v:f.v,energy:f.energy,road:f.id,mode:f.mode,cloud:f.cloud,signal:f.actual,rules:f.rules}))})],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='路网行程复盘.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&willPlay()){pause();draw()}});
$('replayCache').onchange=()=>{
 const job=pendingTrip;
 const position=job?.position??{tick:playback.tick,phaseUs:playback.phaseUs};
 build({config:tripInput.config,fork:tripInput.fork,play:willPlay(),position,overflowUs:job?.overflowUs,prepare:job?.sought?undefined:job?.prepare});
};
$('quality').onchange=()=>{ratio=$('quality').value==='auto'?Math.min(devicePixelRatio,1.25):Number($('quality').value);scene?.quality(ratio);draw()};
$('seed').onchange=()=>{$('seed').value=cfg().seed;build()};
$('randomize').onclick=()=>{shuffleSeed();build({play:true})};
try{const c=JSON.parse(sessionStorage.getItem('drive.config'));if(c){$('comfort').value=c.comfort||2;arrival={initialKm:c.initialKm,initialEnergy:c.initialEnergy,elapsed:c.elapsed};for(const k of Object.keys(fields))if(Object.hasOwn(fields[k][1],c[k]))$(k).value=c[k];if(c.seed!=null)$('seed').value=c.seed}}catch{}
build({play:true});new ResizeObserver(()=>draw()).observe($('world'));
