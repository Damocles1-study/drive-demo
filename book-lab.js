// These teaching overlays read the replay. Experiment sliders never overwrite recorded controls.
const BookLab=(()=>{
  const blue='#246585',amber='#af592a',green='#247a67',ink='#39484a',grid='#d3cbbd';
  const modes={
    lane:['车身包络 · 横断面','道路总宽按比例绘制，蓝色为本车道，橙色虚线为试算车身。','横向试偏',-2,2,.05,0,'m','第 12、16、18 章。将四个车角投影到街段法线，分别计算到左右边界的余量。路口连接段另行标示。'],
    projection:['前向相机 · 针孔投影','灰框为仿真真值，蓝框为当前相机观测，橙框为偏转后的投影。','外参偏航',-8,8,.25,0,'°','第 1–5 章。把三维包围盒角点从世界系变换到相机系，再投影到图像。IoU 衡量两个矩形的重合度。'],
    fusion:['定位 · 最近 12 秒','灰线为真值，橙线为轮速推算，圆点为模拟卫星定位，蓝线为滤波估计。','观测标准差',.5,5,.25,2,'m','第 8、10、11 章。用轮速和航向递推位置，每秒加入一次含确定性噪声的定位观测，按协方差计算卡尔曼增益。'],
    classifier:['目标分类 · 特征空间','横轴为估计投影宽度，纵轴为高度。底色为分类区域，圆点为当前相机观测。','机动车判定阈值',.1,.9,.05,.5,'','第 5、7、23 章。用带尺寸扰动的合成样本训练逻辑回归，再用当前帧几何投影及距离估计宽高。真值类别仅用于计分。'],
    scan:['局部建图 · 两帧静态回波','灰点为前一时刻的立面，橙点为有偏差的本帧点云，蓝点为最近邻配准结果。','配准迭代次数',0,8,1,4,'次','第 3、4、11 章。将本帧静态射线命中点加入模拟位姿误差，与半秒前的扫描做最近邻匹配，并反复拟合二维刚体变换。'],
    prediction:['预测 · 车头向上','蓝点为当前目标，橙线为匀速预测，绿线为匀转预测，灰线为随后回放的位置。','预测时长',.4,3,.2,2,'s','第 9、13、23 章。两种基线只使用当前及过去的观测，随后用同一目标的仿真轨迹计算终点误差。'],
    brake:['停车余量 · 沿规划车道','灰条为前方检查范围，橙段为反应距离，蓝段为制动距离，红线为检测到的首个冲突位置。','反应时间',0,1.5,.05,.4,'s','第 15、17、19、21 章。沿规划车道逐米放置自车包络，对当前观测做静态占用检查。减速度取本帧天气和车型参数。'],
    hardware:['执行器 · 最近 8 秒','蓝线为本帧前轮角，橙线为按所选延迟读取的前轮角。下方绿条标记制动请求。','消息延迟',0,1.6,.2,.4,'s','第 18、20、22 章。按时间戳读取同一段仿真记录，比较即时与延迟信号。方向盘、制动灯、挡位与功率均取自本帧。']
  };
  const values=Object.fromEntries(Object.entries(modes).map(([k,m])=>[k,m[6]]));
  let selected,locationCache;
  function line(g,points,color,width=2,dash=[]){
    if(!points.length)return;
    g.beginPath();points.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));
    g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.stroke();g.setLineDash([]);
  }
  function dot(g,x,y,color,r=3){g.beginPath();g.arc(x,y,r,0,Math.PI*2);g.fillStyle=color;g.fill()}
  function label(g,text,x,y,color=ink){g.fillStyle=color;g.fillText(text,x,y)}
  function boundsProject(points,w,h){
    const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),x=Math.min(...xs),y=Math.min(...ys);
    const dx=Math.max(...xs)-x,dy=Math.max(...ys)-y,scale=Math.min((w-40)/Math.max(6,dx),(h-42)/Math.max(6,dy));
    return p=>[w/2+(p[0]-x-dx/2)*scale,h/2+(p[1]-y-dy/2)*scale];
  }
  function lane(s,g,w,h,shift){
    const v=DriveChecks.laneEnvelope(N.byId[s.id],s.d,s.p,s.cfg.body),q=v.section;
    const unit=Math.min((w-28)/q.width,(h-38)/5),middle=w/2,cy=h/2,cx=middle+q.center*unit;
    g.fillStyle='#626a68';g.fillRect(middle-unit*q.width/2,17,unit*q.width,h-34);
    g.fillStyle='#426a78';g.fillRect(cx-unit*q.laneWidth/2,17,unit*q.laneWidth,h-34);
    for(let i=0;i<=q.count;i++){
      const x=middle+(i*q.laneWidth-q.width/2)*unit;
      line(g,[[x,17],[x,h-17]],!q.one&&q.count>1&&i===q.count/2?'#f0c261':'#e6e9df',1.5,i>0&&i<q.count&&(q.one||i!==q.count/2)?[8,7]:[]);
    }
    function car(offset,trial){
      g.save();g.translate(cx+(v.lateral+offset)*unit,cy);g.rotate(v.angle);
      const cw=v.width*unit,ch=4.5*unit;
      if(trial){g.strokeStyle='#ffc687';g.setLineDash([5,3]);g.lineWidth=2;g.strokeRect(-cw/2,-ch/2,cw,ch)}
      else{g.fillStyle='#eff6f0';g.fillRect(-cw/2,-ch/2,cw,ch);g.fillStyle='#547482';g.fillRect(-cw*.4,-ch*.26,cw*.8,ch*.19)}
      g.restore();
    }
    car(0,false);if(shift)car(shift,true);
    const measured='左 '+v.left.toFixed(2)+' m，右 '+v.right.toFixed(2)+' m';
    return (v.straight?'直道净余量':'连接处按当前街段投影')+'：'+measured+'。'+q.count+' 条车道，单车道宽 '+q.laneWidth.toFixed(2)+' m。'+(shift?'试偏后最小余量 '+Math.min(v.left+shift,v.right-shift).toFixed(2)+' m。':'');
  }
  function imageBox(a,p,yaw,w,h){
    const heading=p.ang+yaw,cs=Math.cos(heading),sn=Math.sin(heading);
    const size=DriveChecks.sizes[a.type]||[1,.6],ca=Math.cos(a.ang),sa=Math.sin(a.ang);
    const height=({truck:2.8,ambulance:2.8,fire:2.8,car:1.6,cone:.65,dog:.66})[a.type]||1.65;
    const f=w/(2*Math.tan(58*Math.PI/180)),points=[];
    for(const l of [-size[0]/2,size[0]/2])for(const b of [-size[1]/2,size[1]/2]){
      const dx=a.x+l*ca-b*sa-p.x,dz=a.pz+l*sa+b*ca-p.z,forward=dx*cs+dz*sn-.8;
      if(forward<.45)return null;
      for(const y of [0,height])points.push([w/2+f*(dz*cs-dx*sn)/forward,h*.43-f*(a.y+y-p.h-1.55)/forward]);
    }
    const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]);
    const x=Math.max(0,Math.min(...xs)),y=Math.max(0,Math.min(...ys));
    const right=Math.min(w,Math.max(...xs)),bottom=Math.min(h,Math.max(...ys));
    return right>x&&bottom>y?[x,y,right-x,bottom-y]:null;
  }
  function projection(s,g,w,h,yaw){
    g.fillStyle='#d8e4e3';g.fillRect(0,0,w,h*.43);g.fillStyle='#d0d1c7';g.fillRect(0,h*.43,w,h*.57);
    line(g,[[w/2,0],[w/2,h]],'#899c9b',1,[3,4]);let visible=0,hit=0,iou=0;
    for(const a of s.actors){
      const box=imageBox(a,s.p,0,w,h);if(!box)continue;visible++;
      g.strokeStyle='#78827d';g.lineWidth=2;g.strokeRect(...box);
      const track=s.tracks.find(t=>t.id===a.id&&t.source.includes('相机'));if(!track)continue;
      const observed=imageBox(track,s.p,0,w,h);if(!observed)continue;
      g.strokeStyle=blue;g.strokeRect(...observed);hit++;
      const b=imageBox(track,s.p,yaw*Math.PI/180,w,h);if(!b)continue;
      const [x,y,bw,bh]=box,[u,v,cw,ch]=b;
      const overlap=Math.max(0,Math.min(x+bw,u+cw)-Math.max(x,u))*Math.max(0,Math.min(y+bh,v+ch)-Math.max(y,v));
      iou+=overlap/(bw*bh+cw*ch-overlap);
      g.setLineDash([4,2]);g.strokeStyle=amber;g.strokeRect(...b);g.setLineDash([]);
      label(g,track.trackKey||track.id,Math.min(w-46,b[0]),Math.max(13,b[1]-3),ink);
    }
    return '视锥内 '+visible+' 个仿真目标，相机观测 '+hit+' 个。'+(hit?'偏转投影与真值框的平均 IoU 为 '+(iou/hit).toFixed(2)+'。':'可定位到有相机观测的时刻。');
  }
  function locations(sigma){
    const index=frameIndex();
    if(locationCache?.frames===index&&locationCache.sigma===sigma)return locationCache.data;
    const data=[];let x=frames[0].p.x,z=frames[0].p.z,ox=x,oz=z,varM=.25,seed=frames[0].cfg.seed;
    const noise=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return (seed/4294967296-.5)*Math.sqrt(12)};
    index.forEach((f,i)=>{
      const prev=index[Math.max(0,i-1)],dt=f.t-prev.t,dist=(f.v+prev.v)*.5*dt*1.012;
      const dx=dist*Math.cos(prev.p.ang+.013),dz=dist*Math.sin(prev.p.ang+.013);
      x+=dx;z+=dz;ox+=dx;oz+=dz;varM+=dt*.18;
      let obs=null,gain=null;
      if(i%5===0){obs=[f.p.x+sigma*noise(),f.p.z+sigma*noise()];gain=varM/(varM+sigma*sigma);x+=gain*(obs[0]-x);z+=gain*(obs[1]-z);varM*=1-gain}
      data.push({truth:[f.p.x,f.p.z],odo:[ox,oz],estimate:[x,z],obs,gain});
    });
    locationCache={frames:index,sigma,data};return data;
  }
  function fusion(s,g,w,h,sigma){
    const rows=locations(sigma).slice(Math.max(0,playback.tick-60),playback.tick+1),r=rows.at(-1);
    const project=boundsProject(rows.flatMap(q=>[q.truth,q.odo,q.estimate,...(q.obs?[q.obs]:[])]),w,h);
    for(const [k,c] of [['truth','#797d73'],['odo',amber],['estimate',blue]])line(g,rows.map(q=>project(q[k])),c);
    for(const q of rows)if(q.obs)dot(g,...project(q.obs),green,2.3);
    dot(g,...project(r.estimate),blue);
    const err=p=>Math.hypot(p[0]-r.truth[0],p[1]-r.truth[1]).toFixed(2);
    return '轮速推算误差 '+err(r.odo)+' m，融合误差 '+err(r.estimate)+' m。最近一次观测权重 '+Math.round(rows.filter(q=>q.obs).at(-1).gain*100)+'%。';
  }
  function movingTrack(s){
    const candidates=s.tracks.filter(t=>Math.hypot(t.vx||0,t.vz||0)>.3);
    return candidates.find(t=>(t.trackKey||t.id)===ObservationView.focus(s))||candidates[0];
  }
  function prediction(s,g,w,h,seconds){
    const a=movingTrack(s);if(!a){label(g,'等待连续运动观测',15,h/2);return '可用「定位示例」跳到目标已经建立速度估计的时刻。'}
    const dt=Tp.dt,prior=frames[Math.max(0,playback.tick-1)].tracks.find(t=>a.trackKey?t.trackKey===a.trackKey:t.id===a.id);
    const heading=Math.atan2(a.vz,a.vx),speed=Math.hypot(a.vx,a.vz);
    let rate=0;if(prior&&Math.hypot(prior.vx||0,prior.vz||0)>.3){
      const delta=heading-Math.atan2(prior.vz,prior.vx);rate=Math.atan2(Math.sin(delta),Math.cos(delta))/dt;
    }
    const straight=[],turn=[],truth=[];
    const cs=Math.cos(s.p.ang),sn=Math.sin(s.p.ang);
    const local=(x,z)=>[(z-a.pz)*cs-(x-a.x)*sn,-(x-a.x)*cs-(z-a.pz)*sn];
    for(let i=0;i<=Math.round(seconds/dt);i++){
      const t=i*dt;straight.push(local(a.x+a.vx*t,a.pz+a.vz*t));
      turn.push(Math.abs(rate)<.001?straight.at(-1):local(a.x+speed*(Math.sin(heading+rate*t)-Math.sin(heading))/rate,a.pz+speed*(Math.cos(heading)-Math.cos(heading+rate*t))/rate));
      const f=frames[playback.tick+i]?.actors.find(q=>q.id===a.id);if(f&&truth.length===i)truth.push(local(f.x,f.pz));
    }
    const project=boundsProject([...straight,...turn,...truth],w,h);
    line(g,truth.map(project),'#747970',4);line(g,straight.map(project),amber,2,[5,3]);line(g,turn.map(project),green);dot(g,...project([0,0]),blue);
    const end=truth.at(-1),error=path=>Math.hypot(path.at(-1)[0]-end[0],path.at(-1)[1]-end[1]).toFixed(2);
    return (a.trackKey||a.id)+' · '+seconds.toFixed(1)+' 秒预测。'+(truth.length===turn.length?'终点误差：匀速 '+error(straight)+' m，匀转 '+error(turn)+' m。':'目标离开回放范围，完整时域的误差暂不可计算。');
  }
  function brake(s,g,w,h,delay){
    const decel=4.6*Tp.climates[s.cfg.weather][2]*(s.cfg.body==='suv'?.92:1);
    const react=s.v*delay,braking=s.v*s.v/(2*decel),stop=react+braking,range=50;
    let hit=null,gap=0,edge=N.byId[s.id],d=s.d;
    for(;gap<=range;gap++,d++){
      if(d>edge.len){const next=N.roads[edge.index+1];if(!next)break;d-=edge.len;edge=next}
      const p=N.drivingPoint(edge,d);
      hit=s.tracks.find(a=>DriveChecks.contact(p,a,s.cfg.body==='suv'?2.05:1.92));if(hit)break;
    }
    const px=m=>14+m*(w-28)/Math.max(range,stop+1),y=h*.48;
    g.fillStyle=grid;g.fillRect(14,y,px(Math.min(gap,range))-14,18);
    for(const [start,end,c] of [[0,react,amber],[react,stop,blue]]){g.fillStyle=c;g.fillRect(px(start),y+3,px(end)-px(start),12)}
    for(let m=0;m<=range;m+=10)label(g,m+'m',px(m)-6,y+34);
    label(g,'停止 '+stop.toFixed(1)+' m',Math.min(w-86,px(stop)),y-8,blue);
    if(hit){line(g,[[px(gap),y-23],[px(gap),y+22]],'#b05242',2);label(g,hit.id,Math.min(w-76,px(gap)),y-29)}
    return '反应 '+react.toFixed(1)+' m ＋ 制动 '+braking.toFixed(1)+' m。'+(hit?'与 '+hit.id+' 的静态停车余量 '+(gap-stop).toFixed(1)+' m。':'本帧观测在前方 '+Math.min(range,gap)+' m 检查范围内无静态包络冲突。')+' 当前控制为「'+s.mode+'」。';
  }
  function hardware(s,g,w,h,delay){
    const lag=Math.round(delay/Tp.dt),start=Math.max(0,playback.tick-40),now=[],late=[];
    const x=i=>12+(i-playback.tick+40)*(w-24)/40,y=v=>h*.48-v*h*.64;
    line(g,[[12,y(0)],[w-12,y(0)]],grid,1);
    for(let i=start;i<=playback.tick;i++){const f=frames[i],old=frames[Math.max(0,i-lag)];
      now.push([x(i),y(f.steer)]);late.push([x(i),y(old.steer)]);
      if(f.brake){g.fillStyle=green;g.fillRect(x(i),h-29,Math.max(2,(w-24)/40),7)}
    }
    line(g,now,blue,2.5);line(g,late,amber,2,[4,3]);label(g,'0°',4,y(0)-3);label(g,'−8 s',10,h-5);label(g,'本帧',w-36,h-5);
    const old=lag?frames[Math.max(0,playback.tick-lag)]:s,deg=v=>(v*180/Math.PI).toFixed(1);
    return '本帧 '+deg(s.steer)+'°，延迟读数 '+deg(old.steer)+'°（采样 '+playback.simSeconds(old.t).toFixed(1)+' s）。挡位 '+s.gear+'，'+(s.brake?'制动':'未请求制动')+'，动力端 '+s.kw.toFixed(1)+' kW。';
  }
  // A small supervised baseline trained once on synthetic width/height observations.
  let weights;
  function classifier(s,g,w,h,threshold){
    if(!weights){
      const samples=[];let seed=143;
      const random=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
      for(const [length,width,height,motor] of [[4.4,1.92,1.6,1],[6.25,2.18,2.8,1],[.48,.48,1.65,0],[1.7,.66,1.85,0],[.9,.42,.66,0],[.5,.5,.65,0]]){
        for(let i=0;i<64;i++){
          const a=random()*Math.PI/2;
          samples.push([(width*Math.cos(a)+length*Math.sin(a))*(.85+.3*random()),height*(.82+.36*random()),motor]);
        }
      }
      weights=[0,0,0];
      for(let epoch=0;epoch<160;epoch++){
        const grad=[0,0,0];
        for(const [x,y,target] of samples){
          const diff=target-1/(1+Math.exp(-(weights[0]+weights[1]*x+weights[2]*y)));
          grad[0]+=diff;grad[1]+=diff*x;grad[2]+=diff*y;
        }
        for(let j=0;j<3;j++)weights[j]+=.5*grad[j]/samples.length;
      }
    }
    const probability=(x,y)=>1/(1+Math.exp(-(weights[0]+weights[1]*x+weights[2]*y)));
    const W=w-46,H=h-34,pt=(x,y)=>[28+Math.min(7,x)*W/7,h-22-Math.min(4,y)*H/4];
    const step=6;
    for(let px=0;px<W;px+=step)for(let py=0;py<H;py+=step){
      g.fillStyle=probability(px/W*7,py/H*4)>=threshold?'#c0d8dc':'#e8dbc4';
      g.fillRect(28+px,h-22-py-step,step,step);
    }
    label(g,'高 4 m',3,12);label(g,'0',16,h-8);label(g,'宽 7 m',w-48,h-7);
    let tp=0,fp=0,fn=0,count=0;
    for(const t of s.tracks){
      if(!t.source.includes('相机'))continue;
      const b=imageBox(t,s.p,0,w,h);if(!b)continue;
      const depth=(t.x-s.p.x)*Math.cos(s.p.ang)+(t.pz-s.p.z)*Math.sin(s.p.ang)-.8;
      const scale=depth*2*Math.tan(58*Math.PI/180)/w;
      const bw=b[2]*scale,bh=b[3]*scale,classified=probability(bw,bh)>=threshold,actual=MotorTracking.motor(t);
      count++;tp+=Number(classified&&actual);fp+=Number(classified&&!actual);fn+=Number(!classified&&actual);
      dot(g,...pt(bw,bh),classified===actual?blue:amber,4);
    }
    return '本帧 '+count+' 个样本，机动车命中 '+tp+'、误报 '+fp+'、漏报 '+fn+'。精确率 '+(tp+fp?(100*tp/(tp+fp)).toFixed(0)+'%':'—')+'，召回率 '+(tp+fn?(100*tp/(tp+fn)).toFixed(0)+'%':'—')+'。';
  }
  function scan(s,g,w,h,iterations){
    const old=frames[Math.max(0,playback.tick-3)],staticPoints=f=>(f.sight?.rays||[]).filter(r=>SceneSensing.catalog.has(r.id)).map(r=>[r.x-s.p.x,r.z-s.p.z]);
    const target=staticPoints(old),truth=staticPoints(s);
    const raw=truth.map(([x,z])=>[x*Math.cos(.025)-z*Math.sin(.025)+1.2,x*Math.sin(.025)+z*Math.cos(.025)-.7]);
    let aligned=raw,pairs=0;
    if(target.length<3||raw.length<3||old===s){label(g,'等待两帧可用的静态立面回波',14,h/2);return '可定位到两帧都测到建筑立面的时刻。'}
    for(let i=0;i<iterations;i++){
      const matches=[];
      for(const p of aligned){
        let best=null,dist=4;
        for(const q of target){const d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<dist){dist=d;best=q}}
        if(best)matches.push([p,best]);
      }
      pairs=matches.length;if(pairs<3)break;
      const mean=(k,axis)=>matches.reduce((sum,q)=>sum+q[k][axis],0)/pairs;
      const x=mean(0,0),y=mean(0,1),u=mean(1,0),v=mean(1,1);
      let dotProduct=0,cross=0;
      for(const [p,q] of matches){dotProduct+=(p[0]-x)*(q[0]-u)+(p[1]-y)*(q[1]-v);cross+=(p[0]-x)*(q[1]-v)-(p[1]-y)*(q[0]-u)}
      const angle=Math.atan2(cross,dotProduct),cs=Math.cos(angle),sn=Math.sin(angle);
      aligned=aligned.map(([a,b])=>[u+cs*(a-x)-sn*(b-y),v+sn*(a-x)+cs*(b-y)]);
    }
    const project=boundsProject([...raw,...target,...aligned],w,h);
    for(const [points,color,r] of [[target,'#78847c',3.2],[raw,amber,2.5],[aligned,blue,1.8]])for(const p of points)dot(g,...project(p),color,r);
    const rms=points=>Math.sqrt(points.reduce((v,p,i)=>v+(p[0]-truth[i][0])**2+(p[1]-truth[i][1])**2,0)/points.length).toFixed(2);
    return '相隔 '+(s.t-old.t).toFixed(1)+' s，当前 '+raw.length+' 个静态点。相对仿真真值的 RMS 误差 '+rms(raw)+' → '+rms(aligned)+' m。'+(iterations?'末轮匹配 '+pairs+' 对。':'尚未迭代。');
  }
  const experiments={lane,projection,classifier,scan,fusion,prediction,brake,hardware};
  function draw(s){
    const mode=$('bookMode').value,m=modes[mode],value=values[mode];
    if(selected!==mode){selected=mode;$('bookTitle').textContent=m[0];$('bookLegend').textContent=m[1];$('bookParam').textContent=m[2];$('bookMethod').textContent=m[8];
      Object.assign($('bookInput'),{min:m[3],max:m[4],step:m[5],value});$('bookNotice').textContent='';
    }
    const canvas=$('bookPlot'),w=canvas.clientWidth,h=canvas.clientHeight,ratio=Math.min(devicePixelRatio||1,2);
    if(!w||!h)return;
    if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)}
    const g=canvas.getContext('2d');g.setTransform(ratio,0,0,ratio,0,0);g.clearRect(0,0,w,h);g.font='11px system-ui';
    $('bookPlay').textContent=willPlay()?'暂停':'播放';
    $('bookTime').textContent=playback.simSeconds(s.t).toFixed(1)+' s';$('bookValue').textContent=value+' '+m[7];
    // Quantitative comparisons use the original sample time and sensor geometry.
    const sample=['scan','prediction','fusion','classifier','projection'].includes(mode)?frames[playback.tick]:s;
    $('bookTime').title='实验采样 '+playback.simSeconds(sample.t).toFixed(1)+' s';
    $('bookResult').textContent=experiments[mode](sample,g,w,h,value);
  }
  $('bookMode').onchange=()=>draw(currentFrame());
  $('bookInput').oninput=e=>{values[selected]=Number(e.target.value);draw(currentFrame())};
  $('bookPlay').onclick=()=>$('play').click();
  $('bookNext').onclick=()=>jump(playback.tick+1);$('bookPrev').onclick=()=>jump(playback.tick-1);
  $('bookFind').onclick=()=>{
    const tests={lane:s=>s.v>1,projection:s=>s.tracks.some(t=>t.source.includes('相机')),fusion:s=>s.t>10&&s.v>2,
      prediction:s=>s.tracks.some(t=>Math.hypot(t.vx||0,t.vz||0)>.3),brake:s=>s.brake&&s.tracks.length,hardware:s=>Math.abs(s.steer)>.06};
    tests.classifier=tests.projection;
    const staticHits=f=>f?.sight?.staticHits??(f?.sight?.rays.filter(r=>SceneSensing.catalog.has(r.id)).length||0);
    tests.scan=(s,i)=>i>=3&&staticHits(s)>=3&&staticHits(frameIndex()[i-3])>=3;
    const test=tests[selected];let i=frameIndex().findIndex((s,k)=>k>playback.tick+5&&test(s,k));if(i<0)i=frameIndex().findIndex(test);
    if(i>=0)jump(i);$('bookNotice').textContent=i>=0?'已暂停在 '+playback.simSeconds(frames[i].t).toFixed(1)+' s，可逐帧观察。':'本趟没有满足条件的帧，可切换路况。';
  };
  return {draw};
})();
