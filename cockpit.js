const el=id=>document.getElementById(id);
const canvas=el('city'), sensorCanvas=el('perception');
let city;
try{city=makeCity(canvas)}catch(error){el('glerror').hidden=false;console.error(error)}
let perspective=true;
let frames=[],index=0,playing=false,rate=1,view='follow',last=0,acc=0,request=0;
const snapshot=s=>({...s,actors:s.actors.map(a=>({...a})),events:s.events.slice(),previous:undefined});
function build(){
  const s=Traffic.create(el('weather').value,el('algorithm').value,el('schedule').value);
  frames=[snapshot(s)];while(!s.done){Traffic.step(s);frames.push(snapshot(s))}
  el('seek').max=frames.at(-1).t;index=0;acc=0;
}
function drawSensor(s){
  const w=sensorCanvas.clientWidth,h=sensorCanvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(sensorCanvas.width!==Math.round(w*dpr)||sensorCanvas.height!==Math.round(h*dpr)){
    sensorCanvas.width=Math.round(w*dpr);sensorCanvas.height=Math.round(h*dpr);
  }
  const g=sensorCanvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  g.fillStyle='#15251f';g.fillRect(0,0,w,h);
  const scale=Math.min(w/41,h/49),cx=w*.5,cy=h*.72;
  const map=(x,z)=>[cx+(z-Traffic.lane)*scale,cy-(x-s.x)*scale];
  function rect(x,z,l,b,c){const [px,py]=map(x+l/2,z-b/2);g.fillStyle=c;g.fillRect(px,py,b*scale,l*scale)}
  function line(p,q,c,weight=1){
    g.beginPath();g.moveTo(...p);g.lineTo(...q);g.strokeStyle=c;g.lineWidth=weight;g.stroke();
  }
  for(let x=-80;x<110;x+=5)line(map(x,-80),map(x,80),'#24362e');
  for(let z=-75;z<80;z+=5)line(map(-90,z),map(110,z),'#24362e');
  rect(0,0,195,11.6,'#34473e');rect(0,0,11.6,144,'#34473e');
  for(const sign of [-1,1]){
    for(let i=10;i<=98;i+=5){rect(sign*i,0,2.7,.14,'#a0ab86');rect(0,sign*i,.14,2.7,'#a0ab86')}
    for(let i=-5;i<=5;i++){rect(sign*8,i,2.2,.54,'#708075');rect(i,sign*8,.54,2.2,'#708075')}
    for(const k of [-1,1]){
      rect(sign*55,k*5.8,97,.11,'#96a59a');rect(k*5.8,sign*55,.11,97,'#96a59a');
    }
  }
  for(const d of [10,20,30]){
    g.beginPath();g.arc(cx,cy,d*scale,0,2*Math.PI);g.strokeStyle='#98baa42e';g.lineWidth=1;g.stroke();
    const offset=Math.min(d*scale*.45,w*.31);
    g.fillStyle='#a0b4a4';g.font='9px Menlo,monospace';g.fillText(d+'m',cx+offset,cy-Math.sqrt((d*scale)**2-offset**2)-2);
  }
  // Show the next two seconds of constant-speed lane travel as a reference.
  rect(s.x+2.2+s.v,Traffic.lane,s.v*2,1.3,'#7ea584');
  for(const tr of s.tracks){
    const c=tr.type==='person'||tr.type==='bike'?'#f1b176':'#8cbccc';
    const past=frames[Math.max(0,index-14)]?.tracks.find(a=>a.id===tr.id);
    if(past)line(map(past.x,past.z),map(tr.x,tr.z),'#b3c9b7',1.5);
    rect(tr.x,tr.z,Math.max(tr.l,.8),Math.max(.7,tr.w),c);
    const pos=map(tr.x,tr.z);line(pos,map(tr.x+tr.vx*.8,tr.z+tr.vz*.8),c,1.25);
    const label=tr.id+' '+Traffic.types[tr.type];g.font='10px sans-serif';
    const lx=Math.max(2,Math.min(w-g.measureText(label).width-3,pos[0]+5));
    if(pos[0]>=0&&pos[0]<=w&&pos[1]>0&&pos[1]<h){
      g.lineWidth=3;g.strokeStyle='#1b2b24';g.strokeText(label,lx,pos[1]-5);
      g.fillStyle=c;g.fillText(label,lx,pos[1]-5);
    }
  }
  rect(s.x,Traffic.lane,4.4,1.9,'#c4e9aa');rect(s.x+.1,Traffic.lane,1.65,1.46,'#597e66');
  g.font='10px Menlo,monospace';g.fillStyle='#b3c8b6';g.fillText('车体坐标 · 前向 ↑',8,15);
}
const signalNames={green:'绿灯',red:'红灯',amber:'黄灯'};
function render(){
  const s=frames[index];if(!s)return;
  city?.draw(s,view);
  if(perspective)drawReconstruction(sensorCanvas,s);else drawSensor(s);
  const boxes=el('imageboxes');boxes.style.height=Math.max(55,Math.min(91,canvas.clientWidth*.12))+'px';
  if(city)drawImageBoxes(boxes,s);
  el('seek').value=s.t;el('clock').textContent=s.t.toFixed(1)+' / '+frames.at(-1).t.toFixed(1)+' s';
  el('play').textContent=playing?'Ⅱ 暂停':s.done?'↻ 重播':index?'▶ 继续':'▶ 开始试驾';
  el('speed').textContent=(s.v*3.6).toFixed(1);el('targets').textContent=s.tracks.length+' 个融合目标';
  const signal=Traffic.signal(s);el('signal').textContent='本向 · '+signalNames[signal];
  el('signal').style.color={green:'#a3e5aa',red:'#ffa79b',amber:'#f7cf80'}[signal];
  el('mode').textContent=s.mode;el('reason').textContent=s.reason;
  el('hudspeed').textContent=(s.v*3.6).toFixed(0)+' km/h';el('hudmode').textContent=s.mode;
  const cfg=Traffic.weather[s.condition];el('conditions').textContent=cfg.name+' · 观测 '+cfg.range+' m · 最大减速度 '+cfg.decel+' m/s²';
  if(el('observed').open){
    el('measurements').innerHTML=s.observations.map(m=>{
      const tr=s.tracks.find(o=>o.id===m.id);
      return '<tr><td>'+m.id+' '+Traffic.types[tr.type]+'</td><td>'+m.camera+'</td><td>'+m.pixels.toFixed(1)+' px</td><td>'+m.depth.toFixed(1)+' m</td><td>前 '+(tr.x-s.x).toFixed(1)+' / 右 '+(tr.z-Traffic.lane).toFixed(1)+' m</td></tr>';
    }).join('')||'<tr><td colspan="5">本帧暂无可见目标</td></tr>';
  }
  const log=el('log'),key=s.events.map(e=>e.t+' '+e.text).join('|');
  if(log.dataset.key!==key){
    log.replaceChildren(...s.events.slice().reverse().map(e=>{
      const row=document.createElement('button');row.className='event';row.onclick=()=>{pause();index=Math.round(e.t/Traffic.dt);render()};
      const time=document.createElement('time');time.textContent=e.t.toFixed(2)+' s';
      const detail=document.createElement('span');detail.textContent=e.text;row.append(time,detail);return row;
    }));log.dataset.key=key;
  }
}
function pause(){playing=false;cancelAnimationFrame(request);acc=0}
function tick(now){
  if(!playing)return;
  acc+=(now-last)*.001*rate;last=now;
  const count=Math.floor(acc/Traffic.dt);
  if(count>0){acc-=count*Traffic.dt;index=Math.min(frames.length-1,index+count);if(index===frames.length-1)playing=false;render()}
  if(playing)request=requestAnimationFrame(tick);
}
el('play').onclick=()=>{
  if(playing)pause();else{if(index===frames.length-1)index=0;playing=true;last=performance.now();request=requestAnimationFrame(tick)}
  render();
};
el('projection').onclick=()=>{perspective=!perspective;el('projection').textContent=perspective?'切换俯视':'切换立体';render()};
el('reset').onclick=()=>{pause();index=0;render()};
el('seek').oninput=()=>{pause();index=Math.min(frames.length-1,Math.round(+el('seek').value/Traffic.dt));render()};
el('rate').onclick=()=>{rate=rate===1?2:rate===2?.5:1;el('rate').textContent=rate+'×'};
document.querySelectorAll('[data-view]').forEach(btn=>btn.onclick=()=>{
  view=btn.dataset.view;document.querySelectorAll('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
  el('viewname').textContent=btn.textContent;el('orbitHint').hidden=view!=='follow';el('driverhud').hidden=view!=='driver';render();
});
for(const id of ['algorithm','weather','schedule'])el(id).onchange=()=>{pause();build();el('scores').replaceChildren();render()};
el('evaluate').onclick=()=>{
  const rows=['react','predict'].map(alg=>{
    const s=Traffic.run(el('weather').value,alg,el('schedule').value);
    return '<tr><td>'+(alg==='react'?'即时反应':'预测让行')+'</td><td>'+s.mode+'</td><td>'+s.t.toFixed(2)+' s</td><td>'+s.minGap.toFixed(2)+' m</td><td>'+s.peakBrake.toFixed(1)+' m/s²</td></tr>';
  });
  el('scores').innerHTML='<table><caption>'+Traffic.weather[el('weather').value].name+' · '+(el('schedule').value==='red'?'红灯':'绿灯')+'起步 · 至通过或接触</caption><thead><tr><th>策略</th><th>结果</th><th>历时</th><th>最小净距</th><th>峰值减速</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
};
el('export').onclick=()=>{
  const s=frames[index],url=URL.createObjectURL(new Blob([JSON.stringify({weather:s.condition,strategy:s.algorithm,signalSchedule:s.schedule,
    elapsedSeconds:s.t,status:s.mode,events:s.events,frames:frames.slice(0,index+1).map(f=>({t:f.t,x:f.x,speedMps:f.v,acceleration:f.a,
    phase:f.mode,reason:f.reason,signal:Traffic.signal(f),tracks:f.tracks,observations:f.observations}))},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='南岸路口-'+s.condition+'-'+s.algorithm+'-'+s.t.toFixed(2)+'s.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden&&playing){pause();render()}});
canvas.addEventListener('citychange',render);el('observed').ontoggle=render;
build();render();
new ResizeObserver(render).observe(canvas);
