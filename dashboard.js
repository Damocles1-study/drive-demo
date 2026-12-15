(() => {
  let panel='navigation',completed=0,failures=0,audio=null,osc=null,gain=null,audible=false;
  const panels=[...document.querySelectorAll('[data-panel]')];
  const lab=$('lab'),focus=$('focusScene'),menu=document.querySelector('.extraViews')
  function focusMode(on){
    const move=window.driveMotion?.measure();
    lab.classList.toggle('focused',on)
    focus.setAttribute('aria-pressed',on)
    focus.title=on?'退出专注模式 (Esc)':'专注模式'
    focus.setAttribute('aria-label',focus.title)
    if(on)focus.focus({preventScroll:true})
    move?.()
  }
  focus.onclick=()=>focusMode(!lab.classList.contains('focused'))
  document.addEventListener('click',e=>{if(!menu.contains(e.target))menu.open=false})
  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape'||document.querySelector('dialog[open]'))return
    if(list.classList.contains('unfolded')&&!lab.classList.contains('focused')){
      showPanels(false)
      more.focus()
    }else if(menu.open){
      menu.open=false
      menu.querySelector('summary').focus()
    }else if(lab.classList.contains('focused')){
      focusMode(false)
      focus.focus()
    }else return
    e.stopImmediatePropagation()
  },true)
  const list=$('panelList'),more=$('allPanels')
  function showPanels(expanded){
    more.setAttribute('aria-expanded',expanded)
    list.classList.toggle('unfolded',expanded)
    const active=list.querySelector('[aria-pressed=true]')
    if(!expanded&&active&&list.scrollWidth>list.clientWidth)
      list.scrollLeft=active.offsetLeft-(list.clientWidth-active.offsetWidth)/2
  }
  more.onclick=()=>showPanels(!list.classList.contains('unfolded'))
  $('overview').onclick=()=>open('')
  for(const b of panels){
    const close=document.createElement('button')
    close.className='closePanel'
    close.setAttribute('aria-label','收起面板')
    close.textContent='×'
    close.onclick=()=>{
      $('overview').click()
      $('overview').focus({preventScroll:true})
      document.querySelector('.dashNav').scrollIntoView({block:'nearest'})
    }
    $(b.dataset.panel).querySelector('.paneltitle').append(close)
  }
  function open(id){
    if(lab.classList.contains('focused'))focusMode(false)
    const move=window.driveMotion?.measure(panel,id);
    $('overview').setAttribute('aria-pressed',!id)
    panel=id;document.querySelector('.board').classList.toggle('wideScene',!id);for(const b of panels){const active=b.dataset.panel===id;b.setAttribute('aria-pressed',active);$(b.dataset.panel).hidden=!active}
    showPanels(false)
    if(id!=='navigation'&&$('navigation').classList.contains('expandedMap'))expandMap()
    move?.()
    draw();
  }
  panels.forEach(b=>b.onclick=()=>{
    open(b.dataset.panel===panel?'':b.dataset.panel);
    if(panel&&matchMedia('(max-width:760px)').matches)$(panel).scrollIntoView({block:'start'});
  });
  document.querySelectorAll('[data-app]').forEach(b=>b.onclick=()=>open(b.dataset.app));
  $('boxes').onclick=()=>{const on=$('world').dataset.detect!=='on';$('world').dataset.detect=on?'on':'off';$('boxes').setAttribute('aria-pressed',on);$('boxes').textContent=on?'隐藏识别标注':'显示识别标注';draw()};
  $('hearEvent').onclick=()=>{
    let i=frameIndex().findIndex(f=>f.siren?.identified);
    if(i<0){
      $('trip').value='rescue';
      build({play:true,prepare(job){
        const found=frameIndex().findIndex(f=>f.siren?.identified);
        if(found>=0)job.position={tick:Math.max(0,found-8)};
        else{job.play=false;$('acoustic').textContent='本趟没有声学观测'}
      }});
      return;
    }
    jump(Math.max(0,i-8));start();
  };
  $('cutaway').onclick=()=>document.querySelector('[data-view="inside"]').click();
  $('latency').oninput=()=>update(currentFrame());
  async function closeSound(){
    const context=audio;
    audible=false;
    $('sound').textContent='开启警笛试听';
    if(!context)return;
    osc?.stop();osc?.disconnect();gain?.disconnect();
    audio=osc=gain=null;
    if(context.state!=='closed')await context.close();
  }
  window.addEventListener('pagehide',closeSound);
  $('sound').onclick=async()=>{
    if(audio)return closeSound();
    let context;
    try{
      context=audio=new AudioContext();
      gain=context.createGain();gain.gain.value=0;
      osc=context.createOscillator();osc.connect(gain);gain.connect(context.destination);osc.start();
      await context.resume();
      if(audio!==context)return;
      audible=true;$('sound').textContent='关闭试听';update(currentFrame());
    }catch{
      if(context&&audio!==context)return;
      await closeSound();
      $('sound').textContent='试听不可用 · 重试';
    }
  };
  function rows(el,items){
    const frag=document.createDocumentFragment();for(const [label,value] of items){const row=document.createElement('div');row.className='readout';const a=document.createElement('span'),b=document.createElement('b');a.textContent=label;b.textContent=value;row.append(a,b);frag.append(row)}el.replaceChildren(frag);
  }
  // The bench has its own cursor. Only explicit audit links move the main replay.
  const choice=$('vehicleChoice'),slider=$('vehicleTick');
  DriveVehicle.maneuvers.forEach((name,i)=>choice.add(new Option(name,i)));
  function showTrial(){
    const test=DriveVehicle.vehicleTrial(+choice.value),list=test.frames;
    const energy=choice.value==='3'?DriveVehicle.energyTrace(list):null;
    $('gradeNote').hidden=!energy;
    slider.max=list.length-1;
    slider.value=Math.round(list.length*.45);
    slider.oninput=()=>{
      const tick=+slider.value,{state,grade,rise,error}=list[tick];
      const prev=list[Math.max(0,tick-1)].state;
      const canvas=$('vehiclePlot'),ctx=canvas.getContext('2d');
      const xs=list.map(f=>f.ref.x),zs=list.map(f=>f.ref.z);
      const x=Math.min(...xs),z=Math.min(...zs),w=Math.max(...xs)-x,h=Math.max(...zs)-z;
      const scale=Math.min(520/(w+6),218/(h+6));
      ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#ede8da';ctx.fillRect(0,0,560,250);
      ctx.translate(280-(x+w/2)*scale,125-(z+h/2)*scale);ctx.scale(scale,scale);
      for(const [field,color,width,count] of [['ref','#b6ad99',10,list.length],['state','#275d70',4,tick+1]]){
        ctx.beginPath();ctx.lineWidth=width/scale;ctx.strokeStyle=color;ctx.lineCap='round';
        for(const f of list.slice(0,count))ctx.lineTo(f[field].x,f[field].z);
        ctx.stroke();
      }
      ctx.translate(state.x,state.z);ctx.rotate(state.ang);
      ctx.fillStyle='#9c431c';ctx.fillRect(-2.25,-.96,4.5,1.92);
      ctx.fillStyle='#fff4ce';ctx.fillRect(.65,-.75,.62,1.5);
      for(const a of [-1.42,1.42])for(const b of [-.92,.92]){
        ctx.save();ctx.translate(a,b);if(a>0)ctx.rotate(state.steer);
        ctx.fillStyle='#2e2b28';ctx.fillRect(-.37,-.16,.74,.32);ctx.restore();
      }
      $('vehicleTime').textContent=(tick*.2).toFixed(1)+' s';
      rows($('vehicleStats'),[
        ['速度 · '+(test.direction<0?'倒车':'前进'),state.v.toFixed(2)+' m/s'],
        ['前轮转角 / 变化率',(state.steer*180/Math.PI).toFixed(1)+'° / '+((state.steer-prev.steer)/.2).toFixed(2)+' rad/s'],
        ['加速度',((state.v-prev.v)/.2).toFixed(2)+' m/s²'],
        ...(energy?[['坡度 / 爬升',grade*100+'% / '+rise.toFixed(2)+' m'],
          ['累计净耗电 / 同速平路',energy[tick].hillWh.toFixed(2)+' / '+energy[tick].flatWh.toFixed(2)+' Wh'],
          ['累计制动回收',energy[tick].regenWh.toFixed(2)+' Wh']]:[]),
        ['横偏 / 全程 RMS',error.toFixed(3)+' / '+test.rms.toFixed(3)+' m']]);
    };
    slider.oninput();
  }
  choice.onchange=showTrial;
  showTrial();
  $('vehicleCheck').onclick=()=>{
    if(!run||pendingTrip)return;
    const samples=frameIndex(),c=run.cfg;
    const up=1.8*({front:.93,rear:.86,all:1}[c.drive]),down=4.6*Tp.climates[c.weather][2]*(c.body==='suv'?.92:1);
    const out=$('vehicleReport');
    if(samples.some(s=>s.gear==='R')){out.textContent='本段含倒车，暂不支持整段复算。';return}
    const report=DriveVehicle.auditVehicle(samples,up,down),f=report.feedback;
    let peak=0,peakTick=0,squares=0,over=0;
    if(run.motion){
      for(let i=1;i<samples.length;i++){
        const {id,d,p}=samples[i],q=N.drivingPoint(N.byId[id],d);
        const error=Math.abs((p.z-q.z)*Math.cos(q.ang)-(p.x-q.x)*Math.sin(q.ang));
        squares+=error*error;
        if(error>.3)over++;
        if(error>peak){peak=error;peakTick=i}
      }
    }
    const end=N.roads.at(-1),goal=N.drivingPoint(end,end.len),last=samples.at(-1);
    const sweep=run.motion&&DriveVehicle.auditFootprint(N.roads,StreetLife.signals,StreetLife.phase,samples,c.body==='suv'?2.05:1.92);
    const yaw=last.p.ang-goal.ang;
    rows(out,[...(run.motion?[
      ['车身积分 · 车道横向 RMS',Math.sqrt(squares/Math.max(1,samples.length-1)).toFixed(3)+' m'],
      ['绝对横偏超过 0.30 m',over+' 帧'],
      ...(c.motion==='terminal'?[['终点急弯',run.motion.remaining!=null?'已按满舵圆弧对准':'未触发满舵对准']]:[]),
      ['车身超出推算路幅',sweep.outside+' 帧'],
      ['超出路线首尾截面',sweep.caps+' 帧'],
      ['前角过线 / 红灯',sweep.corners+' / '+sweep.red.length+' 次'],
      ['黄灯前角 / 涉及停止线',sweep.yellow.length+' 次 / '+new Set(sweep.yellow.map(q=>q.id)).size+' 条'],
      ['两前角均未检出的停止线',sweep.missed.length+' 条'],
      ...(run.done?[['停车航向偏差',Math.abs(Math.atan2(Math.sin(yaw),Math.cos(yaw))*180/Math.PI).toFixed(1)+'°']]:[]),
      [run.done?'停车点距终点':'未完成 · 距终点',Math.hypot(last.p.x-goal.x,last.p.z-goal.z).toFixed(2)+' m']
    ]:[]),['记录 · 约束超限帧',report.issues.length+' / '+(samples.length-1)],
      ['最大转角速率',report.maxRate.toFixed(3)+' rad/s'],
      ['最大加速 / 减速',report.maxAccel.toFixed(2)+' / '+report.maxBrake.toFixed(2)+' m/s²'],
      ['照搬转角 · 横向 RMS',report.rms.toFixed(2)+' m'],
      ['加入反馈 · 横向 RMS',f.rms.toFixed(3)+' m'],
      ['反馈末速 / 续刹路程',f.endSpeed.toFixed(2)+' m/s / '+f.stopDistance.toFixed(2)+' m']]);
    function locate(label,tick){
      const b=document.createElement('button');
      b.textContent=label+' · '+samples[tick].t.toFixed(1)+' s';
      b.onclick=()=>jump(tick);out.append(b);
    }
    if(run.motion)locate('车道横偏峰值 '+peak.toFixed(2)+' m',peakTick);
    if(sweep){
      const note=document.createElement('p');
      note.textContent='按推算路幅每步四等分检查车身九点。首尾截面单列。两前角分别计次，按步末灯色复核。停车误差小也可能越界。';
      out.append(note);
      if(sweep.first)locate('首次路幅警示',sweep.first.tick);
      if(sweep.red.length)locate('首次前角红灯越线',sweep.red[0].tick);
      if(sweep.yellow.length)locate('首次前角黄灯越线',sweep.yellow[0].tick);
    }
    if(report.issues.length)locate('首次超限',report.issues[0].tick);
    locate('反馈横偏峰值 '+f.peak.toFixed(2)+' m',f.tick);
  };
  document.addEventListener('tripbuild',()=>$('vehicleReport').replaceChildren());
  const turnCursor=$('turnCursor');
  function clearTurn(){
    $('turnResult').hidden=true;
    $('turnStatus').textContent='';
    turnCursor.oninput=$('turnLocate').onclick=null;
  }
  function plotTurn(result,original){
    const {entry,exit,best,target,width}=result;
    const steps=DriveVehicle.holdShifts(best.frames,+$('turnWait').value);
    const occupied=steps.map(f=>exit.divided&&DriveVehicle.oppositeOverlap(f.state,width,exit));
    const count=occupied.filter(Boolean).length;
    const canvas=$('turnPlot'),g=canvas.getContext('2d');
    const corners=[];
    const strips=[entry,exit].map(r=>{
      const c=Math.cos(r.ang),s=Math.sin(r.ang),points=[];
      for(const [u,v] of [[0,-1],[r.len,-1],[r.len,1],[0,1]]){
        points.push({x:r.x+u*c-v*r.half*s,z:r.z+u*s+v*r.half*c});
      }
      corners.push(...points);
      return points;
    });
    const xs=corners.map(q=>q.x),zs=corners.map(q=>q.z);
    const left=Math.min(...xs),top=Math.min(...zs),w=Math.max(...xs)-left,h=Math.max(...zs)-top;
    const scale=Math.min(604/(w+6),380/(h+6));
    const line=(points,color,weight,fill)=>{
      g.beginPath();
      for(const p of points)g.lineTo(p.x,p.z);
      if(fill){g.closePath();g.fillStyle=fill;g.fill()}
      g.strokeStyle=color;g.lineWidth=weight/scale;g.stroke();
    };
    $('turnResult').hidden=false;
    turnCursor.max=steps.length-1;
    const reverse=steps.findIndex(f=>f.direction<0&&f.state.v>0);
    turnCursor.value=reverse>=0?reverse:steps.length-1;
    turnCursor.oninput=()=>{
      const tick=+turnCursor.value,{state:p,direction}=steps[tick];
      g.setTransform(1,0,0,1,0,0);g.fillStyle='#e8dfcb';g.fillRect(0,0,640,416);
      g.translate(320-(left+w/2)*scale,208-(top+h/2)*scale);g.scale(scale,scale);
      for(const strip of strips)line(strip,'#fffaf0',1,'#fffaf0');
      if(exit.divided){
        const [a,b,c,d]=strips[1],mid=(u,v)=>({x:(u.x+v.x)/2,z:(u.z+v.z)/2});
        line([a,b,mid(b,c),mid(a,d)],'#ad6856',1,occupied[tick]?'#e9ab95':'#f5d5c8');
      }
      g.setLineDash([.36,.25]);line(original,'#887966',3);g.setLineDash([]);
      g.lineCap='round';
      for(let i=1;i<steps.length;i++)line([steps[i-1].state,steps[i].state],steps[i].direction<0?'#b55624':'#22667a',5);
      g.beginPath();g.arc(target.x,target.z,.34,0,Math.PI*2);g.strokeStyle='#23624f';g.lineWidth=3/scale;g.stroke();
      g.translate(p.x,p.z);g.rotate(p.ang);
      g.fillStyle=direction<0?'#b55624':'#19495c';g.fillRect(-2.25,-width/2,4.5,width);
      g.fillStyle='#fff4ce';g.fillRect(.55,-.73,.67,1.46);
      for(const x of [-1.42,1.42])for(const z of [-width/2,width/2]){
        g.save();g.translate(x,z);if(x>0)g.rotate(p.steer);g.fillStyle='#302c25';g.fillRect(-.4,-.12,.8,.24);g.restore();
      }
      $('turnOverlap').textContent=exit.divided?
        '粉色为出口推算对向半幅，含路口重叠区。共 '+count+' 帧重叠，当前'+(occupied[tick]?'有':'无')+'重叠。路权未知。':
        '出口未划分对向半幅，路权未知。';
      $('turnTime').textContent=(tick*.2).toFixed(1)+' s · '+(direction<0?'R':'D')+' · '+p.v.toFixed(2)+' m/s'+(steps[tick].waiting?' · 等待换挡':'');
    };
    turnCursor.oninput();
    const end=steps.at(-1).state;
    rows($('turnMetrics'),[
      ['倒车距离',best.reversed.toFixed(2)+' m'],
      ['车心距原终点',Math.hypot(end.x-result.goal.x,end.z-result.goal.z).toFixed(2)+' m'],
      ['停车航向差 / 前轮转角',(best.yaw*180/Math.PI).toFixed(1)+'° / '+end.steer.toFixed(2)+' rad'],
      ['试算用时（仿真）',((steps.length-1)*.2).toFixed(1)+' s']
    ]);
    $('turnLocate').onclick=()=>jump(result.tick);
  }
  function tryTurn(){
    clearTurn();
    const status=$('turnStatus'),c=run?.cfg;
    if(pendingTrip||!run?.done||!run.motion){
      status.textContent='请在自车运动中选择车身积分并等待到达，或切换到上方示例。';
      return;
    }
    const e=N.roads.at(-1),data=frameIndex(),center=$('turnTarget').value==='center';
    const result=DriveVehicle.searchTurn(N.roads,data,N.drivingPoint(e,e.len),c.body==='suv'?2.05:1.92,
      1.8*({front:.93,rear:.86,all:1}[c.drive]),4.6*Tp.climates[c.weather][2]*(c.body==='suv'?.92:1),
      center,$('turnDirection').value==='both');
    if(!result){status.textContent='本段末尾没有符合试算条件的短出口急弯。可切换到上海示例。';return}
    const {stats,best,tick}=result;
    status.textContent='共试算 '+(stats.forward+stats.reverse)+' 条，'+stats.length+' 条长度不符，'+stats.road+' 条未通过路幅检查，'+stats.pose+' 条停车未对准。';
    if(!best){status.textContent+='本组候选无解。';return}
    status.textContent+=stats.accepted+' 条通过。'+(center?'允许车头超出末端截面，未核实前方空间。':'停车目标设在原终点前 2.35 米。');
    plotTurn(result,data.slice(tick).map(f=>f.p));
  }
  $('turnExample').onclick=async()=>{
    const route=Routes.offline([121.456,31.220],[121.477,31.234]);
    for(const key of Object.keys(fields))$(key).value=Tp.defaults[key]??$(key).options[0].value;
    $('motion').value='terminal';$('meeting').value='priority';$('comfort').value=2;
    $('turnExample').disabled=true;
    try{
      if(await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false}))tryTurn();
    }finally{$('turnExample').disabled=false}
  };
  $('turnSearch').onclick=$('turnTarget').onchange=$('turnWait').onchange=$('turnDirection').onchange=tryTurn;
  document.addEventListener('tripbuild',clearTurn);
  let gridMode=false;
  for(const [button,grid] of [[$('scopeGrid'),true],[$('scopeField'),false]])button.onclick=()=>{
    gridMode=grid;$('scopeGrid').setAttribute('aria-pressed',grid);$('scopeField').setAttribute('aria-pressed',!grid);
    $('scopeKey').textContent=grid?'每格 2 m。浅蓝为射线经过，橙色为命中，深灰为未观测。':'浅蓝扇面为可见区域，蓝点为命中边界，橙色为关注对象。';draw();
  };
  function scope(s,observed){
    const cv=$('scope'),w=cv.clientWidth,h=cv.clientHeight,pr=Math.min(devicePixelRatio,1.5);
    if(cv.width!==Math.round(w*pr)||cv.height!==Math.round(h*pr)){cv.width=Math.round(w*pr);cv.height=Math.round(h*pr)}
    const g=cv.getContext('2d');g.setTransform(pr,0,0,pr,0,0);g.fillStyle='#182e35';g.fillRect(0,0,w,h);const cx=w/2,cy=h*.68,factor=Math.min(w*.45,h*.64)/48;
    g.save();g.translate(cx,cy);
    for(const d of [10,25,50]){g.strokeStyle='#3c555a';g.beginPath();g.arc(0,0,d*factor,0,2*Math.PI);g.stroke();g.fillStyle='#9aafb1';g.font='9px system-ui';g.fillText(d+' m',3,-d*factor)}
    const cs=Math.cos(s.p.ang),sn=Math.sin(s.p.ang);
    if(gridMode&&s.sight){
      const free=new Set(),occupied=new Set(),origin=s.sight.origin;
      const cell=(x,z)=>Math.floor((-(x-s.p.x)*sn+(z-s.p.z)*cs)/2)+','+Math.floor(((x-s.p.x)*cs+(z-s.p.z)*sn)/2);
      for(const ray of s.sight.rays){
        for(let m=0;m<ray.distance;m++){const t=m/ray.distance;free.add(cell(origin.x+(ray.x-origin.x)*t,origin.z+(ray.z-origin.z)*t))}
        if(ray.id)occupied.add(cell(ray.x,ray.z));
      }
      for(const a of observed)occupied.add(cell(a.x,a.pz));
      for(const [cells,color] of [[free,'#83a6b9'],[occupied,'#e5985d']]){
        g.fillStyle=color;for(const key of cells){const [x,z]=key.split(',').map(Number);
          g.fillRect(x*2*factor,-(z+1)*2*factor,Math.max(1,2*factor-.6),Math.max(1,2*factor-.6))}
      }
    }else ObservationView.paint(g,s,(x,z)=>[(-(x-s.p.x)*sn+(z-s.p.z)*cs)*factor,(-(x-s.p.x)*cs-(z-s.p.z)*sn)*factor]);
    if(gridMode){
      const track=s.motorTracks.find(t=>t.key===ObservationView.focus(s));
      if(track)TrackingView.paint(g,track,(x,z)=>[(-(x-s.p.x)*sn+(z-s.p.z)*cs)*factor,(-(x-s.p.x)*cs-(z-s.p.z)*sn)*factor]);
    }
    for(const a of observed){const dx=a.x-s.p.x,dz=a.pz-s.p.z,x=(-dx*Math.sin(s.p.ang)+dz*Math.cos(s.p.ang))*factor,y=-(dx*Math.cos(s.p.ang)+dz*Math.sin(s.p.ang))*factor;
      g.save();g.translate(x,y);g.rotate(a.ang-s.p.ang);g.fillStyle=['fire','ambulance'].includes(a.type)?'#ff985d':a.type==='ped'||a.type==='child'?'#f1c883':'#85cfd2';g.fillRect(-2,-3,4,['car','truck','fire','ambulance'].includes(a.type)?8:4);g.restore()}
    g.fillStyle='#d8f4db';g.fillRect(-3,-5,6,10);g.restore();
  }
  function navigation(s){
    const e=N.byId[s.id],next=N.byId[s.path[1]],remaining=Math.max(0,e.len-s.d);
    if(s.done)return N.stage+1<N.stages.length?'接续下一段路线':'已到达终点';
    if(!next)return Math.round(remaining)+(N.stage+1<N.stages.length?' m　继续沿路线行驶':' m　到达目的地');
    const angle=N.sample(next,Math.min(8,next.len)).ang-N.sample(e,e.len-3).ang;
    const delta=Math.atan2(Math.sin(angle),Math.cos(angle));
    return (Math.abs(delta)<.4?'↑ 直行':delta>0?'↱ 右转':'↰ 左转')+'　'+Math.round(remaining)+' m　'+next.name;
  }
  // Score a separate replay in batches. Never page the entire drive back into
  // the cockpit's checkpoint cache or write audit events into the simulation.
  const scan=$('scanTrip'),info=$('scanInfo'),scanRows=$('scanRows');
  const decisions=$('driverMoments'),summary=$('driverTotals');
  function driverName(a){
    if(a.cross!==undefined)return a.id+' · '+a.color+'灯';
    if(a.narrow!==undefined||a.type==='ebike'||a.type==='dog')return a.id;
    return (a.direction>0?'同向':a.direction<0?'对向':'')+
      (a.type==='car'?'轿车':a.type==='ambulance'?'救护车':'行人')+' '+a.id.replace(/^\D+/,'');
  }
  function showDrivers(s){
    const box=$('driverLab');
    const world=['world','junction','crosswalk','priority'].includes(s.cfg.meeting);
    box.hidden=!world&&s.cfg.meeting!=='traffic';
    $('worldNote').hidden=!world;
    $('worldNote').textContent=s.cfg.meeting==='priority'?
      '持续模拟范围外交通。对向车离开后，按原回环间隔从模拟入口生成新车，场外路径未建模。上海连续预演会在原段界交接路网。':
      '全段交通实验会持续模拟显示范围外的角色，复核也包括这些角色。对向车沿假设的 30 米入口驶回，循环中另有 130 米未建模。定位按钮优先显示近处决策。';
    if(box.hidden||panel!=='audit'||!$('contactAudit').open)return;
    const note=$('crossNote');
    note.hidden=!['junction','crosswalk','priority'].includes(s.cfg.meeting);
    if(!note.hidden&&!pendingTrip){
      const {rows,plans}=StreetLife.junctions(run.cfg.meeting==='priority'),cars=run.life.crossings;
      note.textContent=rows.length?'本段 '+rows.length+' 个多臂路口中，'+plans.length+' 个接入横向来车，'+
        cars.filter(c=>c.grant).length+' 辆获准，'+cars.filter(c=>c.clear).length+' 辆驶离。'+
        '横向绿灯与主路绿灯相隔 19 秒，使用仿真位置检查净空。下方路口列表列出未接入原因。':
        '本段没有可匹配的上海离线路口，沿用全段交通。';
      if(run.life.requests){
        const requests=run.life.requests;
        note.textContent+=' 无信号窄道共 '+requests.length+' 处，'+requests.filter(c=>c.grant).length+
          ' 辆获准，'+requests.filter(c=>c.clear).length+' 辆驶离。主路先行，来车在场外等待，使用仿真真值。短路臂按切线外推。';
      }
      if(plans.length){
        const open=cars.filter(c=>!c.clear);
        if(open.length)note.textContent+=' 末帧还有 '+open.filter(c=>!c.grant).length+' 辆未获准、'+open.filter(c=>c.grant).length+' 辆获准后尚未驶离。';
        if(s.cfg.meeting==='crosswalk'||s.cfg.meeting==='priority'){
          const attempts=run.life.users.filter(u=>u.placement);
          note.textContent+=' 开局前检查整圈都与横向车道冲突的过街路径，共 '+attempts.length+' 条，调整 '+attempts.filter(u=>u.placement.shift).length+' 条。位置为仿真假设。';
        }
      }
    }
    const lines=s.actors.filter(a=>a.narrow!==undefined||a.cross!==undefined||a.direction||a.crossWait||a.extra||a.shift!==undefined).map(a=>{
      const target=a.crossWait||a.target;
      const peer=s.actors.find(q=>q.id===target);
      return driverName(a)+'　'+(a.crossWait?'等待过街':a.action)+
        (target?' · '+(peer?driverName(peer):target):'')+'　'+Math.abs(a.speed).toFixed(1)+' m/s'+
        (a.shift?' · 沿主路向'+(a.shift>0?'前':'后')+'移 '+Math.abs(a.shift).toFixed(1)+' 米':'')+(a.extra?' · 每圈多走 '+a.extra.toFixed(2)+' 米':'');
    });
    $('driverNow').textContent=lines.join('\n')||'当前没有活跃机动车或等候行人';
  }
  $('contactAudit').ontoggle=()=>showDrivers(currentFrame());
  // Count nose crossings from consecutive positions, independently of
  // controller actions. Never connect across disappearance or re-entry.
  function driverReview(world){
    const lines=StreetLife.signals.map(q=>{
      const offset=N.roads.slice(0,q.edge.index).reduce((n,e)=>n+e.len,0);
      return {forward:offset+q.d,reverse:offset+q.reverse,phase:q.offset};
    });
    const first=new Map();
    const plans=run.life.crossings?StreetLife.junctions(run.cfg.meeting==='priority').plans:[];
    const edgeAudit=plans.length?DriveLanes.createEdgeAudit(plans,N.roads,DriveChecks.sizes):null;
    let side=0,sideRed=0,sideYellow=0;
    let last=new Map(),outside=0,red=0,passes=0,yellow=0,entries=0;
    function add(f,tick){
      const next=new Map();
      edgeAudit?.add({...f,actors:f.actors.concat(f.outside)},tick);
      outside+=f.outside?.length||0;
      for(const a of f.actors){
        const action=a.crossWait?'等待过街':a.action;
        if(action&&!['进入','起步','巡航'].includes(action)&&!first.has(action))first.set(action,tick);
      }
      for(const a of world?f.actors.concat(f.outside):f.actors){
        if(a.cross!==undefined){
          const old=last.get(a.id);
          next.set(a.id,a.progress);
          if(old!==undefined&&old< -2.2&&a.progress>=-2.2){
            side++;
            const color=StreetLife.phase(f.t,plans[a.cross].offset+19).color;
            if(color==='红')sideRed++;
            if(color==='黄')sideYellow++;
            if(!first.has('横向越线'))first.set('横向越线',tick);
          }
          continue;
        }
        if(!a.direction)continue;
        const at=a.d+a.origin,old=last.get(a.id);
        next.set(a.id,at);
        if(old===undefined){entries++;continue}
        const dir=Math.sign(at-old),half=DriveChecks.sizes[a.type][0]/2;
        if(!dir)continue;
        for(const q of lines){
          const line=dir>0?q.forward:q.reverse;
          if(dir*(line-old)<=half||dir*(line-at)>half)continue;
          passes++;
          const color=StreetLife.phase(f.t,q.phase).color;
          if(color==='红')red++;
          if(color==='黄')yellow++;
          if(color!=='绿'&&!first.has(color+'灯越线'))first.set(color+'灯越线',tick);
        }
      }
      last=next;
    }
    function render(){
      summary.textContent=(world?'显示范围外累计 '+outside+' 个对象帧。':'')+
        (plans.length?'主路':'')+'机动车进入 '+entries+' 次，拒绝生成 '+run.life.rejected+' 车步。'+(world?'全段':'连续可见时')+'越线 '+
        passes+' 次，其中黄灯 '+yellow+' 次、红灯 '+red+' 次。'+
        (plans.length?'横向越线 '+side+' 次，其中黄灯 '+sideYellow+' 次、红灯 '+sideRed+' 次。':'')+
        '点击下方按钮查看首次记录。';
      if(edgeAudit){
        const edges=edgeAudit.report();
        summary.textContent+=' 按路口和车辆类别计，原路幅警示 '+edges.length+' 组。补查主路相邻线段和折点后，'+
          edges.filter(e=>!e.outside).length+' 组仅因覆盖不足，'+edges.filter(e=>e.outside).length+
          ' 组仍越出推算路幅。未核实现场路缘。';
        for(const key of ['covered','join','outside']){
          const hit=edges.map(e=>e[key]).filter(Boolean).sort((a,b)=>a.tick-b.tick)[0];
          if(hit)first.set((key==='covered'?'原路幅覆盖不足':key==='join'?'主路折点连接':'推算路幅外')+' · '+hit.id,hit.tick);
        }
      }
      for(const [action,tick] of first){
        const b=document.createElement('button');
        b.textContent=action+' · '+playback.simSeconds(tick/5).toFixed(1)+' s';
        b.dataset.tick=tick;b.onclick=()=>jump(tick);
        decisions.append(b);
      }
    }
    return {add,render};
  }
  let scanning,serial=0;
  function cancelScan(){
    scanning?.abort();scanning=null;
    decisions.replaceChildren();summary.textContent='复核本段后，可定位每种决策首次出现的时刻。';
    scan.textContent='复核本段';info.textContent='';scanRows.replaceChildren();
  }
  document.addEventListener('tripbuild',cancelScan);
  scan.onclick=async()=>{
    if(scanning){cancelScan();return}
    if(pendingTrip||!run)return;
    cancelScan();
    const controller=scanning=new AbortController();
    const audit=DriveLanes.createAudit(DriveChecks.sizes);
    const world=['world','junction','crosswalk','priority'].includes(run.cfg.meeting);
    const review=world||run.cfg.meeting==='traffic'?driverReview(world):null;
    const index=frameIndex();
    scan.textContent='停止复核';
    info.textContent='正在重算本段…';
    try{
      const storage={frames:[],append(batch){
        for(const f of batch){
          const ref=index[this.frames.length];
          if(!ref||ref.id!==f.id||ref.t!==f.t||ref.p.x!==f.p.x||ref.p.z!==f.p.z)
            throw Error('复算轨迹不一致');
          if(world&&!Array.isArray(f.outside))throw Error('缺少显示范围外的交通记录，请刷新后重试');
          audit.add(world?{...f,actors:f.actors.concat(f.outside)}:f);review?.add(f,this.frames.length);
          this.frames.push(f.t);
        }
      }};
      await DriveChunks.loadReplay({...tripInput,auditWorld:world,runId:'audit-'+(++serial)},controller.signal,
        n=>info.textContent='已核查 '+n+' / '+index.length+' 帧',storage);
      if(controller!==scanning)return;
      const r=audit.report();
      if(r.frames!==index.length)throw Error('复算帧数不一致');
      review?.render();
      const hits=r.findings.filter(e=>e.kind!=='uncertain');
      info.textContent=r.frames+' 帧 · 共 '+hits.length+' 对接触，其中自车 '+hits.filter(e=>e.types.includes('ego')).length+
        ' 对，首次在步间检出 '+hits.filter(e=>e.kind==='between').length+' 对。另有 '+(r.findings.length-hits.length)+
        ' 对待核查，'+r.guards.length+' 帧近场保护，'+r.appearances.length+' 帧近距出现保护，'+r.jumps.length+' 次单步位移超过 2.05 米。'+
        (r.unknown.length?'未覆盖类型 '+r.unknown.join('、')+'。':'')+'位移异常时，插值接触需单独复查。';
      const items=r.findings.map(e=>({tick:e.tick,label:e.ids.join(' × ')+' · '+
        ({endpoint:'采样帧',between:'步间',uncertain:'待核查'})[e.kind]+(e.jump?' · 位移异常':'')}));
      for(const tick of r.appearances)items.push({tick,label:'近距出现保护'});
      for(const tick of r.guards)items.push({tick,label:'近场占用停车'});
      for(const e of r.jumps)items.push({tick:e.tick,label:e.id+' · 单步 '+e.metres.toFixed(3)+' 米'});
      for(const {tick,label} of items.sort((a,b)=>a.tick-b.tick)){
        const button=document.createElement('button');
        button.textContent=playback.simSeconds(index[tick].t).toFixed(1)+' s　'+label;
        button.onclick=()=>jump(tick);button.dataset.tick=tick;scanRows.append(button);
      }
    }catch(error){
      if(!controller.signal.aborted)info.textContent='复核未完成 · '+error.message;
    }finally{
      if(scanning===controller){scanning=null;scan.textContent='再次复核'}
    }
  };
  // Inspect the active Shanghai route only on demand. This never edits a plan
  // or supplies turn permissions to control.
  let graph,inspected;
  const discHelp=$('trialHelp').textContent;
  const meetingFields=['laneSearch','strip','queueSize','trialSight'];
  function clearJunction(){
    for(const id of meetingFields)$(id).onchange=null;
    $('junctionLab').hidden=true;
    $('trialMode').onchange=$('trialTick').oninput=$('trialHit').onclick=null;
  }
  function inspectJunction(j,button){
    for(const el of $('laneRows').children)el.setAttribute('aria-pressed',String(el===button));
    clearJunction();
    const model=graph.intersection(j.node),example=DriveLanes.compare(model,j.pairs[0]?.join('>'));
    const lab=$('junctionLab'),mode=$('trialMode'),slider=$('trialTick'),hit=$('trialHit');
    lab.hidden=false;
    $('trialTitle').textContent=!button?'固定难例 · 窄道会车':j.from+' → '+j.at.name+' · '+j.movement;
    $('trialInputs').hidden=!example;
    if(!example){$('trialInfo').textContent='这条连接未建模，暂不试跑。';return}
    const original=example.ids.map(id=>model.paths.find(p=>p.id===id));
    let paths=original;
    const zone=model.zones.find(z=>example.ids.includes(z.a)&&example.ids.includes(z.b));
    const legacy=StreetLife.signals.some(q=>q.x===model.center[0]&&q.z===model.center[1]);
    $('trialInfo').textContent=(model.signal?'匹配到地图信号点':'未匹配地图信号点')+
      (!button?' · 独立样例':legacy?' · 本段原模型设灯':' · 本段原模型未设灯')+'。推算 '+model.paths.length+' 条路径，分为 '+model.phases.length+
      ' 组。'+(paths.some(p=>p.short)?'短路段，停止线或出口超出原线段。':'')+
      (zone?'本线与其他进口的 '+example.conflicts+' 条路径冲突，选一条试跑。':'未找到其他进口的冲突路径，仅试跑本线。');
    mode.value='separate';
    mode.disabled=false;
    mode.querySelector('option[value="together"]').disabled=!zone;
    for(const id of meetingFields)$(id).selectedIndex=0;
    const cv=$('trialMap'),g=cv.getContext('2d'),colors=['#006962','#9e4819'];
    let scale,sample;
    function line(points,color,width){
      g.beginPath();
      for(const [x,y] of points)g.lineTo(x,y);
      g.strokeStyle=color;g.lineWidth=width;g.stroke();
    }
    function paint(){
      const tick=Number(slider.value),cars=sample.frames[tick];
      g.setTransform(2,0,0,2,0,0);
      g.fillStyle='#f8f6ee';g.fillRect(0,0,320,216);
      g.save();g.translate(160,108);g.scale(scale,scale);g.translate(-model.center[0],-model.center[1]);
      g.lineCap='round';
      const chain=sample.roads?.length;
      if(chain){
        g.lineJoin='round';
        for(const {points,width,added} of sample.roads){
          if(added){
            let station=0;
            for(let i=1;i<points.length;i++){
              const a=points[i-1],b=points[i],angle=Math.atan2(b[1]-a[1],b[0]-a[0]);
              const len=Math.hypot(b[0]-a[0],b[1]-a[1]);
              const offset=d=>[a[0]+d*Math.cos(angle)+2.65*Math.sin(angle),a[1]+d*Math.sin(angle)-2.65*Math.cos(angle)];
              if(station+len>model.reach)line([offset(Math.max(0,model.reach-station)),offset(len)],'#c1d6b8',2.5);
              station+=len;
            }
          }
          line(points,'#e2e1d9',width);
        }
      }else if(sample.bay){
        for(const [i,p] of paths.entries()){
          const first=sample.frames[0].filter(c=>c.approach===i),last=first.at(-1);
          const start=p.points[0],end=p.points.at(-1);
          const extend=(q,ang,d)=>[q[0]+Math.cos(ang)*d,q[1]+Math.sin(ang)*d];
          line([start,extend(start,p.inAngle,last.d-2.2)],'#e2e1d9',p.entryWidth);
          line([end,extend(end,p.outAngle,Math.min(p.exitLength-model.reach,sample.setback+6))],'#e2e1d9',p.exitWidth);
          if(sample.bay[i]&&$('strip').value==='added'){
            line([last.point,first[0].point,start],'#d2dfcd',2.45);
          }
        }
      }
      if(!chain)for(const p of model.paths)line(p.points,'#e2e1d9',2);
      if(!chain)for(const p of model.paths)line(p.points,'#bcc3bd',.8/scale);
      if(zone&&!chain)for(const p of paths){
        const [a,b]=zone.a===p.id?zone.first:zone.second;
        line(p.points.slice(a,b+1),'#efc371',2);
      }
      for(const [i,p] of paths.entries()){
        if(i)g.setLineDash([6/scale,6/scale]);
        line(p.points,colors[i],2/scale);
        g.setLineDash([]);
        line(p.line,colors[i],3/scale);
        const tip=p.points.at(-1);
        g.save();g.translate(...tip);g.rotate(p.outAngle);
        line([[-1,-.6],[0,0],[-1,.6]],colors[i],2/scale);g.restore();
      }
      for(const [i,car] of cars.entries()){
        if(car.cleared)continue;
        if(sample.bay){
          g.save();g.translate(...car.point);g.rotate(car.angle);
          g.fillStyle=colors[car.approach];g.fillRect(-2.2,-.96,4.4,1.92);
          g.fillStyle='#fff';g.fillRect(.9,-.7,.48,1.4);
          if(sample.events.some(e=>e.id===car.id&&e.kind==='越出路缘'&&e.tick===tick)){
            g.strokeStyle='#bd2920';g.lineWidth=2.5/scale;g.strokeRect(-2.2,-.96,4.4,1.92);
          }else if(car.granted){g.strokeStyle='#da9820';g.lineWidth=1.4/scale;g.strokeRect(-2.2,-.96,4.4,1.92)}
          g.restore();continue;
        }
        const overlap=cars.length===2&&!cars.some(c=>c.cleared)&&
          Math.hypot(cars[0].point[0]-cars[1].point[0],cars[0].point[1]-cars[1].point[1])<.6;
        g.beginPath();g.arc(...car.point,1,0,2*Math.PI);
        if(overlap&&i){g.save();g.clip();g.fillStyle=colors[i];g.fillRect(car.point[0],car.point[1]-1,1,2);g.restore()}
        else{g.fillStyle=colors[i];g.fill()}
        g.lineWidth=1.2/scale;g.strokeStyle='#fff';g.stroke();
      }
      g.restore();g.fillStyle='#645d50';g.font='12px sans-serif';g.fillText('北 ↑',12,20);
      g.fillText((tick/5).toFixed(1)+' s',264,20);
      if(sample.bay){
        const owner=cars.find(c=>c.granted);
        $('trialReadout').textContent=(owner?(owner.approach?'橙':'青')+'线第 '+(owner.row+1)+' 辆获准 · '+owner.v.toFixed(1)+' m/s':'当前无车占用')+
          '　已驶离 '+cars.filter(c=>c.cleared).length+'/'+cars.length;
        return;
      }
      $('trialReadout').textContent=cars.map((c,i)=>(i?'橙线':'青线')+' · '+(c.cleared?'已驶离':c.color+'灯 '+c.v.toFixed(1)+' m/s')).join('　');
    }
    function change(){
      const reservation=mode.value==='reserve';
      $('meetingOptions').hidden=!reservation;
      $('trialHelp').textContent=reservation?
        '青线为本线，橙线为另一进口。矩形车身 4.4 × 1.92 米，金边表示占用通行权。绿灯并看清信号后依次出发，车尾驶离才释放。避让带为假设，空间不足时仅显示拟议位置。':discHelp;
      const chain=reservation&&$('laneSearch').value==='chain';
      sample=reservation?DriveLanes.reserve(model,example.ids,example.phases,{
        search:chain?graph.trace:undefined,strip:$('strip').value==='added',depth:Number($('queueSize').value),visibility:Number($('trialSight').value)
      }):example[mode.value];
      paths=sample.paths||original;
      if(chain)$('trialHelp').textContent='灰色为所选进出口推算路幅，浅绿为假设避让带。沿同一道路折线查找，遇路口或来源不明即停。红框标记首次越出推算路缘的车。沿用原模拟相位，未验证实际路权。';
      scale=100/(model.reach+(reservation?sample.setback+8:4));
      const contact=sample.events.find(e=>e.kind==='接触');
      const edge=sample.events.find(e=>e.kind==='越出路缘');
      const event=contact||edge||sample.events.find(e=>e.kind==='待核查');
      const target=event?Math.min(sample.frames.length-1,event.tick+(edge===event?0:1)):0;
      hit.textContent=event?'定位'+event.kind:'定位接触';
      const crossed=sample.events.filter(e=>e.kind==='绿').length;
      slider.max=sample.frames.length-1;
      slider.disabled=sample.frames.length===1;
      slider.value=event?target:Math.min(10,Number(slider.max));
      hit.hidden=!event;
      hit.onclick=event?()=>{slider.value=target;paint()}:null;
      const result=$('trialResult');
      result.textContent=sample.reason?sample.reason+' · 未完成':'全程 '+crossed+' / '+sample.frames[0].length+' 绿灯越线 · '+(event?'发生接触':sample.completed?'全部驶离，未检出接触':'到时仍有车未驶离');
      if(chain){
        const detail=sample.reason?sample.reason+' · 未完成':crossed+' / '+sample.frames[0].length+' 绿灯越线';
        result.textContent='搜索到 '+sample.extensions+' 条相邻有向路段 · '+detail+
          (contact?' · 发生接触':'')+(edge?' · 越出推算路缘':'')+
          (event?.kind==='待核查'?' · 步间待核查':!event&&sample.completed?' · 未检出接触或越界':'');
      }
      result.dataset.warning=String(!!event||!sample.completed);
      paint();
    }
    for(const id of meetingFields)$(id).onchange=change;
    slider.oninput=paint;mode.onchange=change;change();
    lab.scrollIntoView({block:'nearest'});
  }
  function showJunctions(){
    if(!$('laneAudit').open||panel!=='audit'||inspected===frames)return;
    const box=$('laneRows'),summary=$('laneSummary');
    box.replaceChildren();
    if(pendingTrip){summary.textContent='等待本段预演完成…';return}
    inspected=frames;
    if(N.route.source!=='上海离线街图'||!N.roads.some(e=>e.ids?.length)){
      summary.textContent='此路线缺少上海离线道路编号，无法核对路口连接。';return;
    }
    graph??=DriveLanes.createLaneGraph(Routes.surveySegments(),[],ShanghaiData.signals);
    const parts=N.roads.flatMap(e=>e.pts.slice(1).map((b,i)=>({
      id:e.ids?.[i],a:e.pts[i],b,road:e.id,d:e.marks[i],name:e.name
    })));
    const {junctions,issues}=graph.inspect(parts);
    summary.textContent='本段经过 '+junctions.length+' 个多臂路口，'+issues.length+' 处需核查。车道数和转向由路宽与折线推算，法定转向限制未知。点击路口定位采样帧，在列表下方对照放行方案。';
    const labels={unknown:'缺少道路编号',geometry:'坐标不符',gap:'道路端点有间隙',wrongWay:'单行道方向不符',forbidden:'转向受限',disconnected:'未找到后继车道'};
    function add(at,title,detail,junction){
      const tick=frameIndex().findIndex(f=>f.id===at.road&&f.d>=at.d);
      const button=document.createElement('button'),stamp=document.createElement('time'),name=document.createElement('b'),sub=document.createElement('span');
      stamp.textContent=tick<0?'未到达':time(playback.simSeconds(frameIndex()[tick].t));
      name.textContent=title;sub.textContent=detail;
      button.append(stamp,name,sub);button.disabled=tick<0;button.onclick=()=>{jump(tick);if(junction)inspectJunction(junction,button);else clearJunction()};
      box.append(button);
    }
    for(const {reason,at} of issues)add(at,at.name,labels[reason]);
    const rows=run.life.crossings?StreetLife.junctions(run.cfg.meeting==='priority').rows:[];
    const skipped=[];
    if(rows.length)Roadside.planSignals(skipped);
    function status(row){
      if(!row)return '';
      if(run.life.requests?.some(c=>c.node===row.node))return ' · 无信号窄道 · 主路先行';
      const detail=skipped.find(q=>q.node===row.node&&Math.abs(q.station-row.station)<.05);
      return ' · '+(row.reason==='主行程未设对应灯'&&detail?detail.reason:row.reason);
    }
    for(const [i,j] of junctions.entries())add(j.at,j.from===j.at.name?j.from:j.from+' → '+j.at.name,
      j.movement+' · '+j.degree+' 个路口分支 · 本方向 '+j.entry+' → '+j.exit+' 车道'+status(rows[i]),j);
  }
  $('shortExample').onclick=()=>{
    graph??=DriveLanes.createLaneGraph(Routes.surveySegments(),[],ShanghaiData.signals);
    inspectJunction({node:'-338.78,199.64',pairs:[['2-/0','1-/0']]});
    $('trialTitle').textContent='短路段排队 · 切换等待空间看对照';
    $('trialMode').value='reserve';
    $('laneSearch').value='chain';
    $('trialMode').onchange();
  };
  $('narrowExample').onclick=()=>{
    graph??=DriveLanes.createLaneGraph(Routes.surveySegments(),[],ShanghaiData.signals);
    inspectJunction({node:'-993.51,694.92',pairs:[['1579+/0','1580+/0']]});
  };
  $('laneAudit').ontoggle=showJunctions;
  document.addEventListener('tripbuild',()=>{inspected=null;clearJunction();$('laneRows').replaceChildren()});
  function update(s){
    $('vehicleCheck').disabled=!!pendingTrip||!run;
    scan.disabled=!!pendingTrip||!run;
    if(s)showDrivers(s);
    showJunctions();
    if(!s)return;
    const text=navigation(s),sig=s.actual!=='—'?s.actual:'',level=s.id==='bay'&&s.p.h<-.4?'B1 地库':s.id==='express'&&s.surface.includes('隧道')?'隧道':s.p.h>4?'高架':'地面';
    $('metro').hidden=true;$('maneuver').textContent=text;$('levelBadge').textContent=level+'　'+s.p.h.toFixed(1)+' m';
    const left=s.path.reduce((n,id)=>n+N.byId[id].len,0)-s.d;
    $('tripETA').textContent='本段剩余 '+Math.max(0,left/1000).toFixed(2)+' km　·　'+(pendingTrip?'预演中':'预计 '+Math.ceil(Math.max(0,frameIndex().at(-1).t-s.t)/60)+' 分钟')+'　·　路段 '+(N.stage+1)+' / '+N.stages.length;
    $('cabRoad').textContent=N.byId[s.id].name;$('cabNav').textContent=text;
    $('hudGuide').textContent=text;$('hudSpeed').textContent=Math.round(s.v*3.6)+' km/h';
    $('hudAlert').textContent=s.siren?.identified?'紧急车辆接近':sig?'现场 '+sig:s.mode;
    document.querySelector('.steer').style.transform='rotate('+(-(s.steer||0)*8)+'rad)';
    if(audio){const live=audible&&playback.playing&&!document.hidden&&s.siren;gain.gain.setTargetAtTime(live?.level*.065||0,audio.currentTime,.035);if(live)osc.frequency.setTargetAtTime(s.siren.hz,audio.currentTime,.02)}
    if(panel==='bookLab')BookLab.draw(s);
    if(panel==='algorithm')AlgorithmView.draw(s);
    if(panel!=='perception'&&panel!=='systems')return;
    const targets=s.tracks.map(a=>({...a,range:Math.hypot(a.x-s.p.x,a.pz-s.p.z)})).sort((a,b)=>a.range-b.range);
    if(panel==='perception'){
      scope(s,targets);$('senseCount').textContent=(s.sight?.faces.length||0)+' 栋建筑 · '+targets.length+' 个交通目标';
      $('acoustic').textContent=s.siren?(s.siren.identified?'识别到交替双音':'采集声场')+' · '+s.siren.hz+' Hz · 双音频带能量占比 '+Math.round(s.siren.confidence*100)+'%':'车外声学 · 未检测到警笛';
      const items=[...(s.sight?.faces||[]).slice(0,3).map(f=>({id:f.id,source:'立面回波',range:f.distance})),...targets.slice(0,8)];
      // A continuous repaint must not remove a button between pointerdown and click.
      const list=$('trackList'),focus=ObservationView.focus(s);
      const existing=new Map(Array.from(list.children,b=>[b.dataset.key,b]));
      items.forEach((a,i)=>{
        const key=String(a.trackKey||a.id);
        let b=existing.get(key);
        if(!b){
          b=document.createElement('button');b.className='targetEntry';b.dataset.key=key;
          b.onclick=()=>ObservationView.choose(key);
        }
        existing.delete(key);
        if(list.children[i]!==b)list.insertBefore(b,list.children[i]||null);
        b.textContent=ObservationView.name(a.id)+' · '+a.source+'　'+a.range.toFixed(1)+' m';
        b.setAttribute('aria-pressed',key===focus);
      });
      for(const b of existing.values())b.remove();
    }else{
      const steer=Math.round((s.steer||0)*180/Math.PI),delay=Number($('latency').value),a=4.6*Tp.climates[s.cfg.weather][2]*(s.cfg.body==='suv'?.92:1);
      rows($('hardware'),[['视觉有效视距',s.viewRange.toFixed(1)+' m'],['激光测距上限',s.cfg.sensor==='fusion'?((s.cfg.weather==='storm'?42:s.cfg.weather==='fog'?46:76))+' m':'未装配'],['估算电池功率',s.cfg.power==='ev'?s.kw.toFixed(2)+' kW':'燃油动力'],['感知计算单元',targets.length+' 个目标'],['前轮转角',(steer>0?'右 ':steer<0?'左 ':'')+Math.abs(steer)+'°'],['纵向加速度',(s.accel||0).toFixed(2)+' m/s²'],['制动与挡位',(s.brake?'减速制动':s.v<.1?'保持静止':'驱动')+' · '+s.gear],['灯光与雨刷',s.equip.slice(0,2).join(' / ')],['动力系统',(s.cfg.power==='ev'?'电池':'燃油')+' '+s.energy.toFixed(1)+'%']]);
      $('energyTrace').hidden=s.cfg.power!=='ev';
      const chart=$('powerChart'),g=chart.getContext('2d'),w=chart.width=310,h=chart.height=48;
      const last=frameIndex().slice(Math.max(0,playback.tick-100),playback.tick+1),max=Math.max(12,...last.map(f=>Math.abs(f.kw)));
      g.fillStyle='#e0e9e1';g.fillRect(0,0,w,h);g.fillStyle='#a7b9ad';g.fillRect(0,h/2,w,1);
      last.forEach((f,i)=>{g.fillStyle=f.kw<0?'#6ca998':'#396e64';g.fillRect((100-last.length+i+1)*w/101,h/2,3,-f.kw/max*22)});
      $('brakingDistance').textContent='当前速度 '+(s.v*3.6).toFixed(1)+' km/h，延迟 '+delay.toFixed(1)+' s，按 '+a.toFixed(1)+' m/s² 减速，预计需 '+(s.v*delay+s.v*s.v/(2*a)).toFixed(1)+' m。';
      $('closeRange').textContent=targets.length?'最近目标　'+targets[0].id+' · 中心距 '+targets[0].range.toFixed(1)+' m':'近场暂无跟踪目标';
    }
  }
  // Batch tests and probes are independent. Ignore queued callbacks even after
  // terminate(), and bind results to the request that produced them.
  let sequence=0;
  function taskSlot(){
    let current=null;
    function stop(){current?.terminate();current=null}
    function start(extra,receive,fail){
      stop();
      const runId='job-'+(++sequence);
      try{
        const job=current=new Worker('test-worker.js?v=runtime-1');
        job.onmessage=({data})=>{if(current===job&&data.runId===runId)receive(data)};
        job.onerror=()=>{if(current===job)fail()};
        job.postMessage({runId,route:N.route,stage:N.stage,config:cfg(),...extra});
      }catch{fail()}
    }
    return {start,stop,get busy(){return current!==null}};
  }
  const probes=taskSlot(),batches=taskSlot();
  function stopProbe(){probes.stop();$('probeRun').disabled=false}
  function clearProbe(){stopProbe();$('probeOut').replaceChildren()}
  $('probe').onchange=clearProbe;
  $('probeRun').onclick=()=>{
    const out=$('probeOut');
    $('probeRun').disabled=true;out.textContent='计算中…';
    probes.start({probe:$('probe').value},data=>{
      stopProbe();
      if(data.error)out.textContent=data.error;else rows(out,data.rows);
    },()=>{stopProbe();out.textContent='计算中断，可重试'});
  };
  function stopTests(){batches.stop();$('testStart').disabled=false;$('testStop').disabled=true}
  function clearTests(){stopTests();$('testRuns').replaceChildren();$('testStatus').textContent=''}
  document.addEventListener('itinerarychange',clearTests);
  document.addEventListener('tripbuild',()=>{
    clearProbe();
    if(batches.busy)clearTests();
  });
  $('testStop').onclick=()=>{stopTests();$('testStatus').textContent='已停止，完成 '+completed+' / 12 趟'};
  $('testStart').onclick=()=>{
    stopTests();completed=0;failures=0;$('testRuns').replaceChildren();$('testStart').disabled=true;$('testStop').disabled=false;$('testStatus').textContent='后台仿真中…';
    batches.start({},r=>{
      if(r.error){stopTests();$('testStatus').textContent=r.error;return}
      if(r.finished){stopTests();$('testStatus').textContent='完成 '+completed+' 趟 · '+(completed-failures)+' 趟通过 · '+failures+' 趟待复核';return}
      completed++;const ok=r.done&&!r.contacts.length&&!r.red&&!r.laneFrames;if(!ok)failures++;
      const b=document.createElement('button');b.className='testRow';b.textContent=(ok?'通过':'复核')+' · '+N.roads[0].name+' · '+Tp.climates[r.c.weather][0]+' · '+time(r.t)+(r.contacts.length?' · 接触 '+r.contacts.join('、'):'')+(r.red?' · 红灯越线 '+r.red:'')+(r.minMargin===null?'':' · 直道最小余量 '+r.minMargin.toFixed(2)+' m')+(r.laneFrames?' · 触线 '+r.laneFrames+' 帧':'')+(r.heard?' · 警笛已识别':'');
      b.onclick=()=>{$('comfort').value=r.c.comfort||2;for(const k of Object.keys(fields))$(k).value=r.c[k];$('seed').value=r.c.seed;mapCenter=null;build({play:true,position:{tick:Math.max(0,Math.round(((r.first??(r.done?0:r.t))-2)/Tp.dt))}});open('perception')};
      $('testRuns').append(b);$('testStatus').textContent='已完成 '+completed+' / 12 趟';
    },()=>{stopTests();$('testStatus').textContent='测试进程中断，可重新运行'});
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&gain)gain.gain.setTargetAtTime(0,audio.currentTime,.02)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('dialog[open]')&&panel!=='navigation')open('navigation')});
  window.updateCockpit=update;
  const legacy=new URLSearchParams(location.search).get('lab');open(({braking:'systems',junction:'perception',journey:'audit',gaps:'tests'})[legacy]||'');
  if(legacy==='gaps'){
    $('turnPolicy').value='gaps'
    $('turnPolicy').dispatchEvent(new Event('change'))
    $('engineJunction').open=true
    requestAnimationFrame(()=>$('engineJunction').scrollIntoView({block:'start'}))
  }
})();

// Frozen examples have their own time axis. No writes to the driving clock.
;(()=>{
  const cursor=$('yieldCursor'),choose=$('yieldCase'),event=$('yieldEvent');
  const labels={approach:'起点',forward:'前进',reverse:'倒车',waitR:'等待倒挡',waitD:'等待前进挡',
    steerD:'静止转向',steerR:'静止转向',stop:'停稳',yield:'停车让行'};
  function render(clip,tick,canvas,info,center){
    const i=Math.min(tick,clip.trace.length-1),[x,z,yaw,stage,px,pz]=clip.trace[i];
    const hit=clip.hit===i,done=i===clip.trace.length-1;
    info.textContent=done?(clip.timeout?'等待超时':'已停稳'):labels[stage]+(hit?' · 接触':'');
    const g=canvas.getContext('2d');
    g.setTransform(1,0,0,1,0,0);g.fillStyle='#e3ded0';g.fillRect(0,0,320,320);
    g.translate(160,160);g.scale(21,21);g.translate(-center[0],-center[1]);
    for(const [a,d,w] of clip.roads){
      g.save();g.rotate(a);g.fillStyle='#fffdf6';g.fillRect(0,-w/2,d,w);
      if(d>0){
        g.fillStyle='#f7e5d8';g.fillRect(0,-w/2,d,w/2);
        g.strokeStyle='#b5906b';g.lineWidth=.06;g.setLineDash([.55,.35]);
        g.beginPath();g.moveTo(0,0);g.lineTo(d,0);g.stroke();
      }
      g.restore();
    }
    g.beginPath();g.strokeStyle='#739b99';g.lineWidth=.11;
    for(const [cx,cz] of clip.trace.slice(0,i+1))g.lineTo(cx,cz);
    g.stroke();
    g.save();g.translate(x,z);g.rotate(yaw);
    g.fillStyle=hit?'#a53024':'#1b5763';
    g.fillRect(-2.25,-clip.width/2,4.5,clip.width);
    g.fillStyle='#fff1be';g.fillRect(.62,-.73,.64,1.46);
    g.restore();
    if(px!==undefined){
      g.beginPath();g.arc(px,pz,.32,0,2*Math.PI);
      g.fillStyle='#da6b1e';g.fill();g.lineWidth=.09;g.strokeStyle='#782f13';g.stroke();
      if(hit){
        g.beginPath();g.arc(px,pz,.64,0,2*Math.PI);g.lineWidth=.15;g.strokeStyle='#ae2112';g.stroke();
      }
    }
  }
  function select(){
    const [before,after]=turnExamples[choose.selectedIndex];
    const marker=before.hit??before.trace.length-1;
    $('beforeTitle').textContent=before.timeout?'双方等待':'原始轨迹';
    event.textContent=before.timeout?'回到超时帧':'回到首次接触';
    $('yieldStatus').textContent='第 '+(before.start+marker)+' 步，'+(before.timeout?'原让行策略累计等待 20 秒后超时。':'原轨迹首次检出车人接触。')+
      '右侧在 '+((after.trace.length-1)*.2).toFixed(1)+' 秒停稳，未检出接触。';
    cursor.max=Math.max(before.trace.length,after.trace.length)-1;
    cursor.oninput=()=>{
      const tick=+cursor.value;
      $('yieldTime').textContent=(tick*.2).toFixed(1)+' 秒 · 第 '+(before.start+tick)+' 步';
      const a=before.trace[Math.min(tick,before.trace.length-1)],b=after.trace[Math.min(tick,after.trace.length-1)];
      const center=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      render(before,tick,$('yieldBefore'),$('beforeAction'),center);
      render(after,tick,$('yieldAfter'),$('afterAction'),center);
    };
    event.onclick=()=>{cursor.value=marker;cursor.oninput()};
    event.onclick();
  }
  choose.onchange=select;
  $('yieldLab').ontoggle=()=>{if($('yieldLab').open)select()};
})();
