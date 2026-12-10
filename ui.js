const byId = id => document.getElementById(id);
const speed = byId('speed'), delay = byId('delay'), canvas = byId('world');
let road='open', topView=false, running=false, state, frame, last, remainder=0;
function render(){
  drawWorld(canvas,state,topView);
  byId('time').textContent=state.t.toFixed(2)+' s';
  byId('velocity').textContent=(state.v*3.6).toFixed(1)+' km/h';
  byId('gap').textContent=(-state.x).toFixed(2)+' m';
  byId('phase').textContent=state.phase;
  byId('play').textContent=running?'Ⅱ 暂停':state.done?'↻ 再跑一次':state.t?'▶ 继续试验':'▶ 开始试验';
  byId('events').innerHTML=state.events.map(e=>'<div class="record"><b>'+e.phase+'</b><span>'+e.time.toFixed(2)+' s　 /　'+e.gap.toFixed(2)+' m</span></div>').join('')||'等待首次观测';
  byId('download').disabled=!state.done;
}
function reset(){
  cancelAnimationFrame(frame);running=false;remainder=0;
  state=Bench.create(road,+speed.value,+delay.value);
  byId('speedVal').textContent=speed.value+' km/h';
  byId('delayVal').textContent=(+delay.value).toFixed(1)+' s';
  for(const name of ['open','blind'])byId(name).setAttribute('aria-pressed',String(road===name));
  render();
}
function tick(now){
  remainder+=Math.min(.12,(now-last)/1000);last=now;
  while(remainder>=Bench.dt&&!state.done){Bench.step(state);remainder-=Bench.dt}
  if(state.done)running=false;
  render();
  if(running)frame=requestAnimationFrame(tick);
}
byId('play').onclick=()=>{
  if(running){cancelAnimationFrame(frame);running=false;render();return}
  if(state.done)reset();
  running=true;last=performance.now();render();frame=requestAnimationFrame(tick);
};
byId('reset').onclick=reset;
for(const name of ['open','blind'])byId(name).onclick=()=>{road=name;reset()};
for(const input of [speed,delay])input.oninput=()=>{byId('results').replaceChildren();reset()};
byId('view').onclick=()=>{
  topView=!topView;byId('view').textContent=topView?'切换轴测':'切换俯视';
  byId('viewLabel').textContent=topView?'俯视视图':'轴测视图';render();
};
byId('compare').onclick=()=>{
  const rows=['open','blind'].map(scene=>{
    const r=Bench.run(scene,+speed.value,+delay.value);
    return '<tr><td>'+(scene==='open'?'开阔':'遮挡')+'</td><td>'+r.phase+'</td><td>'+(-r.x).toFixed(2)+' m</td><td>'+(r.v*3.6).toFixed(1)+' km/h</td></tr>';
  });
  byId('results').innerHTML='<table><caption>'+speed.value+' km/h · 延迟 '+delay.value+' s</caption><thead><tr><th>条件</th><th>结局</th><th>余量</th><th>残速</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>';
};
byId('download').onclick=()=>{
  const csv='\uFEFFtime_s,gap_m,speed_mps,phase\r\n'+state.trace.map(row=>row.join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;
  a.download='止线-'+road+'-'+speed.value+'kmh-'+delay.value+'s.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
};
reset();
new ResizeObserver(()=>drawWorld(canvas,state,topView)).observe(canvas);
