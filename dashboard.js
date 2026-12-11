(() => {
  let panel='navigation',worker=null,completed=0,failures=0,audio=null,osc=null,gain=null,audible=false;
  const panels=[...document.querySelectorAll('[data-panel]')];
  function open(id){
    panel=id;document.querySelector('.board').classList.toggle('wideScene',!id);for(const b of panels){const active=b.dataset.panel===id;b.setAttribute('aria-pressed',active);$(b.dataset.panel).hidden=!active}
    draw();
  }
  panels.forEach(b=>b.onclick=()=>open(b.dataset.panel===panel?'':b.dataset.panel));
  $('regionSelect').onchange=()=>{$('start').value=$('regionSelect').value;$('trip').value='auto';mapCenter=null;mapFactor=1;build();start();open('navigation')};
  $('metro').onclick=()=>{const b=$('metro');b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');draw()};
  $('boxes').onclick=()=>{const on=$('world').dataset.detect!=='on';$('world').dataset.detect=on?'on':'off';$('boxes').setAttribute('aria-pressed',on);$('boxes').textContent=on?'隐藏目标标注':'显示目标标注';draw()};
  $('hearEvent').onclick=()=>{
    let i=frames.findIndex(f=>f.siren?.identified);
    if(i<0){$('trip').value='rescue';if($('start').value!=='osm0'){$('start').value='round';$('stop').value='none';$('energy').value='normal'}build();i=frames.findIndex(f=>f.siren?.identified)}
    if(i>=0){jump(Math.max(0,i-8));start()}else $('acoustic').textContent='本趟没有声学观测';
  };
  $('cutaway').onclick=()=>document.querySelector('[data-view="inside"]').click();
  $('latency').oninput=()=>update(frames[idx]);
  $('sound').onclick=async()=>{
    if(!audio){audio=new AudioContext();osc=audio.createOscillator();gain=audio.createGain();gain.gain.value=0;osc.connect(gain);gain.connect(audio.destination);osc.start()}
    await audio.resume();audible=!audible;$('sound').textContent=audible?'关闭试听':'开启警笛试听';update(frames[idx]);
  };
  function rows(el,items){
    const frag=document.createDocumentFragment();for(const [label,value] of items){const row=document.createElement('div');row.className='readout';const a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=value;row.append(a,b);frag.append(row)}el.replaceChildren(frag);
  }
  function scope(s,observed){
    const cv=$('scope'),w=cv.clientWidth,h=cv.clientHeight,pr=Math.min(devicePixelRatio,1.5);
    if(cv.width!==Math.round(w*pr)||cv.height!==Math.round(h*pr)){cv.width=Math.round(w*pr);cv.height=Math.round(h*pr)}
    const g=cv.getContext('2d');g.setTransform(pr,0,0,pr,0,0);g.fillStyle='#182e35';g.fillRect(0,0,w,h);const cx=w/2,cy=h*.68,factor=Math.min(w*.45,h*.64)/48;
    g.save();g.translate(cx,cy);
    for(const d of [10,25,50]){g.strokeStyle='#3c555a';g.beginPath();g.arc(0,0,d*factor,0,2*Math.PI);g.stroke();g.fillStyle='#9aafb1';g.font='9px system-ui';g.fillText(d+' m',3,-d*factor)}
    g.fillStyle='#77b9ac27';g.beginPath();g.moveTo(0,0);g.arc(0,0,Math.min(80,s.viewRange)*factor,-2.25,-.89);g.closePath();g.fill();
    for(const a of observed){const dx=a.x-s.p.x,dz=a.pz-s.p.z,x=(-dx*Math.sin(s.p.ang)+dz*Math.cos(s.p.ang))*factor,y=-(dx*Math.cos(s.p.ang)+dz*Math.sin(s.p.ang))*factor;
      g.save();g.translate(x,y);g.rotate(a.ang-s.p.ang);g.fillStyle=['fire','ambulance'].includes(a.type)?'#ff985d':a.type==='ped'||a.type==='child'?'#f1c883':'#85cfd2';g.fillRect(-2,-3,4,['car','truck','fire','ambulance'].includes(a.type)?8:4);g.restore()}
    g.fillStyle='#d8f4db';g.fillRect(-3,-5,6,10);g.restore();
  }
  function navigation(s){
    const e=N.byId[s.id],next=N.byId[s.path[1]],remaining=Math.max(0,e.len-s.d);
    if(s.done)return '已到达终点';
    if(!next)return Math.round(remaining)+' m　到达目的地';
    const angle=N.sample(next,Math.min(8,next.len)).ang-N.sample(e,e.len-3).ang;
    const delta=Math.atan2(Math.sin(angle),Math.cos(angle));
    return (Math.abs(delta)<.4?'↑ 直行':delta>0?'↱ 右转':'↰ 左转')+'　'+Math.round(remaining)+' m　'+next.name;
  }
  function update(s){
    if(!s)return;
    const text=navigation(s),sig=s.actual!=='—'?s.actual:'',level=s.id==='bay'&&s.p.h<-.4?'B1 地库':s.id==='express'&&s.surface.includes('隧道')?'隧道':s.p.h>4?'高架':'地面';
    $('metro').hidden=s.cfg.start!=='osm0';$('maneuver').textContent=text;$('levelBadge').textContent=level+'　'+s.p.h.toFixed(1)+' m';
    $('hudGuide').textContent=text;$('hudSpeed').textContent=Math.round(s.v*3.6)+' km/h';
    $('hudAlert').textContent=s.siren?.identified?'紧急车辆接近':sig?'现场 '+sig:s.mode;
    document.querySelector('.steer').style.transform='rotate('+(-(s.steer||0)*8)+'rad)';
    if(audio){const live=audible&&playing&&!document.hidden&&s.siren;gain.gain.setTargetAtTime(live?.level*.065||0,audio.currentTime,.035);if(live)osc.frequency.setTargetAtTime(s.siren.hz,audio.currentTime,.02)}
    if(panel!=='perception'&&panel!=='systems')return;
    const targets=s.tracks.map(a=>({...a,range:Math.hypot(a.x-s.p.x,a.pz-s.p.z)})).sort((a,b)=>a.range-b.range);
    if(panel==='perception'){
      scope(s,targets);$('senseCount').textContent=targets.length+' 个融合目标';
      $('acoustic').textContent=s.siren?(s.siren.identified?'识别到交替双音':'采集声场')+' · '+s.siren.hz+' Hz · 双音频带能量占比 '+Math.round(s.siren.confidence*100)+'%':'车外声学 · 未检测到警笛';
      rows($('trackList'),targets.slice(0,10).map(a=>[a.id+' · '+a.source,a.range.toFixed(1)+' m']));
    }else{
      const steer=Math.round((s.steer||0)*180/Math.PI),delay=Number($('latency').value),a=4.6*Tp.climates[s.cfg.weather][2]*(s.cfg.body==='suv'?.92:1);
      rows($('hardware'),[['感知计算单元',targets.length+' 个目标'],['前轮转角',(steer>0?'右 ':steer<0?'左 ':'')+Math.abs(steer)+'°'],['纵向加速度',(s.accel||0).toFixed(2)+' m/s²'],['制动与挡位',(s.brake?'减速制动':s.v<.1?'保持静止':'驱动')+' · '+s.gear],['灯光与雨刷',s.equip.slice(0,2).join(' / ')],['动力系统',(s.cfg.power==='ev'?'电池':'燃油')+' '+s.energy.toFixed(1)+'%']]);
      $('brakingDistance').textContent='当前速度 '+(s.v*3.6).toFixed(1)+' km/h，延迟 '+delay.toFixed(1)+' s，按 '+a.toFixed(1)+' m/s² 减速，预计需 '+(s.v*delay+s.v*s.v/(2*a)).toFixed(1)+' m。';
      $('closeRange').textContent=targets.length?'最近目标　'+targets[0].id+' · 中心距 '+targets[0].range.toFixed(1)+' m':'近场暂无跟踪目标';
    }
  }
  $('probeRun').onclick=()=>{
    const btn=$('probeRun'),out=$('probeOut'),s=frames[idx];
    btn.disabled=true;out.textContent='计算中…';
    const job=new Worker('test-worker.js?v=urban-4');
    job.onmessage=({data})=>{if(data.error)out.textContent=data.error;else rows(out,data.rows);job.terminate();btn.disabled=false};
    job.onerror=()=>{job.terminate();btn.disabled=false;out.textContent='计算中断，可重试'};
    job.postMessage({probe:$('probe').value,weather:s.cfg.weather,period:s.cfg.period,signal:s.actual,speed:s.v*3.6,delay:Number($('latency').value)});
  };
  function stopTests(){worker?.terminate();worker=null;$('testStart').disabled=false;$('testStop').disabled=true}
  $('testStop').onclick=()=>{stopTests();$('testStatus').textContent='已停止，完成 '+completed+' / 12 趟'};
  $('testStart').onclick=()=>{
    stopTests();completed=0;failures=0;$('testRuns').replaceChildren();$('testStart').disabled=true;$('testStop').disabled=false;$('testStatus').textContent='后台仿真中…';
    worker=new Worker('test-worker.js?v=urban-4');
    worker.onerror=()=>{stopTests();$('testStatus').textContent='测试进程中断，可重新运行'};
    worker.onmessage=({data:r})=>{
      if(r.error){stopTests();$('testStatus').textContent=r.error;return}
      if(r.finished){stopTests();$('testStatus').textContent='完成 '+completed+' 趟 · '+(completed-failures)+' 趟通过 · '+failures+' 趟待复核';return}
      completed++;const ok=r.done&&!r.contacts.length&&!r.red;if(!ok)failures++;
      const b=document.createElement('button');b.className='testRow';b.textContent=(ok?'通过':'复核')+' · '+(r.c.start==='osm0'?'米特区':'多层路网')+' · '+Tp.climates[r.c.weather][0]+' · '+time(r.t)+(r.contacts.length?' · 接触 '+r.contacts.join('、'):'')+(r.red?' · 红灯越线 '+r.red:'')+(r.heard?' · 警笛已识别':'');
      b.onclick=()=>{for(const k of Object.keys(fields))$(k).value=k==='dest'&&r.c.start==='osm0'?'lot':r.c[k];$('seed').value=r.c.seed;$('regionSelect').value=r.c.start;mapCenter=null;build({});jump(Math.max(0,Math.round(((r.first??(r.done?0:r.t))-2)/Tp.dt)));start();open('perception')};
      $('testRuns').append(b);$('testStatus').textContent='已完成 '+completed+' / 12 趟';
    };
    worker.postMessage(cfg());
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&gain)gain.gain.setTargetAtTime(0,audio.currentTime,.02)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&panel!=='navigation')open('navigation')});
  window.updateCockpit=update;
  const legacy=new URLSearchParams(location.search).get('lab');open(({braking:'systems',junction:'perception',journey:'audit'})[legacy]||'navigation');
})();
