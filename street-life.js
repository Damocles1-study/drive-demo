// Persistent road users follow a continuous itinerary in metre coordinates.
const StreetLife=(()=>{
 const N=Network,roads=N.roads,ends=[];let length=0;
 const signals=[];
 function reset(){ends.length=0;length=0;
 for(const e of roads){length+=e.len;ends.push(length)}
 signals.splice(0,signals.length,...roads.filter(e=>e.len>50).map(edge=>{const d=edge.len-9;return {edge,d,p:N.sample(edge,d,4.6),offset:Math.floor(edge.pts[0][0])%38}}));
 }
 reset();
 function phase(t,offset){const u=((t+offset)%38+38)%38;return {color:u<16?'绿':u<19?'黄':'红',left:Math.ceil((u<16?16:u<19?19:38)-u)}}
 function point(d,lat){let i=ends.findIndex(v=>v>=d);if(i<0)i=ends.length-1;return N.sample(roads[i],d-(ends[i]-roads[i].len),lat)}
 function create(s){
   let seed=s.cfg.seed>>>0;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
   const corridor=[];for(let d=0;d<length;d+=2)corridor.push(point(d,1.65));
   const clearShoulder=(p,r)=>corridor.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>r);
   const users=[];for(let d=30;d<length-8;d+=45+rand()*55){
     const type=rand()<.45?'ped':rand()<.6?'ebike':'car';
     if(type==='ped'&&(!clearShoulder(point(d,6),3.8)||!clearShoulder(point(d,-6),3.8)))continue;
     if(type==='ebike'&&[-14,-7,0,7,14].some(n=>!clearShoulder(point(d+n,5.7),3.4)))continue;
     if(ends.some(end=>Math.abs(d-end)<16))continue;
     users.push({d,type,phase:rand()*40,v:.85+rand()*.55});
   }
   if(s.cfg.trip==='rescue'||rand()<.5)users.push({d:Math.min(length-10,Math.max(25,length*.36)),type:'ambulance',phase:0,v:7});
   if(length>120&&(s.cfg.trip==='works'||rand()<.5)){
     const d=length*(.25+rand()*.45),cones=Array.from({length:4},(_,i)=>point(d+i*2.8,3.95));
     let clear=true;
     for(let at=0;clear&&at<length;at+=1.2){
       const p=point(at,1.65);
       clear=cones.every(q=>!DriveChecks.contact(p,{x:q.x,pz:q.z,y:0,ang:q.ang,type:'cone'},2.55));
     }
     if(clear)users.push({type:'works',d,v:0,phase:0});
   }
   if(N.route.trackingLesson)users.length=0;
   return {users,history:[],positions:new Map()};
 }
 const sampleRate=4000,block=64;
 function tone(t){return Math.floor(t/.6)%2?750:500}
 function listen(t,range,seed){
   // Evaluate the two spectral bins from simulated microphone samples, including road noise.
   const hz=tone(t),level=1/(1+(range/31)**2);
   let c1=0,s1=0,c2=0,s2=0,total=0;
   for(let i=0;i<block;i++){
     const u=t+i/sampleRate;
     const wave=level*Math.sin(2*Math.PI*hz*u)+.12*Math.sin(2*Math.PI*181*u+seed)+.08*Math.cos(2*Math.PI*313*u);
     const a=2*Math.PI*500*i/sampleRate,b=a*1.5;
     total+=wave*wave;c1+=wave*Math.cos(a);s1+=wave*Math.sin(a);c2+=wave*Math.cos(b);s2+=wave*Math.sin(b);
   }
   const lo=c1*c1+s1*s1,hi=c2*c2+s2*s2,confidence=Math.min(1,2*Math.max(lo,hi)/(block*total));
   return {hz:hi>lo?750:500,confidence,level};
 }
 function apply(s,e,{limit,stop},lane){
   const ego=Trip.pose(s),origin=ends[Number(e.id.slice(3))]-e.len,along=origin+s.d;
   const signal=signals.find(q=>q.edge===e);
   if(signal){
     const f=phase(s.t,signal.offset);s.actual=f.color+' '+f.left+'s';s.cloud=s.cfg.link==='loss'&&Math.floor(s.t/5)%3===0?'消息丢失':phase(s.t+(s.cfg.link==='loss'?-6:3),signal.offset).color+' · 模拟';
     if(s.cloud==='消息丢失'&&signal.d-s.d<45)limit(4,'路口消息失效','切换到现场信号识别，减速复核');
     const gap=signal.d-s.d-2.5;
     if(s.cfg.preview&&gap>0&&gap<40)limit(4,'遮挡路口预瞄','接近停止线时提前观察侧向来车');
     if(f.color!=='绿'&&gap>0)stop(signal.d-2.8,'信号控制','车头预留停止线距离，等待路口放行');
   }
   if(N.route.trackingLesson==='corner'){
     const speed=3.4, alongLead=24+s.t*speed;
     if(alongLead<length){
       const i=ends.findIndex(v=>v>=alongLead),edge=roads[i],d=alongLead-ends[i]+edge.len;
       const q=Trip.pose({id:edge.id,d,lat:lane,path:roads.slice(i).map(r=>r.id),prevId:roads[i-1]?.id,prevLat:lane,dir:1});
       s.actors.push({id:'转弯前车',type:'car',d:alongLead-origin,z:lane,x:q.x,y:q.h,pz:q.z,ang:q.ang,speed,opacity:Math.min(1,(length-alongLead)/6)});
     }
   }else if(N.route.trackingLesson){
     // The van moves across the sightline. Visibility is computed from both rendered bodies.
     const t=s.t, smooth=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u)};
     const shift=3.3*(1-smooth((t-3)/3)+smooth((t-5.8)/3));
     const v=2.3, exit=Math.max(0,t-11);
     const advance=v*t+.65*Math.min(exit,4)**2+5.2*Math.max(0,exit-4);
     for(const [id,type,offset,side] of [['前方轿车','car',27,lane],['并线厢货','truck',16,lane+shift]]){
       const slowed=type==='car'?Math.min(4,Math.max(0,t-4)):0;
       const d=offset+advance-.5*slowed, q=N.sample(e,d,side);
       if(d>=e.len)continue;
       const ds=u=>u>0&&u<1?6*u*(1-u):0;
       const lateral=type==='truck'?1.1*(ds((t-5.8)/3)-ds((t-3)/3)):0;
       const speed=v+1.3*Math.min(exit,4)-(slowed>0&&slowed<4?.5:0);
       s.actors.push({id,type,d,z:side,x:q.x,y:q.h,pz:q.z,ang:q.ang+Math.atan2(lateral,speed),speed,opacity:Math.min(1,(e.len-d)/7)});
     }
   }
   for(const [i,u] of s.life.users.entries()){
     const clock=(u.clock||0)+Trip.dt;u.clock=clock;
     if(u.type==='works'){
       if(Math.abs(u.d-along)>150)continue;
       for(let j=0;j<4;j++){
         const q=point(u.d+j*2.8,3.95);
         s.actors.push({id:'施工锥桶'+j,type:'cone',x:q.x,pz:q.z,y:q.h,ang:q.ang,d:u.d+j*2.8-origin,z:3.95,speed:0});
       }
       if(along>u.d-30&&along<u.d+13)limit(3.8,'施工区控速','锥桶占用路缘，保持车道中心低速通过');
       continue;
     }
     const cycle=(clock*u.v+u.phase)%48;
     let d=u.d,z,angle=0,speed=0;
     if(u.type==='ped'){z=cycle<12?6-cycle:cycle<24?-6:cycle<36?cycle-30:6;angle=cycle<24?-Math.PI/2:Math.PI/2}
     else if(u.type==='ebike'){d+=14*Math.sin((clock+u.phase)/14);z=5.7;angle=Math.cos((clock+u.phase)/14)<0?Math.PI:0}
     else {d=length-((length-u.d+clock*(u.type==='ambulance'?7:4))%(length+160));if(d<0)continue;z=-1.85;angle=Math.PI;speed=-4}
     if(u.retreat){
       const gap=u.retreat.side*6-u.retreat.z;
       u.retreat.z+=Math.sign(gap)*Math.min(Math.abs(gap),u.v*Trip.dt);
       z=u.retreat.z;angle=u.retreat.side*Math.PI/2;
       if(along>d+8&&Math.abs(gap)<.05){u.clock=0;u.phase=u.retreat.side>0?42:18;u.retreat=null}
     }
     const last=s.life.positions.get(i);
     if(last&&u.type==='ebike'){
       const lastD=last.d+last.origin;d=lastD+Math.max(-Trip.dt,Math.min(Trip.dt,d-lastD));
     }
     if(Math.abs(d-along)>160)continue;
     const p=point(d,z),id=({ped:'过街行人',ebike:'路缘骑手',car:'对向车',ambulance:'救护车'})[u.type]+(i+1);
     let a={id,type:u.type,x:p.x,y:p.h,pz:p.z,ang:p.ang+angle,d:d-origin,z,speed};
     const previous=s.life.positions.get(i);
     if(!previous&&DriveChecks.contact(ego,a,2.25))continue;
     if(previous&&DriveChecks.contact(ego,a,2.18)){
       a={...previous,d:previous.d+(previous.origin??origin)-origin};if(u.type==='ped')u.clock-=Trip.dt;
       if(u.type==='ped'&&!u.retreat)u.retreat={z:previous.z,side:previous.z>lane?1:-1};
     }
     a.origin=origin;
     a.opacity=Math.min(1,(160-Math.abs(d-along))/22);
     if(['car','ambulance'].includes(u.type))a.opacity*=Math.min(1,d/8,(length-d)/8);
     s.life.positions.set(i,a);s.actors.push(a);
     if(u.type==='ambulance'&&Math.abs(d-along)<75){
       const heard=listen(s.t,Math.abs(d-along),i);s.life.history.push(heard.confidence>.65?heard.hz:0);if(s.life.history.length>8)s.life.history.shift();
       s.siren={...heard,identified:s.life.history.includes(500)&&s.life.history.includes(750)};
       if(s.siren.identified)limit(3,'警笛让行','识别交替双音，靠右控速让出通道');
     }
   }
   if(s.cfg.leadBrake&&e.len>45){
     const d=Math.min(e.len-4,22+Math.max(0,s.t-s.startTime-9)*4),p=N.sample(e,d,lane);
     if(d<e.len-4)s.actors.push({id:'临停前车',type:'car',d,z:lane,x:p.x,pz:p.z,y:p.h,ang:p.ang,speed:s.t-s.startTime>9?4:0});
   }
   return lane;
 }
 return {create,apply,phase,signals,listen,reset};
})();