const $=id=>document.getElementById(id),J=Journey,canvas=$('roadview'),radar=$('radar');
const controls=['kit','time','weather','link','stress','strategy'];
const timeNames={morning:'早高峰',evening:'黄昏',night:'夜间'},weatherNames={dry:'晴天',rain:'降雨',fog:'雾天'};
const kitNames={vision:'纯视觉',laser:'视觉＋激光',full:'四类传感器'};
let perspective=true,clipEnd=null;
let scene,frames=[],journal=[],frame=0,playing=false,last=0,carry=0,raf,view='chase',filter='interaction',eventNodes=[];
try{scene=makeJourneyWorld(canvas)}catch(e){console.error(e);$('glerror').hidden=false}
const fmt=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
const config=()=>Object.fromEntries(controls.map(k=>[k,$(k).value]));
function snap(s){
  return {cfg:s.cfg,t:s.t,x:s.x,z:s.z,v:s.v,a:s.a,turn:s.turn,contact:s.contact,done:s.done,out:s.out,mode:s.mode,why:s.why||'驶入南岸中心',
    observed:s.observed,points:s.points,echo:s.echo,range:s.range,signal:s.signal,gesture:s.gesture,indicator:s.indicator,
    light:J.light(s),pose:J.pose(s),bus:s.bus,actors:s.actors.map(a=>({...a})),minGap:s.minGap,maxBrake:s.maxBrake};
}
function build(){
  const s=J.create(config());frames=[snap(s)];
  while(!s.done){J.step(s);frames.push(snap(s))}
  // Time zero uses the first sensor sample so the parked display has live evidence.
  for(const key of ['observed','points','echo','range','signal','actors'])frames[0][key]=frames[1][key];
  journal=s.events;frame=0;clipEnd=null;
  const selector=$('episode');selector.replaceChildren();
  const episodes=[
    ['行人等到自车减速后过街',e=>e.who==='行人 P1',4,7],
    ['指挥员举臂与放行',e=>e.word==='手势确认',1,13],
    ['高速切入与后车反应',e=>e.who==='相邻车辆 A2',2,10],
    ['瓶颈请求与通行',e=>e.who==='自车 → 对向车',1,25],
    ['骑行者靠右',e=>e.who==='骑行者 B1',3,6],
    ['接触、双闪与后车停车',e=>e.who==='接触检测',3,10],
    ['限位柱前靠站',e=>e.word==='靠站完成',8,0]
  ];
  for(const [title,match,before,after] of episodes){
    const e=journal.find(match);if(!e)continue;
    const option=document.createElement('option');option.textContent=title;
    option.value=String(Math.max(0,Math.round((e.t-before)/J.dt)));
    option.dataset.end=String(Math.min(frames.length-1,Math.round((e.t+after)/J.dt)));
    selector.add(option);
  }
  $('seek').max=s.t;$('evaluation').replaceChildren();buildEvents();
  const route=$('route');route.replaceChildren();
  for(const leg of J.legs){
    const b=document.createElement('button'),idx=frames.findIndex(f=>f.x>=leg.at);
    b.innerHTML='<b>'+leg.name+'</b><span>'+(leg.at/1000).toFixed(2)+' km</span>';
    b.disabled=idx<0;b.title=leg.focus;b.onclick=()=>jump(idx);route.append(b);
  }
}
function buildEvents(){
  const list=$('events');list.replaceChildren();eventNodes=[];
  const visible=journal.filter(e=>filter==='all'||!['驾驶决策','自车外部提示','道路'].includes(e.who));
  visible.forEach(e=>{
    const button=document.createElement('button');button.innerHTML='<time>'+fmt(e.t)+'</time><b>'+e.who+'</b><span>'+e.word+'</span>';
    button.onclick=()=>jump(Math.round(e.t/J.dt));list.append(button);eventNodes.push([e,button]);
  });$('eventcount').textContent=visible.length+' 条 · 含后续事件';
}
function pause(){playing=false;cancelAnimationFrame(raf);carry=0}
function jump(idx){pause();clipEnd=null;frame=Math.max(0,Math.min(frames.length-1,idx));draw()}
function drawRadar(s){
  const w=radar.clientWidth,h=radar.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(radar.width!==Math.round(w*dpr)||radar.height!==Math.round(h*dpr)){radar.width=Math.round(w*dpr);radar.height=Math.round(h*dpr)}
  const g=radar.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  g.fillStyle='#152820';g.fillRect(0,0,w,h);
  const close=view==='surround'||s.x>4780,k=Math.min(w/(close?18:36),h/(close?21:102)),cx=w/2,cy=h*.73;
  const px=z=>cx+(z-s.z)*k,py=x=>cy-(x-s.x)*k;
  function line(x1,y1,x2,y2,color,width=1){g.beginPath();g.moveTo(x1,y1);g.lineTo(x2,y2);g.strokeStyle=color;g.lineWidth=width;g.stroke()}
  function rect(x,z,l,b,c){g.fillStyle=c;g.fillRect(px(z-b/2),py(x+l/2),b*k,l*k)}
  for(let i=-150;i<150;i+=5){line(px(i),0,px(i),h,'#284036');line(0,py(Math.floor(s.x/5)*5+i),w,py(Math.floor(s.x/5)*5+i),'#284036')}
  const rw=J.width(s.x);
  g.fillStyle='#354a40';g.fillRect(px(-rw),0,2*rw*k,h);
  for(const side of [-1,1]){line(px(side*rw),0,px(side*rw),h,'#90a898');for(let z=3.5;z<rw-.8;z+=3.5){g.setLineDash([7,7]);line(px(side*z),0,px(side*z),h,'#8d9b87');g.setLineDash([])}}
  line(px(0),0,px(0),h,'#b3a76f',1.5);
  if(Math.abs(s.x-82)<100)for(let z=-6.5;z<7;z+=.95)rect(82,z,3.2,.55,'#a8b7a7');
  for(const d of (close?[3,6,9]:[10,25,40,55])){
    g.beginPath();g.arc(cx,cy,d*k,0,Math.PI*2);g.strokeStyle='#b9c7b03d';g.stroke();
    g.fillStyle='#b6c5ae';g.font='9px Menlo,monospace';g.fillText(d+'m',cx+6,cy-d*k-2);
  }
  const tracks=[...s.observed].sort((a,b)=>b.x-a.x);
  for(const tr of tracks){
    const color=['bike','ped','officer'].includes(tr.kind)?'#f6bc7e':'#9ac7cf';
    rect(tr.x,tr.z,Math.max(.8,tr.l),Math.max(.7,tr.w),color);
    const sx=px(tr.z),sy=py(tr.x);if(sx>1&&sx<w-15&&sy>11&&sy<h+2){
      g.fillStyle='#dfe8d9';g.font='10px Menlo,monospace';g.fillText(tr.id,sx+4,sy-4);
      line(sx,sy,px(tr.z+tr.vz*.45),py(tr.x+tr.v*.45),color);
    }
  }
  for(const [x,z] of s.points){g.fillStyle='#eca75c';g.fillRect(px(z)-1,py(x)-1,2.4,2.4)}
  for(const e of s.echo){const a=e.i*Math.PI/6,ox=s.x+2.1*Math.cos(a),oz=s.z+.91*Math.sin(a);
    line(px(oz),py(ox),px(oz+Math.sin(a)*e.d),py(ox+Math.cos(a)*e.d),'#ccf79c',3)}
  rect(s.x,s.z,4.4,1.86,'#d3e9ad');rect(s.x+.3,s.z,1.7,1.46,'#5e7d69');
  g.fillStyle='#c7d1bf';g.font='10px sans-serif';g.fillText(close?'车身近场 · 前向 ↑':'融合俯视 · 前向 ↑',8,15);
}
function draw(){
  const s=frames[frame];if(!s)return;const road=J.leg(s.x);
  scene?.draw(s,view);if(perspective)drawFusedPerspective(radar,s);else drawRadar(s);
  document.querySelector('.dirtyLens').hidden=!(s.cfg.stress==='dirty'&&s.x>=1780&&s.x<2010&&view!=='chase');
  $('play').textContent=playing?'Ⅱ 暂停':s.done?'↻ 重播':frame?'▶ 继续':'▶ 发车';
  $('place').textContent=road.name;$('clock').textContent=fmt(s.t)+' / '+fmt(frames.at(-1).t);$('seek').value=s.t;
  $('weatherTag').textContent=timeNames[s.cfg.time]+' · '+weatherNames[s.cfg.weather];
  $('speed').textContent=(s.v*3.6).toFixed(1);$('mileage').textContent=(s.x/1000).toFixed(3)+' km';
  $('sourceCount').textContent=s.observed.length+' 个融合目标';
  $('mode').textContent=s.done||s.mode;$('reason').textContent=s.why;
  $('cue').textContent=[s.signal?s.signal+'灯':'',s.gesture,s.indicator].filter(Boolean).join(' · ')||'本帧无语义线索';
  $('out').textContent=s.out;$('bus').textContent=s.bus;
  const lastReply=journal.findLast(e=>e.t<=s.t&&['行人 P1','相邻车辆 A2','后车 F1','骑行者 B1','对向车','后车 R1','周边交通'].includes(e.who));
  $('reply').textContent=lastReply?fmt(lastReply.t)+' '+lastReply.word:'等待周边响应';
  $('viewInfo').textContent=view==='surround'?'四相机地面拼接 · 上方为车头':view==='driver'?'驾驶员眼点 · '+road.focus:'拖动环视 · '+road.focus;
  [...$('route').children].forEach((b,i)=>b.setAttribute('aria-current',String(road===J.legs[i])));
  $('measure').textContent=kitNames[s.cfg.kit]+' · 当前视觉量程 '+s.range.toFixed(1)+' m · 激光命中 '+s.points.length+' 束。';
  $('objects').innerHTML=s.observed.map(tr=>'<tr><td>'+tr.id+' '+(J.names[tr.kind]||'几何目标')+'</td><td>'+(tr.x-s.x).toFixed(1)+' / '+(tr.z-s.z).toFixed(1)+' m</td><td>'+tr.sources.join('＋')+'</td></tr>').join('')||'<tr><td colspan="3">当前无可见目标</td></tr>';
  const nearest=s.echo.reduce((a,e)=>!a||e.d<a.d?e:a,null);
  $('echo').textContent=nearest?'超声最近回波 '+nearest.d.toFixed(2)+' m，往返 '+nearest.ms.toFixed(2)+' ms。':s.cfg.kit==='full'?'超声探头在线，当前量程内没有命中。':'本方案未配备超声探头。';
  const active=eventNodes.findLast(([e])=>e.t<=s.t);
  eventNodes.forEach(item=>item[1].classList.toggle('here',item===active));
}
function tick(now){
  if(!playing)return;
  carry+=Math.min(1,(now-last)/1000)*Number($('rate').value);last=now;
  const steps=Math.floor(carry/J.dt);
  if(steps){
    carry-=steps*J.dt;const end=clipEnd??frames.length-1;frame=Math.min(end,frame+steps);
    if(frame===end){playing=false;clipEnd=null}
    draw();
  }
  if(playing)raf=requestAnimationFrame(tick);
}
$('play').onclick=()=>{if(playing)pause();else{if(frame===frames.length-1)frame=0;playing=true;last=performance.now();raf=requestAnimationFrame(tick)}draw()};
$('projection').onclick=()=>{perspective=!perspective;$('projection').textContent=perspective?'切换俯视':'切换立体';draw()};
$('reset').onclick=()=>jump(0);$('seek').oninput=()=>jump(Math.round(+$('seek').value/J.dt));
document.querySelectorAll('[data-camera]').forEach(b=>b.onclick=()=>{view=b.dataset.camera;document.querySelectorAll('[data-camera]').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));draw()});
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{filter=b.dataset.filter;document.querySelectorAll('[data-filter]').forEach(o=>o.setAttribute('aria-pressed',String(o===b)));buildEvents();draw()});
for(const id of controls)$(id).onchange=()=>{pause();build();draw()};
$('watchEpisode').onclick=()=>{
  const option=$('episode').selectedOptions[0];if(!option)return;
  jump(Number(option.value));clipEnd=Number(option.dataset.end);
  canvas.scrollIntoView({block:'center',behavior:'smooth'});
  if(frame<clipEnd)$('play').click();
};
$('critical').onclick=()=>{
  const key=$('stress').value;
  const idx=key==='impact'?frames.findIndex(f=>f.actors.some(a=>a.id==='R1')):frames.findIndex(f=>f.x>({traffic:1760,dirty:1778,loss:3427}[key]));
  jump(idx<0?frames.length-1:idx);canvas.scrollIntoView({block:'center',behavior:'smooth'});
};
$('compare').onclick=()=>{
  const rows=['vision','laser','full'].map(kit=>{
    const s=J.create({...config(),kit});let near=0,lidar=0;
    while(!s.done){J.step(s);if(s.echo.length)near+=J.dt;if(s.points.length)lidar+=J.dt;}
    return '<tr><td>'+kitNames[kit]+'</td><td>'+s.done+'</td><td>'+s.t.toFixed(1)+' s</td><td>'+s.minGap.toFixed(2)+' m</td><td>'+lidar.toFixed(1)+' s</td><td>'+near.toFixed(1)+' s</td></tr>';
  });
  $('evaluation').innerHTML='<table><caption>固定其余配置，从同一起点独立重放。命中时长指至少一束有回波的累计仿真时间。</caption><thead><tr><th>配置</th><th>终态</th><th>历时</th><th>最小净距</th><th>激光命中</th><th>超声命中</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
};
$('talkCompare').onclick=()=>{
  const rows=[['fleet','同车队'],['gateway','跨系统'],['off','无通信']].map(([link,name])=>{
    const s=J.create({...config(),link});let waiting=0,entered=null,exited=null;
    while(!s.done){
      J.step(s);if(s.mode==='瓶颈等待')waiting+=J.dt;
      
      if(s.x>=3430&&entered===null)entered=s.t;
      if(s.x>=3563&&exited===null)exited=s.t;
    }
    const ack=s.events.find(e=>e.who==='对向车 → 自车'&&e.word==='对向车确认让行');
    const rtt=ack&&s.request?(ack.t-s.request.t).toFixed(1)+' s':'无确认';
    return '<tr><td>'+name+'</td><td>'+rtt+'</td><td>'+waiting.toFixed(1)+' s</td><td>'+(exited!==null?(exited-entered).toFixed(1)+' s':'未通过')+'</td><td>'+s.done+'</td></tr>';
  });
  $('evaluation').innerHTML='<table><caption>相同工况，独立重跑三条通信链路。区间为 3.430–3.563 km。</caption><thead><tr><th>链路</th><th>请求至确认</th><th>本地等待策略时长</th><th>瓶颈区历时</th><th>全程终态</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
};
$('download').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({units:{t:'s',x:'m',z:'m',v:'m/s'},config:config(),result:frames.at(-1).done,events:journal,
    sensorSamples:frames.filter((s,i)=>!i||s.observed!==frames[i-1].observed).map(s=>({t:s.t,tracks:s.observed,lidar:s.points,ultrasonic:s.echo,visualRange:s.range,signal:s.signal,gesture:s.gesture,indicator:s.indicator})),
    trajectory:frames.map(s=>({t:s.t,x:+s.x.toFixed(2),z:+s.z.toFixed(2),v:+s.v.toFixed(2),mode:s.mode,reason:s.why,bus:s.bus,output:s.out,contact:s.contact?.id||null,
      actors:s.actors.map(a=>[a.id,+a.x.toFixed(2),+a.z.toFixed(2)]),targets:s.observed.map(t=>[t.id,t.sources])}))})],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='城乡联程-'+$('kit').value+'-'+$('stress').value+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){pause();draw()}});
canvas.addEventListener('orbit',()=>{if(view==='chase')draw()});
build();draw();new ResizeObserver(draw).observe(canvas);
