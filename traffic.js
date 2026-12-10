// Metres, seconds, world x forward, world z to the right. Both runs share one clock.
const Traffic = (() => {
  const dt=.05, lane=2.35, finish=45, stopLine=-11.5;
  const weather={
    clear:{name:'晴天',range:54,decel:5.6,noise:.12},
    rain:{name:'降雨',range:34,decel:3.7,noise:.26},
    fog:{name:'薄雾',range:20,decel:4.6,noise:.42}
  };
  const van={x:-14,z:6.35,l:6.4,w:2.15};
  const buildings=[[-54,-18,15,11,12],[-32,-18,14,10,8],[-15,-19,10,12,16],[17,-19,14,12,10],[37,-19,16,11,15],[59,-18,15,11,11],
    [-57,20,16,13,12],[-33,19,16,12,8],[-16,20,11,12,10],[19,19,15,10,13],[40,20,14,11,9],[63,18,18,12,15]];
  const blocks=[van,...buildings.map(([x,z,l,w])=>({x,z,l,w}))];
  const heights={person:1.8,bike:2.1,car:1.62,van:2.7};
  const sensors=[{name:'前',angle:0},{name:'右',angle:Math.PI/2},{name:'后',angle:Math.PI},{name:'左',angle:-Math.PI/2}];
  const types={person:'行人',bike:'自行车',car:'车辆',van:'停靠货车'};
  function actor(id,type,x,z,vx,vz,l,w){return {id,type,x,z,vx,vz,l,w}}
  function log(s,text){s.events.push({t:s.t,text})}
  function create(condition='clear',algorithm='predict',schedule='normal'){
    const s={condition,algorithm,schedule,t:0,tick:0,x:-37,v:8.2,a:0,done:false,mode:'沿线巡航',reason:'沿中心线向东通行',
      tracks:[],observations:[],previous:{},events:[],minGap:Infinity,peakBrake:0,stopped:0,
      actors:[actor('P1','person',-7.8,7.35,0,0,.58,.58),actor('B1','bike',8.7,-8.7,0,0,.65,1.8),
        actor('C1','car',2.3,-18,0,3,1.9,4.3),actor('C2','car',-2.3,26,0,-4,1.9,4.3),
        actor('C3','car',33,-2.4,-6.1,0,4.5,1.9),actor('V1','van',van.x,van.z,0,0,van.l,van.w)]};
    log(s,'试验开始');sense(s);return s;
  }
  function signal(s){
    const t=(s.t+(s.schedule==='red'?12:0))%27;
    return t<8?'green':t<10?'amber':t<23?'red':'green';
  }
  function crossGreen(s){
    const t=(s.t+(s.schedule==='red'?12:0))%27;
    return t>=11&&t<21;
  }
  // Slab intersection. Ignore the target's own bounding box.
  function blocked(x,z,tx,tz,box){
    let enter=0,exit=1;
    for(const [a,b,mid,size] of [[x,tx,box.x,box.l],[z,tz,box.z,box.w]]){
      const v=b-a,lo=mid-size/2,hi=mid+size/2;
      if(Math.abs(v)<1e-6){if(a<lo||a>hi)return false;continue}
      const p=(lo-a)/v,q=(hi-a)/v;
      enter=Math.max(enter,Math.min(p,q));exit=Math.min(exit,Math.max(p,q));
    }
    return enter<=exit&&enter<.98&&exit>.01;
  }
  function sense(s){
    const cfg=weather[s.condition], tracks=[], observations=[];
    for(const obj of s.actors){
      const samples=[];
      for(const cam of sensors){
        const c=Math.cos(cam.angle),d=Math.sin(cam.angle);
        const ox=s.x+.65*c,oz=lane+.55*d,dx=obj.x-ox,dz=obj.z-oz;
        const depth=dx*c+dz*d,right=-dx*d+dz*c,halfFov=Math.tan(52*Math.PI/180);
        if(depth<.2||Math.abs(right)>depth*halfFov||Math.hypot(dx,dz)>cfg.range)continue;
        if(blocks.some(b=>!(b===van&&obj.type==='van')&&blocked(ox,oz,obj.x,obj.z,b)))continue;
        // Synthetic pinhole features on a 640 px sensor. Estimate depth from
        // apparent height using a class-height prior, then unproject the centre.
        const f=320/halfFov,height=heights[obj.type];
        const u=Math.round(320+f*right/depth);
        const pixels=Math.max(1,Math.round((f*height/depth+cfg.noise*Math.sin(s.t+cam.angle))*4)/4);
        const estimated=f*height/pixels,side=(u-320)*estimated/f;
        samples.push({camera:cam.name,id:obj.id,u,pixels,depth:estimated,
          x:ox+c*estimated-d*side,z:oz+d*estimated+c*side});
      }
      if(!samples.length)continue;
      const sum=(key)=>samples.reduce((v,m)=>v+m[key],0)/samples.length;
      const x=sum('x'),z=sum('z'),ids=samples.map(m=>m.camera);
      const prev=s.previous[obj.id],age=prev?s.t-prev.time:Infinity;
      const vx=age<.6?(x-prev.x)/age:0,vz=age<.6?(z-prev.z)/age:0;
      const track={id:obj.id,type:obj.type,x,z,vx,vz,l:obj.l,w:obj.w,sources:ids};
      tracks.push(track);observations.push(...samples);
      if(!prev)log(s,'首次观测 '+obj.id+' · '+types[obj.type]);
      s.previous[obj.id]={x,z,time:s.t};
    }
    s.tracks=tracks;s.observations=observations;
  }
  function moveActors(s){
    const [p,b,...cars]=s.actors;
    p.vz=s.t>.35&&p.z>-8?-1.46:0;b.vz=s.t>7.2&&b.z<9?2.45:0;
    for(const c of cars.slice(0,2)){
      const sign=c.id==='C1'?1:-1;
      const gap=(-sign*9.2-c.z)*sign;
      const egoInBox=Math.abs(s.x)<7;
      let target=5;
      if(gap>=-.15&&(!crossGreen(s)||egoInBox))target=Math.min(5,Math.sqrt(2*3*Math.max(0,gap-.2)));
      const speed=Math.abs(c.vz);
      c.vz=sign*(speed+Math.min(1.8*dt,Math.max(-4*dt,target-speed)));
    }
    for(const a of s.actors){a.x+=a.vx*dt;a.z+=a.vz*dt}
  }
  function plan(s){
    const cfg=weather[s.condition],predict=s.algorithm==='predict';
    let target=8.2,mode='沿线巡航',reason='沿中心线向东通行';
    function limit(v,m,r){if(v<target){target=v;mode=m;reason=r}}
    const line=stopLine-(s.x+2.2);
    if(signal(s)!=='green'&&line>-.5)limit(Math.sqrt(2*cfg.decel*.68*Math.max(0,line-1.25-s.v*.35)),'信号停车','前方信号要求在停止线前等待');
    if(predict&&s.x<-5&&s.x>-36)
      limit(s.condition==='clear'?5.2:4.1,'盲区降速','地图提示站台遮挡，先降低过街速度');
    for(const tr of s.tracks){
      if(tr.type==='van'||tr.x+tr.l/2<s.x-2.2)continue;
      const gap=tr.x-tr.l/2-(s.x+2.2);
      const horizon=predict?Math.min(3,Math.max(.6,gap/Math.max(s.v,2))):0;
      const zNext=tr.z+tr.vz*horizon, margin=1.05+tr.w/2;
      if(Math.min(tr.z,zNext)>lane+margin||Math.max(tr.z,zNext)<lane-margin)continue;
      const v=Math.sqrt(2*(predict?cfg.decel*.72:cfg.decel)*Math.max(0,gap-1.15));
      limit(v,'目标让行',tr.id+' '+types[tr.type]+(predict?' 预计占用行驶路径':' 已进入行驶路径'));
    }
    return {target,mode,reason};
  }
  function step(s){
    if(s.done)return;
    const cfg=weather[s.condition],cmd=plan(s);
    if(cmd.mode!==s.mode)log(s,cmd.mode+' · '+cmd.reason);
    s.mode=cmd.mode;s.reason=cmd.reason;
    s.a=Math.max(-cfg.decel,Math.min(1.7,(cmd.target-s.v)/.25));
    s.peakBrake=Math.max(s.peakBrake,-s.a);
    const v=Math.max(0,s.v+s.a*dt);
    s.x+=(s.v+v)*dt/2;s.v=v;
    moveActors(s);s.tick++;s.t=s.tick*dt;
    if(s.tick%2===0)sense(s);
    if(s.v<.15)s.stopped+=dt;
    for(const a of s.actors){
      const gx=Math.abs(a.x-s.x)-(a.l+4.4)/2,gz=Math.abs(a.z-lane)-(a.w+1.9)/2;
      s.minGap=Math.min(s.minGap,Math.hypot(Math.max(0,gx),Math.max(0,gz)));
      if(gx<=0&&gz<=0){s.done=true;s.mode='发生接触';s.reason='车身边界与 '+a.id+' '+types[a.type]+' 重合';break}
    }
    if(!s.done&&(s.x>=finish||s.t>=75)){s.done=true;s.mode=s.x>=finish?'通过路口':'试验超时';s.reason='本轮记录已完成'}
    if(s.done)log(s,s.mode+' · '+s.reason);
  }
  function run(condition,algorithm,schedule){const s=create(condition,algorithm,schedule);while(!s.done)step(s);return s}
  return {dt,lane,van,buildings,heights,weather,types,sensors,signal,crossGreen,create,step,run};
})();
