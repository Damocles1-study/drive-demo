const TrackingView = (() => {
  const el=id=>document.getElementById(id);
  const steps=[...document.querySelectorAll('[data-track-step]')];
  let cachedFrames, clips=[], saved;
  function heading(t){
    const directions=['东','东南','南','西南','西','西北','北','东北'];
    return directions[(Math.round(Math.atan2(t.vz,t.vx)/(Math.PI/4))+8)%8];
  }
  function describe(t,s){
    if(t.phase==='match'){
      const m=t.match;
      return '重新匹配 '+t.key+'。间隔 '+m.gap.toFixed(1)+' 秒，观测与预测相差 '+m.error.toFixed(1)+' 米，落在 '+m.gate.toFixed(1)+' 米匹配范围内。车型和航向相符，沿用原编号。';
    }
    if(t.phase==='predict'){
      const reason=t.obstruction?t.obstruction+' 挡住预测方向':'当前没有测量回波';
      let control='预测范围暂未进入跟车约束，本帧由“'+s.mode+'”控制。';
      if(t.cap!==null){
        const controlling=s.mode==='遮挡跟车控速'&&s.reason.includes(t.key);
        control='预测范围与本车道重叠，候选上限 '+(t.cap*3.6).toFixed(1)+' km/h。'+(controlling?'本帧采用此上限':'本帧由“'+s.mode+'”控制')+'，实际加速度 '+s.accel.toFixed(1)+' m/s²。';
      }
      const motion=Math.hypot(t.vx,t.vz)>.2?'按末次速度向'+heading(t)+'外推':'按末次低速估计位移';
      return reason+'。失去观测 '+t.age.toFixed(1)+' 秒，'+motion+' '+Math.hypot(t.px-t.x,t.pz-t.z).toFixed(1)+' 米，预测半径 '+t.radius.toFixed(1)+' 米。'+control;
    }
    return t.count===1?'首次观测，建立轨迹 '+t.key+'，等待下一帧估速。':'连续观测 '+t.key+'，估计速度 '+(Math.hypot(t.vx,t.vz)*3.6).toFixed(1)+' km/h。箭头表示按当前方向继续行驶两秒的位置。';
  }
  function paint(g,t,pt){
    g.save();
    const [x,y]=pt(t.px,t.pz),[xx,yy]=pt(t.px+t.radius,t.pz);
    g.strokeStyle=t.phase==='predict'?'#b96228':'#37777c';g.lineWidth=1.8;
    if(t.phase==='predict'){
      const last=pt(t.x,t.z);
      g.setLineDash([4,3]);g.beginPath();g.arc(x,y,Math.max(3,Math.hypot(xx-x,yy-y)),0,Math.PI*2);g.stroke();
      g.beginPath();g.moveTo(...last);g.lineTo(x,y);g.stroke();
    }
    if(t.phase==='match'){
      const m=t.match,[a,b]=pt(m.px,m.pz),[c,d]=pt(m.x,m.z),[r,h]=pt(m.px+m.gate,m.pz);
      g.strokeStyle='#b96228';g.setLineDash([3,3]);g.beginPath();g.arc(a,b,Math.max(3,Math.hypot(r-a,h-b)),0,2*Math.PI);g.stroke();
      g.beginPath();g.moveTo(a,b);g.lineTo(c,d);g.stroke();g.fillRect(c-2,d-2,4,4);
      g.strokeStyle='#37777c';
    }
    g.setLineDash([]);const [ex,ey]=pt(t.px+2*t.vx,t.pz+2*t.vz);
    g.beginPath();g.moveTo(x,y);g.lineTo(ex,ey);g.stroke();
    if(Math.hypot(ex-x,ey-y)>4){
      const a=Math.atan2(ey-y,ex-x);g.beginPath();g.moveTo(ex-5*Math.cos(a-.5),ey-5*Math.sin(a-.5));g.lineTo(ex,ey);g.lineTo(ex-5*Math.cos(a+.5),ey-5*Math.sin(a+.5));g.stroke();
    }
    g.fillStyle=g.strokeStyle;g.fillText(t.key,x+5,y-5);g.restore();
  }
  function indexClips(){
    const index=frameIndex();
    if(cachedFrames===index)return;
    cachedFrames=index;clips=[];
    for(let i=1;i<index.length;i++)for(const t of index[i].motorTracks){
      if(t.phase!=='match'||t.match.at!==index[i].t)continue;
      const prior=Math.round((t.seen-t.match.gap)/Tp.dt), lost=prior+1;
      const at=j=>index[j]?.motorTracks.find(v=>v.key===t.key);
      if(!at(prior)||!at(lost)||i-lost<2)continue;
      let predict=lost;
      for(let j=lost;j<i;j++){
        const v=at(j);
        if(!v?.obstruction)continue;
        if(!at(predict)?.obstruction||Math.abs(j-(lost+i)/2)<Math.abs(predict-(lost+i)/2))predict=j;
        if(v.age>=1.4&&index[j].mode==='遮挡跟车控速'&&index[j].reason.includes(t.key)){predict=j;break}
      }
      if(at(predict).obstruction)clips.push({key:t.key,seen:prior,predict,match:i});
    }
  }
  function episode(s){
    indexClips();
    const selected=s.motorTracks.find(t=>t.key===ObservationView.focus(s));
    return clips.find(c=>c.key===selected?.key&&playback.tick<=c.match+6)||clips.find(c=>playback.tick<=c.match+6)||clips.at(-1);
  }
  function show(c,i,play){
    jump(i);ObservationView.choose(c.key);
    if(play){el('rate').value='1';start()}
  }
  for(const button of steps)button.onclick=()=>{
    const c=episode(frames[playback.tick]);if(c)show(c,c[button.dataset.trackStep],false);
  };
  el('playTrack').onclick=()=>{
    const c=episode(frames[playback.tick]);if(c)show(c,Math.max(1,c.seen-10),true);
  };
  function launch(kind){
    if(!N.route.trackingLesson){
      saved={route:N.route,stage:N.stage,position:pendingTrip?.position??{tick:playback.tick,phaseUs:playback.phaseUs},overflowUs:pendingTrip?.overflowUs??0,config:cfg(),playing:willPlay(),rate:el('rate').value,arrival:{...arrival}};
    }
    const corner=kind==='corner';
    const coords=(corner?[[772.8338533030452,-687.7028486883064],[801.74,-701.43],[785.77,-731.28]]:[[-896.64,135.09],[-781.04,132.47]]).map(Routes.geo);
    const routeSteps=corner?[{name:'广东路',coords:coords.slice(0,2)},{name:'平望街',coords:coords.slice(1)}]:[{name:'延安中路',coords}];
    el('motion').value='path';el('weather').value='soft';el('period').value='day';el('sensor').value='fusion';el('trip').value='auto';
    if(el('world').dataset.look==='right')el('lookRight').click();
    if(el('world').dataset.detect!=='on')el('boxes').click();
    document.querySelector('[data-view="driver"]').click();
    activateRoute({source:'上海离线街图',start:coords[0],end:coords.at(-1),steps:routeSteps,trackingLesson:kind},0,false,1,0,{
      prepare(job){
        const c=episode(frames[0]);
        if(c){
          job.position={tick:Math.max(1,c.seen-10)};
          ObservationView.choose(c.key);
        }
      }
    });
    el('rate').value='1';
    document.querySelector('[data-app="perception"]').click();
  }
  el('trackingLesson').onclick=()=>launch('van');
  el('cornerLesson').onclick=()=>launch('corner');
  el('returnTrip').onclick=()=>{
    if(!saved)return;
    const prev=saved;saved=null;
    for(const k of Object.keys(fields))el(k).value=prev.config[k];
    el('rate').value=prev.rate;
    activateRoute(prev.route,prev.stage,false,prev.config.seed,prev.overflowUs,{
      arrival:prev.arrival,play:prev.playing,position:prev.position
    });
  };
  function update(s){
    const c=episode(s),id=ObservationView.focus(s);
    const t=s.motorTracks.find(v=>v.key===id);
    const phase=t&&({seen:'已观测',predict:'预测中',match:'重新匹配'})[t.phase];
    el('trackSteps').hidden=!c;el('returnTrip').hidden=!N.route.trackingLesson||!saved;
    for(const b of steps)b.setAttribute('aria-current',String(!!c&&t?.key===c.key&&t.phase===b.dataset.trackStep));
    const screen=el('cabTrack');screen.hidden=!t;
    screen.textContent=t?t.key+' '+phase+(t.phase==='predict'?' · '+t.age.toFixed(1)+' s':t.phase==='match'?' · 误差 '+t.match.error.toFixed(1)+' m':' · '+t.label):'';
    if(t?.phase==='predict'){
      el('cabNav').textContent='向'+heading(t)+'外推 · 预测半径 '+t.radius.toFixed(1)+' m';
      if(!s.siren?.identified)el('hudAlert').textContent=t.key+' 失去观测 · '+s.mode;
    }else if(t?.phase==='match'){
      el('cabNav').textContent='车型与航向相符 · 匹配范围 '+t.match.gate.toFixed(1)+' m';
      if(!s.siren?.identified)el('hudAlert').textContent=t.key+' 重现 · 沿用原轨迹';
    }
    const legend=el('trackLegend');legend.hidden=!t;
    if(t)legend.textContent=t.key+' · '+phase+'　'+(t.phase==='predict'?'虚线圈为预测范围 ±'+t.radius.toFixed(1)+' m，箭头沿末次估计方向。':t.phase==='match'?'新观测落入虚线匹配圈，位置误差 '+t.match.error.toFixed(1)+' m。':'实心点为车辆观测，箭头外推两秒。');
    el('trackReadout').textContent=t?t.key+' · '+t.label+'　'+describe(t,s):c?'本段有车辆从遮挡后重现。可按三个时刻查看，或连贯回放。':'选择一辆可见车辆跟踪，或选择街段演练，观察厢货或建筑遮挡前车后的变化。';
  }
  return {update,describe,paint};
})();
