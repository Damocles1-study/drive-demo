// Persistent road users follow a continuous itinerary in metre coordinates.
function createStreetLife(Network, Roadside, DriveChecks, pose, dt, sensing) {
 const N=Network,roads=N.roads,ends=[];let length=0;
 const signals=[];
 function reset(){ends.length=0;length=0;
 for(const e of roads){length+=e.len;ends.push(length)}
 signals.splice(0,signals.length,...Roadside.planSignals());
 }
 reset();
 function phase(t,offset){const u=((t+offset)%38+38)%38;return {color:u<16?'绿':u<19?'黄':'红',left:Math.ceil((u<16?16:u<19?19:38)-u)}}
 function edgeAt(d){const i=ends.findIndex(v=>v>=d);return roads[i<0?roads.length-1:i]}
 function point(d,lat){const e=edgeAt(d);const local=d-ends[e.index]+e.len;return lat===undefined?N.drivingPoint(e,local):N.laneSample(e,local,lat)}
 function curb(d){const e=edgeAt(d);return N.section(e,d-ends[e.index]+e.len).width/2}
 function create(s){
   let seed=s.cfg.seed>>>0;const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
   const corridor=[];for(let d=0;d<length;d+=2)corridor.push(point(d));
   const clearShoulder=(p,r)=>corridor.every(q=>Math.hypot(q.x-p.x,q.z-p.z)>r);
   const users=[];for(let d=30;d<length-8;d+=45+rand()*55){
     const type=rand()<.45?'ped':rand()<.6?'ebike':'car';
     const roadside=Math.max(4.8,curb(d));
     if(type==='ped'&&(!clearShoulder(point(d,roadside+1),3.8)||!clearShoulder(point(d,-roadside-1),3.8)))continue;
     if(type==='ebike'&&[-14,-7,0,7,14].some(n=>!clearShoulder(point(d+n,roadside+.3),3.4)))continue;
     if(ends.some(end=>Math.abs(d-end)<16))continue;
     users.push({d,type,roadside,phase:rand()*40,v:.85+rand()*.55});
   }
   if(s.cfg.trip==='rescue'||rand()<.5)users.push({d:Math.min(length-10,Math.max(25,length*.36)),type:'ambulance',phase:0,v:7});
   if(length>120&&(s.cfg.trip==='works'||rand()<.5)){
     const d=length*(.25+rand()*.45),cones=Array.from({length:4},(_,i)=>point(d+i*2.8,3.95));
     let clear=true;
     for(let at=0;clear&&at<length;at+=1.2){
       const p=point(at);
       clear=cones.every(q=>!DriveChecks.contact(p,{x:q.x,pz:q.z,y:0,ang:q.ang,type:'cone'},2.55));
     }
     if(clear)users.push({type:'works',d,v:0,phase:0});
   }
   for(let d=24;d<length-12;d+=18){
     const roadside=Math.max(4.8,curb(d));
     if(clearShoulder(point(d,roadside+1.4),4.1)){users.push({type:'dog',d,roadside,phase:0,v:.9});break}
   }
   if(length>65)users.push({type:'lead',d:32,phase:0,v:6});
   if(N.route.trackingLesson)users.length=0;
   const twoWay=[];
   for(const e of roads){
     const start=ends[e.index]-e.len;
     e.sections.forEach((section,i)=>{
       if(section.one||section.count<2)return;
       const from=start+e.marks[i],to=start+e.marks[i+1],last=twoWay.at(-1);
       if(last&&Math.abs(last.to-from)<.001)last.to=to;else twoWay.push({from,to});
     });
   }
   for(const u of users)if(u.type==='car'||u.type==='ambulance')
     u.oncoming=twoWay.find(q=>q.from+10<u.d&&u.d<=q.to);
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
 function updateHeading(a,previous){
   const dx=a.x-previous.x,dz=a.pz-previous.pz;
   const yaw=Math.hypot(dx,dz)>.005?Math.atan2(dz,dx):previous.ang;
   const turn=Math.atan2(Math.sin(yaw-previous.ang),Math.cos(yaw-previous.ang));
   a.ang=previous.ang+Math.max(-2.4*dt,Math.min(2.4*dt,turn));
 }
 // Optional simulation comparison: both participants know the road geometry.
 // Scan potential occupied stations, not the future frames of this run.
 function meetingLimit(s,along,d,u,id,stop,stopping=0){
   const approach=u.type==='ambulance'?7:4,gap=d-along;
   const range=s.cfg.meeting==='smooth'?5*(10+approach):Math.min(5*(10+approach),s.viewRange);
   if(u.wait){
     if(along<u.wait.clear)return d<=u.wait.line;
     delete u.wait;
   }
   if(!u.oncoming||gap<0||gap>range)return false;
   const sweep=[];
   for(let at=d;at>=Math.max(u.oncoming.from,along-5);at-=.5){
     const edge=edgeAt(at),p=N.drivingPoint(edge,at-ends[edge.index]+edge.len,true);
     sweep.push({at,x:p.x,pz:p.z,y:p.h,ang:p.ang+Math.PI,type:u.type});
   }
   let first=Infinity,last=0,near=-Infinity;
   for(let step=0;step<=Math.min(23,gap+5);step+=.5){
     const p=point(along+step);
     const hit=sweep.find(a=>DriveChecks.contact(p,a,s.cfg.body==='suv'?2.35:2.22));
     if(!hit)continue;
     first=Math.min(first,step);last=step;near=Math.max(near,hit.at);
   }
   if(!Number.isFinite(first))return false;
   // Give ego priority only with a 3 m lead. Hold the opposing vehicle
   // until ego clears the last overlap, even on a change of speed.
   if(d-near>first+3&&d-near-2.25>=stopping){
     u.wait={line:near+2.25,clear:along+last+1};
     return false;
   }
   stop(s.d+first-2.25,'弯道会车让行',id+'的车身可能占用前方弯道，提前等待');
   return false;
 }
 // Both centres must lie in the other's simulated camera cone. Test the
 // common line of sight against the previous tick, independent of user order.
 function mutualView(ego,other,actors,range){
   const x=other.x-ego.x,z=other.pz-ego.z,r=Math.hypot(x,z);
   if(!r||r>range)return '距离';
   const dx=x/r,dz=z/r;
   if(dx*Math.cos(ego.ang)+dz*Math.sin(ego.ang)<Math.cos(1.08)||
      dx*Math.cos(other.ang)+dz*Math.sin(other.ang)>-Math.cos(1.08))return '视角';
   sensing.prepare();
   if(sensing.cast(ego,dx,dz,r,sensing.nearby(ego,r)).building)return '建筑';
   for(const a of actors)if(a.id!==other.id&&['car','truck','ambulance','fire'].includes(a.type)&&
       sensing.motorRange(ego,dx,dz,a)<r)return '车辆';
   return '互见';
 }
 // Solve distance >= (v+w)*dt/2 + w²/(2*b) for the next speed w.
 function approachSpeed(v,cruise,b,distance){
   const next=Math.min(cruise,v+2*dt);
   if(distance===Infinity)return next;
   const cap=Math.sqrt(Math.max(0,(b*dt/2)**2+2*b*(distance-v*dt/2)))-b*dt/2;
   return Math.max(0,v-b*dt,Math.min(next,cap));
 }
 function apply(s,e,{limit,stop},lane,previousActors,grip){
   const ego=pose(s),origin=ends[Number(e.id.slice(3))]-e.len,along=origin+s.d;
   const signal=signals.find(q=>q.edge===e && q.d>s.d+2.24);
   s.signalStop=null;
   if(signal){
     const f=phase(s.t,signal.offset);s.actual=f.color+' '+f.left+'s';s.cloud=s.cfg.link==='loss'&&Math.floor(s.t/5)%3===0?'消息丢失':phase(s.t+(s.cfg.link==='loss'?-6:3),signal.offset).color+' · 模拟';
     if(s.cloud==='消息丢失'&&signal.d-s.d<45)limit(4,'路口消息失效','切换到现场信号识别，减速复核');
     const gap=signal.d-s.d-2.5;
     if(s.cfg.preview&&gap>0&&gap<40)limit(4,'遮挡路口预瞄','接近停止线时提前观察侧向来车');
     if(f.color!=='绿'&&gap>0){
       s.signalStop=signal.d-2.5;
       stop(signal.d-2.8,'信号控制','车头预留停止线距离，等待路口放行');
     }else if(f.color!=='绿'&&s.d+2.25<signal.d)s.signalStop=s.d;
   }
   if(N.route.trackingLesson==='corner'){
     const speed=3.4, alongLead=24+s.t*speed;
     if(alongLead<length){
       const i=ends.findIndex(v=>v>=alongLead),edge=roads[i],d=alongLead-ends[i]+edge.len;
       const q=pose({id:edge.id,d,lat:lane,path:roads.slice(i).map(r=>r.id),prevId:roads[i-1]?.id,prevLat:lane,dir:1});
       s.actors.push({id:'转弯前车',type:'car',d:alongLead-origin,z:lane,x:q.x,y:q.h,pz:q.z,ang:q.ang,speed,opacity:Math.min(1,(length-alongLead)/6)});
     }
   }else if(N.route.trackingLesson){
     // The van moves across the sightline. Visibility is computed from both rendered bodies.
     const t=s.t, smooth=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u)};
     const span=N.section(e,s.d).laneWidth;
     const shift=span*(1-smooth((t-3)/3)+smooth((t-5.8)/3));
     const v=2.3, exit=Math.max(0,t-11);
     const advance=v*t+.65*Math.min(exit,4)**2+5.2*Math.max(0,exit-4);
     for(const [id,type,offset,side] of [['前方轿车','car',27,lane],['并线厢货','truck',16,lane+shift]]){
       const slowed=type==='car'?Math.min(4,Math.max(0,t-4)):0;
       const d=offset+advance-.5*slowed, q=N.laneSample(e,d,side);
       if(d>=e.len)continue;
       const ds=u=>u>0&&u<1?6*u*(1-u):0;
       const lateral=type==='truck'?span/3*(ds((t-5.8)/3)-ds((t-3)/3)):0;
       const speed=v+1.3*Math.min(exit,4)-(slowed>0&&slowed<4?.5:0);
       s.actors.push({id,type,d,z:side,x:q.x,y:q.h,pz:q.z,ang:q.ang+Math.atan2(lateral,speed),speed,opacity:Math.min(1,(e.len-d)/7)});
     }
   }
   for(const [i,u] of s.life.users.entries()){
     const clock=(u.clock||0)+dt;u.clock=clock;
     if(u.type==='works'){
       if(Math.abs(u.d-along)>150)continue;
       for(let j=0;j<4;j++){
         const q=point(u.d+j*2.8,3.95);
         s.actors.push({id:'施工锥桶'+j,type:'cone',x:q.x,pz:q.z,y:q.h,ang:q.ang,d:u.d+j*2.8-origin,z:3.95,speed:0});
       }
       if(along>u.d-30&&along<u.d+13)limit(3.8,'施工区控速','锥桶占用路缘，保持车道中心低速通过');
       continue;
     }
     let d=u.d,z,angle=0,speed=0;
     if(u.type==='ped'||u.type==='ebike'||u.type==='dog'){
       // An oval with tangent semicircles at the ends gives riders and walkers room to turn.
       const walk=u.type==='ped',half=walk?u.roadside+.25:u.type==='dog'?3:12,r=walk?.65:u.type==='dog'?.55:1.15;
       const straight=2*half,arc=Math.PI*r,lap=2*(straight+arc);
       const t=(clock*u.v+u.phase)%lap;
       let x,y,yaw;
       if(t<straight){x=t-half;y=-r;yaw=0}
       else if(t<straight+arc){yaw=(t-straight)/r;x=half+r*Math.sin(yaw);y=-r*Math.cos(yaw)}
       else if(t<2*straight+arc){x=half-(t-straight-arc);y=r;yaw=Math.PI}
       else{yaw=Math.PI+(t-2*straight-arc)/r;x=-half+r*Math.sin(yaw);y=-r*Math.cos(yaw)}
       d+=walk?-y:x;z=walk?x:(u.roadside+(u.type==='dog'?1.9:1.4))+y;angle=yaw+(walk?Math.PI/2:0);
       speed=u.v;
     }
     else if(u.type==='lead'||!u.oncoming){
       speed=u.type==='ambulance'?7:u.type==='lead'?u.v:4;d+=clock*speed;if(d>=length)continue;
       const edge=edgeAt(d);z=N.section(edge,d-ends[edge.index]+edge.len).center;
     }
     else {
       const {from,to}=u.oncoming;speed=u.type==='ambulance'?-7:-4;
       d=to-((to-u.d-clock*speed)%(to-from+160));if(d<from)continue;
       const edge=edgeAt(d);z=-N.section(edge,d-ends[edge.index]+edge.len).center;angle=Math.PI;
     }
     if(u.retreat){
       const half=u.roadside+.25,gap=u.retreat.side*(half+.65)-u.retreat.z;
       d=u.d;
       u.retreat.z+=Math.sign(gap)*Math.min(Math.abs(gap),u.v*dt);
       z=u.retreat.z;angle=u.retreat.side*Math.PI/2;
       if(along>d+8&&Math.abs(gap)<.05){u.clock=0;u.phase=u.retreat.side>0?2*half+Math.PI*.65/2:4*half+1.5*Math.PI*.65;u.retreat=null}
     }
     if(Math.abs(d-along)>160)continue;
     const motor=['car','lead','ambulance'].includes(u.type),edge=edgeAt(d);
     const p=motor?N.drivingPoint(edge,d-ends[edge.index]+edge.len,speed<0):point(d,z),id=({lead:'同向轿车',dog:'路旁小犬',ped:'过街行人',ebike:'路缘骑手',car:'对向车',ambulance:'救护车'})[u.type]+(i+1);
     let a={id,type:u.type==='lead'?'car':u.type,x:p.x,y:p.h,pz:p.z,ang:p.ang+angle,d:d-origin,z,speed};
     const previous=s.life.positions.get(i);
     const smooth=s.cfg.meeting==='smooth',meeting=(smooth||s.cfg.meeting==='yield')&&motor&&speed<0;
     if(meeting){
       const adjacent=previous&&Math.abs(previous.at+dt-s.t)<1e-6&&
          Math.abs(d-(previous.d+previous.origin)-speed*dt)<1e-5;
       let wait=false;
       if(smooth&&adjacent){
         const view=mutualView(ego,previous,previousActors,s.viewRange);
         const at=previous.d+previous.origin,v=Math.abs(previous.speed),b=4*grip;
         if(view==='互见')u.seen={at,v,t:s.t};
         // Bridge a brief loss with a constant-speed estimate. Existing
         // reservations are released by ego distance even after sight is lost.
         if(u.wait||u.seen&&s.t-u.seen.t<=2){
           const estimate=u.wait?at:u.seen.at-u.seen.v*(s.t-u.seen.t);
           meetingLimit(s,along,estimate,u,id,stop,v*v/(2*b));
         }
         const room=u.wait?Math.max(0,at-u.wait.line):Infinity;
         const next=approachSpeed(v,-speed,b,room);
         const travel=(v+next)*dt/2;
         u.clock-=dt-travel/(-speed);
         d=at-travel;
         const road=edgeAt(d),q=N.drivingPoint(road,d-ends[road.index]+road.len,true);
         a={...a,d:d-origin,x:q.x,pz:q.z,y:q.h,ang:q.ang+Math.PI,speed:-next,view};
         if(u.wait&&next<1e-6)a.waiting='预约让行';
       }else if(!smooth)wait=meetingLimit(s,along,d,u,id,stop);
       else{
         delete u.seen;delete u.wait;
         // Reappearance within a vehicle length has no previous sensor
         // sample. Retain a separate, explicit simulation protection event.
         if(Math.hypot(a.x-ego.x,a.pz-ego.z)<DriveChecks.sizes[a.type][0]){
           limit(0,'近距出现保护',id+'首次出现时已在一车长内');
         }
       }
       // A wrapped itinerary or re-entry after culling has no adjacent pose.
       if(adjacent){
         updateHeading(a,previous);
         if(wait||DriveChecks.contact(ego,a,2.18)){
           u.clock=clock-dt;
           a={...previous,d:previous.d+previous.origin-origin,speed:0,waiting:wait?'预约让行':'近场占用'};
         }
         if(a.waiting&&previous.waiting!==a.waiting)s.events.push({t:s.t,road:s.id,who:'弯道会车',msg:id+' · '+a.waiting});
       }else if(DriveChecks.contact(ego,a,2.25))continue;
       a.at=s.t;
     }else{
       if(!previous&&DriveChecks.contact(ego,a,2.25))continue;
       if(previous&&DriveChecks.contact(ego,a,2.18)){
         a={...previous,d:previous.d+(previous.origin??origin)-origin};if(u.type==='ped')u.clock-=dt;
         if(u.type==='ped'&&!u.retreat)u.retreat={z:previous.z,side:previous.z>lane?1:-1};
       }
       if(previous)updateHeading(a,previous);
     }
     a.origin=origin;
     if(meeting)d=a.d+origin;
     a.opacity=Math.min(1,u.type==='lead'?(length-d)/8:1,(160-Math.abs(d-along))/22);
     if(['car','ambulance'].includes(u.type)){
       const from=u.oncoming?.from||0,to=u.oncoming?.to||length;
       a.opacity*=Math.min(1,(d-from)/8,(to-d)/8);
     }
     s.life.positions.set(i,a);s.actors.push(a);
     if(u.type==='ambulance'&&Math.abs(d-along)<75){
       const heard=listen(s.t,Math.abs(d-along),i);s.life.history.push(heard.confidence>.65?heard.hz:0);if(s.life.history.length>8)s.life.history.shift();
       s.siren={...heard,identified:s.life.history.includes(500)&&s.life.history.includes(750)};
       if(s.siren.identified)limit(3,'警笛让行','识别交替双音，靠右控速让出通道');
     }
   }
   if(s.cfg.leadBrake&&e.len>45){
     const d=Math.min(e.len-4,22+Math.max(0,s.t-s.startTime-9)*4),p=N.drivingPoint(e,d);
     if(d<e.len-4)s.actors.push({id:'临停前车',type:'car',d,z:lane,x:p.x,pz:p.z,y:p.h,ang:p.ang,speed:s.t-s.startTime>9?4:0});
   }
   return lane;
 }
 return {create,apply,phase,signals,listen,reset,mutualView,approachSpeed};
}
