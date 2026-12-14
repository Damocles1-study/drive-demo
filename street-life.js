// Persistent road users follow a continuous itinerary in metre coordinates.
function createStreetLife(Network, Roadside, DriveChecks, pose, dt, sensing) {
 const N=Network,roads=N.roads,ends=[];let length=0;
 const signals=[];
 const full=s=>s.cfg.meeting==='world'||s.cfg.meeting==='junction'||s.cfg.meeting==='crosswalk'||s.cfg.meeting==='priority';
 const independent=s=>s.cfg.meeting==='traffic'||full(s);
 function reset(){priorityModel=crossings=undefined;ends.length=0;length=0;
 for(const e of roads){length+=e.len;ends.push(length)}
 signals.splice(0,signals.length,...Roadside.planSignals());
 }
 // Plans contain functions, never part of Trip state. Rebuild lazily on
 // checkpoint restore, including a fresh simulation with the same route.
 let crossings,priorityModel;
 function junctions(priority=false){
   if(priority){
     if(!priorityModel){
       if(!Routes.canJoin(N.route))return {rows:[],plans:[],issues:[],narrow:[],entries:[]};
       const graph=DriveLanes.createLaneGraph(Routes.surveySegments(),N.route.turnRules,ShanghaiData.signals);
       priorityModel=DriveLanes.connectTraffic(graph,roads,signals,true);
     }
     return priorityModel;
   }
   if(!crossings){
     if(!Routes.canJoin(N.route))return {rows:[],plans:[],issues:[]};
     const graph=DriveLanes.createLaneGraph(Routes.surveySegments(),[],ShanghaiData.signals);
     crossings=DriveLanes.connectTraffic(graph,roads,signals);
   }
   return crossings;
 }
 function loopPoint(life,u,clock){
   let d=u.d,z,angle;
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
   if(life.outside&&u.type==='ebike'&&y>0){
     const dog=life.users.find(q=>q.type==='dog');
     if(dog&&Math.abs(dog.roadside-u.roadside)<1){
       const w=Math.max(0,Math.min(1,(10-Math.abs(d-dog.d))/4));
       z+=1.5*w*w*(3-2*w)*(y/r)**2;
     }
   }
   if(u.bypass){
     const route=u.bypass;
     ({d,z,angle}=bypassPoint(route,clock*u.v+(u.phase%route.lap)*route.length/route.lap));
   }
   return {d,z,angle};
 }
 // Predict unimpeded motion on each vulnerable user's own loop. No future
 // replay samples. A later stop or retreat can invalidate this forecast.
 function forecastConflict(life,plan,others,start){
   const candidates=others.filter(a=>['ped','dog','ebike'].includes(a.type)&&
     Math.abs(a.d+a.origin-plan.station)<55).map(a=>({
       a,u:life.users[Number(a.id.replace(/^\D+/,''))-1],
       radius:2.45+Math.hypot(...DriveChecks.sizes[a.type])/2+.55
     })).filter(q=>q.u);
   if(!candidates.length)return;
   let d=start,v=0;
   for(let step=1;d<plan.end;step++){
     if(step>=3){
       const next=Math.min(v+2*dt,4);
       d=Math.min(plan.end,d+dt*(v+next)/2);v=next;
     }
     const {point:[x,z]}=plan.pose(d);
     for(const {a,u,radius} of candidates){
       const q=loopPoint(life,u,u.clock+step*dt),p=point(q.d,q.z);
       if(Math.hypot(p.x-x,p.z-z)<radius)return a;
     }
   }
 }
 // A request waits outside the simulated conflict area. Once committed
 // it remains a physical participant up to and including the clearance step.
 function narrowTraffic(s,along,origin,previous,active){
   const tick=Math.round(s.t/dt),plans=junctions(true).narrow;
   for(const [i,p] of plans.entries()){
     const c=s.life.requests[i],id='窄道来车'+(i+1);
     if(c.clear||along<p.station-65)continue;
     c.request??=tick;
     if(!c.grant){
       if(along<p.reverse+9)continue;
       const ego=pose(s);
       if(p.points.some(([x,z])=>Math.hypot(ego.x-x,ego.z-z)<5.5))continue;
       if(active.some(q=>q.forward<p.reverse+10&&q.reverse>p.forward-10))continue;
       const block=previous.find(a=>{
         if(a.speed>0&&['ped','dog','ebike'].includes(a.type))return false;
         const radius=2.8+Math.hypot(...DriveChecks.sizes[a.type])/2;
         return p.points.some(([x,z])=>Math.hypot(a.x-x,a.pz-z)<radius);
       })||forecastConflict(s.life,p,previous,c.d);
       if(block){c.block??={tick,id:block.id};continue}
       c.grant=tick;
     }
     active.push(p);
     if(tick-c.grant>=2){
       const v=Math.min(4,c.v+2*dt);
       c.d=Math.min(p.end,c.d+(v+c.v)*dt/2);c.v=v;
       if(c.d===p.end)c.clear=tick;
     }
     const {point:[x,pz],angle:ang}=p.pose(c.d),ref=point(p.station,0);
     const z=(pz-ref.z)*Math.cos(ref.ang)-(x-ref.x)*Math.sin(ref.ang);
     const a={id,type:'car',x,pz,ang,y:0,d:p.station-origin,origin,z,speed:c.v,
       narrow:i,progress:c.d,action:c.clear?'窄道驶离':c.grant===tick?'窄道获准':'窄道通行',opacity:1};
     if(Math.abs(p.station-along)>160){a.opacity=0;s.life.outside.push(a)}
     else s.actors.push(a);
   }
 }
 function crossTraffic(s,along,origin,ego,previous,stop){
   const active=[],tick=Math.round(s.t/dt);
   for(const [i,plan] of junctions(!!s.life.requests).plans.entries()){
     const car=s.life.crossings[i];
     if(car.clear||plan.station-along>65)continue;
     if(car.noSpace){car.deferred++;continue}
     const id='横向车'+(i+1),offset=plan.offset+19,color=phase(s.t,offset).color;
     const others=[{id:'自车',x:ego.x,pz:ego.z,origin,d:s.d,direction:1},...previous.filter(a=>a.id!==id)];
     function occupied(points,predict=false){
       return others.find(a=>{
         if(predict&&a.speed>0&&['ped','dog','ebike'].includes(a.type))return false;
         const size=DriveChecks.sizes[a.type]||[4.5,2.05];
         const radius=Math.hypot(...size)/2+2.45+.3;
         return points.some(([x,z])=>(a.x-x)**2+(a.pz-z)**2<radius**2);
       });
     }
     if(!car.enter){
       const block=occupied([plan.slots[car.slot]])||s.life.requests&&previous.find(a=>
         Math.abs(a.approach-plan.station)<.01&&a.origin+a.d>plan.station+7);
       if(block){car.deferred++;continue}
       car.enter=tick;
     }
     let action='横向等灯',target='';
     if(!car.grant&&color==='绿'){
       // Require the nose to cross while green, including two reaction ticks.
       const gap=-car.start-2.2;
       const delay=.4+dt*Math.ceil((gap<=4?Math.sqrt(gap):2+(gap-4)/4)/dt);
       if(phase(s.t+delay,offset).color!=='绿')action='等待下轮绿灯';
       else{
         // A main-road vehicle past its own stop line retains priority
         // through the far line, even if temporarily stopped off our path.
         const committed=others.find(a=>{
           if(!a.direction)return false;
           const at=a.origin+a.d,half=(DriveChecks.sizes[a.type]?.[0]??4.5)/2;
           return at+half>=plan.forward&&at-half<=plan.reverse;
         });
         const path=plan.points.slice(plan.slots.length-1-car.slot);
         const block=committed||occupied(path,true)||forecastConflict(s.life,plan,others,car.start);
         if(block){
           action='等待净空';target=block.id;car.blocked++;
           car.firstBlock??={tick,target};
         }else car.grant=tick;
       }
     }
     if(car.grant){
       active.push(plan);
       action='横向获准';
       if(tick-car.grant>=2){
         const v=Math.min(4,car.v+2*dt);
         car.d=Math.min(plan.end,car.d+(car.v+v)*dt/2);
         car.v=v;
         action='横向通行';
         if(car.d===plan.end){car.clear=tick;action='横向驶离'}
       }
       // A committed crossing keeps the resource until its tail clears,
       // including a possible change to a main-road green.
       const gap=plan.forward-along;
       if(gap>2.25&&gap<65){
         const line=s.d+gap;
         stop(line-2.8,'路口预约让行',id+'尚未驶离冲突区');
         s.signalStop=Math.min(s.signalStop??Infinity,Math.max(s.d,line-2.5));
       }
     }
     const {point:[x,pz],angle:ang}=plan.pose(car.d);
     const ref=point(plan.station,0);
     const z=(pz-ref.z)*Math.cos(ref.ang)-(x-ref.x)*Math.sin(ref.ang);
     const actor={id,type:'car',x,pz,y:0,ang,origin,d:plan.station-origin,z,speed:car.v,
       cross:i,progress:car.d,action,target,color,opacity:1};
     if(Math.abs(plan.station-along)>160){actor.opacity=0;s.life.outside.push(actor)}
     else s.actors.push(actor);
   }
   return active;
 }
 reset();
 function phase(t,offset){const u=((t+offset)%38+38)%38;return {color:u<16?'绿':u<19?'黄':'红',left:Math.ceil((u<16?16:u<19?19:38)-u)}}
 function edgeAt(d){const i=ends.findIndex(v=>v>=d);return roads[i<0?roads.length-1:i]}
 function point(d,lat){const e=edgeAt(d);const local=d-ends[e.index]+e.len;return lat===undefined?N.drivingPoint(e,local):N.laneSample(e,local,lat)}
 function curb(d){const e=edgeAt(d);return N.section(e,d-ends[e.index]+e.len).width/2}
 // Preserve the two ends of the crossing. Search both sides of the cones,
 // then parameterize the shortest clear loop by its world-space arc length.
 function walkBypass(u,works){
   if(!works||u.d<works.d-5||u.d>works.d+14)return;
   const cones=Array.from({length:4},(_,i)=>point(works.d+2.8*i,3.95));
   const half=u.roadside+.25,r=.65,arc=Math.PI*r,straight=2*half,lap=2*(straight+arc);
   const clearance=(Math.hypot(...DriveChecks.sizes.ped)+Math.hypot(...DriveChecks.sizes.cone))/2+.15;
   const n=4*Math.ceil(lap/.16);
   let best,original;
   for(const offset of [0,-1,1,-1.25,1.25,-1.5,1.5,-2,2]){
     const path=[];
     let last,length=0,clear=true;
     for(let i=0;i<=n;i++){
       const t=lap*i/n,back=t>=straight+arc,at=back?t-straight-arc:t;
       const turn=Math.max(0,at-straight)/r,sign=back?-1:1;
       const z=sign*(Math.min(straight,at)-half+r*Math.sin(turn));
       const f=Math.min(1,Math.abs(z-3.95)/(z>3.95?half+r-3.95:2.4));
       const d=u.d+sign*r*Math.cos(turn)+offset*(1-f*f*(3-2*f));
       const q=point(d,z);
       if(cones.some(c=>Math.hypot(c.x-q.x,c.z-q.z)<clearance))clear=false;
       if(last)length+=Math.hypot(last.x-q.x,last.z-q.z);
       path.push({d,z,length});
       last=q;
     }
     if(!offset){
       if(clear)return;
       original=length;
     }else if(clear&&(!best||length<best.length))best={path,length,original,lap,offset};
   }
   return best;
 }
 function bypassPoint(route,t){
   const {path,length}=route,at=t%length;
   let lo=0,hi=path.length-1;
   while(hi-lo>1){
     const m=(hi+lo)>>1;
     if(path[m].length<at)lo=m;else hi=m;
   }
   const a=path[lo],b=path[hi],f=(at-a.length)/(b.length-a.length||1);
   return {d:a.d+(b.d-a.d)*f,z:a.z+(b.z-a.z)*f,angle:Math.atan2(b.z-a.z,b.d-a.d)};
 }
 // Plan the location before the first tick. Keep the oval, phase and
 // pace intact. A pedestrian already on the road never gets repositioned.
 function placeCrosswalk(life,u,clearShoulder,priority){
   const plans=junctions(priority).plans.filter(p=>Math.abs(p.station-u.d)<60);
   if(!plans.length)return;
   const lap=4*(u.roadside+.25)+2*Math.PI*.65;
   const radius=3+Math.hypot(...DriveChecks.sizes.ped)/2;
   function sample(user){
     return Array.from({length:Math.ceil(lap/.1)},(_,i)=>{
       const q=loopPoint(life,user,.1*i/user.v);
       return point(q.d,q.z);
     });
   }
   const loop=sample(u);
   const conflict=plans.find(p=>{
     const path=p.points.slice(p.slots.length-1);
     return loop.every(q=>path.some(([x,z])=>Math.hypot(q.x-x,q.z-z)<radius));
   });
   if(!conflict)return;
   const dir=u.d<conflict.station?-1:1;
   const works=life.users.find(a=>a.type==='works');
   const placement=u.placement={from:u.d,node:conflict.node,shift:0};
   for(let i=1;i<=24;i++){
     const d=u.d+dir*i/2;
     if(d<1||d>length-1||ends.some(end=>Math.abs(end-d)<1))break;
     if(junctions(priority).rows.some(p=>p.node!==conflict.node&&dir*(p.station-u.d)>0&&dir*(p.station-d)<1))break;
     if(curb(d)>u.roadside||works&&d>=works.d-5&&d<=works.d+14)continue;
     const endsClear=[-1,1].every(sign=>clearShoulder(point(d,sign*(u.roadside+.9)),3.8));
     if(!endsClear)continue;
     const trial=sample({...u,d});
     if(plans.some(p=>trial.some(q=>p.nearSide([q.x,q.z],.5)||
         p.points.some(([x,z])=>Math.hypot(q.x-x,q.z-z)<radius+.2))))continue;
     placement.shift=d-u.d;
     u.d=d;
     return;
   }
 }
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
   const life={users,history:[],positions:new Map()};
   if(independent(s)||s.cfg.meeting==='smooth')life.rejected=0;
   if(full(s)){
     life.outside=[];
     const works=users.find(u=>u.type==='works');
     for(const u of users)if(u.type==='ped')u.bypass=walkBypass(u,works);
   }
   if(s.cfg.meeting==='crosswalk'||s.cfg.meeting==='priority'){
     for(const u of users)if(u.type==='ped'&&!u.bypass)placeCrosswalk(life,u,clearShoulder,s.cfg.meeting==='priority');
   }
   if(s.cfg.meeting==='junction'||s.cfg.meeting==='crosswalk'||s.cfg.meeting==='priority')life.crossings=junctions(s.cfg.meeting==='priority').plans.map(p=>{
     // Keep the parked body clear of the whole local loop, even when a
     // rider is far away at the moment this approach first becomes visible.
     const samples=[];
     for(const u of users)if(['ebike','ped','dog'].includes(u.type)&&Math.abs(u.d-p.station)<60){
       const clearance=2.45+Math.hypot(...DriveChecks.sizes[u.type])/2+.35;
       const lap=u.bypass?.length??(u.type==='ebike'?48+2*Math.PI*1.15:
         u.type==='dog'?12+2*Math.PI*.55:4*(u.roadside+.25)+2*Math.PI*.65);
       for(let d=0;d<lap;d+=.1){
         const q=loopPoint(life,u,d/u.v);
         samples.push({...point(q.d,q.z),clearance});
       }
     }
     const free=p.slots.findIndex(([x,z])=>samples.every(q=>Math.hypot(q.x-x,q.z-z)>q.clearance));
     const slot=Math.max(0,free),start=p.start-slot/2;
     return {node:p.node,d:start,start,slot,noSpace:free<0,v:0,blocked:0,deferred:0};
   });
   if(s.cfg.meeting==='priority'){
     const model=junctions(true);
     if(model.issues.length)throw Error('路线包含禁转、逆行或车道断链');
     life.requests=model.narrow.map(p=>({node:p.node,d:p.start,v:0}));
   }
   return life;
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
   const range=(s.cfg.meeting==='smooth'||independent(s))?5*(10+approach):Math.min(5*(10+approach),s.viewRange);
   if(u.wait){
     if(along<u.wait.clear)return d<=u.wait.line;
     delete u.wait;
   }
   if(!u.oncoming||gap<0||gap>range)return false;
   const coordinated=independent(s);
   const sweep=[];
   for(let at=d;at>=Math.max(u.oncoming.from,along-5);at-=.5){
     const edge=edgeAt(at),p=N.drivingPoint(edge,at-ends[edge.index]+edge.len,true);
     sweep.push({at,x:p.x,pz:p.z,y:p.h,ang:p.ang+Math.PI,type:u.type});
   }
   let first=Infinity,last=0,near=-Infinity;
   for(let step=0;step<=Math.min(coordinated?40:23,gap+5);step+=.5){
     const p=point(along+step);
     const hit=sweep.find(a=>DriveChecks.contact(p,a,s.cfg.body==='suv'?2.35:2.22));
     if(!hit)continue;
     first=Math.min(first,step);last=step;near=Math.max(near,hit.at);
   }
   if(!Number.isFinite(first))return false;
   // Give ego priority only with a 3 m lead. Hold the opposing vehicle
   // until ego clears the last overlap, even on a change of speed.
   const buffer=coordinated?DriveChecks.sizes[u.type][0]/2+(s.motion?10:1):2.25;
   if(d-near>first+3&&d-near-buffer>=stopping){
     u.wait={line:near+buffer,clear:along+last+(s.motion?9:1)};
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
 // Independent longitudinal decisions read only the previous tick. Station
 // increases along the itinerary, including across a change of road name.
 function driverPlan(car,others,ego,t,grip,range,world=false,active=[],priority=false){
   const dir=car.direction,at=car.origin+car.d,v=Math.abs(car.speed);
   const half=DriveChecks.sizes[car.type][0]/2,b=4*grip;
   let room=Infinity,action='巡航',target='';
   function constrain(distance,reason,id){
     const bounded=Math.max(0,distance);
     if(bounded<room||bounded===room&&id<target){
       room=bounded;action=reason;target=id;
     }
   }
   for(const q of signals){
     const line=ends[q.edge.index]-q.edge.len+(dir>0?q.d:q.reverse);
     const gap=dir*(line-at)-half;
     if(gap<0||gap>range)continue;
     if(phase(t,q.offset).color!=='绿')constrain(gap-.65,'等灯',q.edge.name);
   }
   for(const plan of active){
     const gap=dir*((dir>0?plan.forward:plan.reverse)-at)-half;
     if(gap>=0&&gap<=range)constrain(gap-.65,'路口预约让行',plan.node);
   }
   if(car.approach!==undefined&&at-car.approach>9){
     const join=car.approach;
     if(priority)for(const a of others){
       if(a.cross===undefined)continue;
       const p=junctions(true).plans[a.cross];
       if(Math.abs(p.station-join)<.01&&junctions(true).entries.some(e=>
           e.station===p.station&&p.side.startsWith(e.path.from+'>')))
         constrain(at-join-18,'进口排队',a.id);
     }
     const yieldAtEntry=(station,id)=>{
       if(station>=join-32&&station<=join+8)constrain(at-join-10,'入口让行',id);
     };
     if(!ego.parkedClear)yieldAtEntry(ego.at,'自车');
     for(const a of others)if(a.direction===1)yieldAtEntry(a.origin+a.d,a.id);
   }
   function follow(ahead,speed,front,id){
     const gap=dir*(ahead-at);
     if(gap<=0||gap>range)return;
     // Retain space for geometry at curved joins. Assume the leader can
     // brake harder than the follower and reserve 1.1 s of headway.
     constrain(gap-half-front-3.5-v*1.1+speed*speed/(2*5),'跟驰',id);
   }
   if(dir>0)follow(ego.at,ego.v,2.25,'自车');
   for(const a of others){
     if(a.id===car.id)continue;
     const station=a.d+a.origin,gap=dir*(station-at);
     if(!Number.isFinite(gap)||gap<0||gap>range)continue;
     if(a.direction===dir){
       follow(station,a.speed,DriveChecks.sizes[a.type][0]/2,a.id);
     }else if(a.type==='ped'){
       const edge=edgeAt(station),local=station-ends[edge.index]+edge.len;
       const lateral=a.z-dir*N.section(edge,local).center;
       if(a.crossWait&&Math.abs(lateral)>=1.8&&!(world&&car.target===a.id&&v>0))continue;
       const cross=a.speed*Math.sin(a.ang-N.sample(edge,local).ang);
       // Predict lateral occupation from nose arrival through rear clearance.
       // Use a low speed floor while waiting to avoid an infinite prediction.
       // With a long vehicle include a possible restart from the curb.
       if(world&&gap<half+3+v*dt+v*v/(2*b)&&Math.abs(lateral)<1.8+Math.max(1.4,Math.abs(cross))*(dt+v/b))
         constrain(gap-half-2,'让行人',a.id);
       const enter=Math.max(0,(gap-half-1)/Math.max(v,2)-.5);
       const leave=Math.min(5,(gap+half+1)/Math.max(v,2)+.5);
       if(enter>leave)continue;
       const y=lateral+cross*enter,z=lateral+cross*leave;
       if(Math.min(y,z)<1.8&&Math.max(y,z)>-1.8)
         constrain(gap-half-2,'让行人',a.id);
     }
   }
   const next=approachSpeed(v,car.cruise,b,room);
   const limited=next<Math.min(car.cruise,v+2*dt)-1e-6;
   return {next,room,action:limited?action:next<car.cruise?'起步':'巡航',target:limited?target:''};
 }
 // Reserve a bend between two non-ego drivers. Sample each lane separately
 // and give the driver with more braking space the duty to yield.
 function reserveBends(actors,plans,grip,priority){
   const motors=actors.filter(a=>a.direction).sort((a,b)=>a.id<b.id?-1:1);
   for(const f of motors)for(const r of motors){
     if(f.direction!==1||r.direction!==-1)continue;
     const start=f.origin+f.d,end=r.origin+r.d;
     if(r.approach!==undefined||end-start>35||end-start<0)continue;
     const backwards=[];
     for(let d=end;d>=start-5;d-=.5){
       const e=edgeAt(d),p=priority?motorPoint(d,true,undefined,true):N.drivingPoint(e,d-ends[e.index]+e.len,true);
       backwards.push({d,type:r.type,x:p.x,pz:p.z,y:p.h,ang:p.ang+Math.PI});
     }
     let front=Infinity,rear=Infinity;
     for(let d=start;d<=end+5;d+=.5){
       const p=priority?motorPoint(d,false,undefined,true):point(d);
       const hit=backwards.find(q=>Math.abs(q.d-d)<10&&DriveChecks.contact(p,q,DriveChecks.sizes[f.type][1]+.25));
       if(hit){
         front=Math.min(front,d-start);
         rear=Math.min(rear,end-hit.d);
       }
     }
     if(front===Infinity)continue;
     const margin=(car,d)=>d-DriveChecks.sizes[car.type][0]/2-car.speed**2/(8*grip);
     const yieldForward=f.yieldTo===r.id||r.yieldTo!==f.id&&margin(f,front)>margin(r,rear);
     const car=yieldForward?f:r,plan=plans.get(car.id);
     const room=Math.max(0,(yieldForward?front:rear)-DriveChecks.sizes[car.type][0]/2);
     if(room>=plan.room)continue;
     const v=approachSpeed(Math.abs(car.speed),car.cruise,4*grip,room);
     plan.room=room;
     plan.yieldTo=yieldForward?r.id:f.id;
     if(v<plan.next){plan.next=v;plan.action='弯道避让';plan.target=plan.yieldTo}
   }
 }
 // Do not enter the next occupied lane. A crossing in progress has
 // priority. Wait outside the vehicle body, then resume the same oval.
 function crossingBlocked(ped,nextZ,others,ego,grip){
   const station=ped.origin+ped.d;
   function committed(at,z,v,half,dir){
     const gap=(station-at)*dir,side=Math.abs(z-ped.z);
     if(side<1.8||side>2.5||Math.abs(z-nextZ)>=side)return false;
     return gap>=-half-.8&&gap<=half+.8+v*dt+v*v/(8*grip);
   }
   if(!ego.held&&committed(ego.at,ego.z,ego.v,2.25,1))return '自车';
   let blocker;
   for(const a of others)if(a.direction&&(!blocker||a.id<blocker)&&
     committed(a.origin+a.d,a.z,Math.abs(a.speed),DriveChecks.sizes[a.type][0]/2,a.direction))blocker=a.id;
   return blocker;
 }
 // Use the last 30 m of the original off-route loop as a tangent
 // approach to the reverse lane. Its station counts down to the join.
 function motorPoint(d,reverse,join,priority){
   // A real incoming arm may share the crossing car's waiting lane.
   // Build in increasing station order, opposite the car's direction.
   if(priority&&reverse&&d>join-8){
     const entry=junctions(true).entries.find(q=>Math.abs(q.station-join)<.01&&junctions(true).plans.some(p=>p.station===q.station));
     if(entry){
       const p=entry.path,delta=d-join,a=p.inAngle,b=p.outAngle;
       const e=edgeAt(join-.01),center=N.sample(e,join-ends[e.index]+e.len);
       const x=center.x,z=center.z;
       const slice={index:0,len:48,marks:[0,16,48],
         pts:[[x+16*Math.cos(b),z+16*Math.sin(b)],[x,z],[x-32*Math.cos(a),z-32*Math.sin(a)]],
         sections:[{width:2*p.exitWidth,center:p.exitWidth/2},{width:2*p.entryWidth,center:p.entryWidth/2}]};
       return N.laneSample(slice,16+delta,r=>-r.center,true);
     }
   }
   const station=join!==undefined?Math.min(join,d):d;
   const edge=edgeAt(station),local=station-ends[edge.index]+edge.len;
   const q=priority?N.laneSample(edge,local,r=>reverse?-r.center:r.center,true):N.drivingPoint(edge,local,reverse);
   if(d>station){
     q.x+=(d-station)*Math.cos(q.ang);
     q.z+=(d-station)*Math.sin(q.ang);
   }
   return q;
 }
 // Only the stationary turn experiment can opt in. Sample the full oncoming
 // lane including the entrance. Other traffic, signals and contact checks stay active.
 function parkedClear(s,car,ego){
   if(!s.life.parkedTurn||s.v!==0||car.id!==s.life.parkedTurn.id||
      car.approach!==s.life.parkedTurn.to||car.direction!==-1)return false;
   const {from,to}=s.life.parkedTurn;
   const at=car.origin+car.d;
   if(!(at>to&&to>from))return false;
   const n=Math.ceil((at-from)*10);
   for(let i=0;i<=n;i++){
     const q=motorPoint(at-(at-from)*i/n,true,to,s.life.requests);
     const other={type:car.type,x:q.x,pz:q.z,y:q.h,ang:q.ang+Math.PI};
     if(DriveChecks.contact(ego,other,(s.cfg.body==='suv'?2.05:1.92)+.4))return false;
   }
   return true;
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
   const world=full(s);
   if(world){
     previousActors=previousActors.concat(s.life.outside);
     s.life.outside=[];
   }
   const active=s.life.crossings?crossTraffic(s,along,origin,ego,previousActors,stop):[];
   if(s.life.requests)narrowTraffic(s,along,origin,previousActors,active);
   const traffic=independent(s),plans=new Map(),prior=new Map();
   if(traffic)for(const a of previousActors){
     prior.set(a.id,a);
     if(a.direction)plans.set(a.id,driverPlan(a,previousActors,{at:along,v:s.v,parkedClear:parkedClear(s,a,ego)},s.t,grip,s.viewRange,world,active,s.life.requests));
   }
   if(traffic&&s.cfg.link!=='loss')reserveBends(previousActors,plans,grip,s.life.requests);
   for(const [i,u] of s.life.users.entries()){
     let clock=(u.clock||0)+dt;
     // The independent turn replay can backtrack on the same pedestrian oval.
     // Only commit a clock step when the corresponding point is accepted.
     const walking=s.life.turnYield&&u.type==='ped';
     const priorClock=u.clock||0;
     if(walking&&u.backSteps>0){
       clock=priorClock-dt;
       if(clock*u.v+u.phase<0)clock+=(4*(u.roadside+.25)+2*Math.PI*.65)/u.v;
     }
     u.clock=clock;
     if(u.type==='works'){
       const distant=Math.abs(u.d-along)>150;
       if(distant&&!world)continue;
       for(let j=0;j<4;j++){
         const q=point(u.d+j*2.8,3.95);
         (distant?s.life.outside:s.actors).push({id:'施工锥桶'+j,type:'cone',x:q.x,pz:q.z,y:q.h,ang:q.ang,d:u.d+j*2.8-origin,z:3.95,speed:0});
       }
       if(along>u.d-30&&along<u.d+13)limit(3.8,'施工区控速','锥桶占用路缘，保持车道中心低速通过');
       continue;
     }
     let d=u.d,z,angle=0,speed=0,join;
     if(u.type==='ped'||u.type==='ebike'||u.type==='dog'){
       ({d,z,angle}=loopPoint(s.life,u,clock));
       speed=u.v;
     }
     else if(u.type==='lead'||!u.oncoming){
       speed=u.type==='ambulance'?7:u.type==='lead'?u.v:4;d+=clock*speed;if(d>=length)continue;
       const edge=edgeAt(d);z=N.section(edge,d-ends[edge.index]+edge.len).center;
     }
     else {
       const {from,to}=u.oncoming;speed=u.type==='ambulance'?-7:-4;
       d=to-((to-u.d-clock*speed)%(to-from+160));if(world){
         join=to;
         if(d<from)d+=to-from+160;
         if(d>to+30){
           if(s.life.requests&&!u.vacant){
             u.vacant=true;u.arrivals=(u.arrivals||0)+1;
             s.life.positions.delete(i);
           }
           continue;
         }
         if(s.life.requests)u.vacant=false;
       }else if(d<from)continue;
       const edge=edgeAt(d);z=-N.section(edge,d-ends[edge.index]+edge.len).center;angle=Math.PI;
     }
     if(u.retreat){
       const half=u.roadside+.25,gap=u.retreat.side*(half+.65)-u.retreat.z;
       d=u.d;
       u.retreat.z+=Math.sign(gap)*Math.min(Math.abs(gap),u.v*dt);
       z=u.retreat.z;angle=u.retreat.side*Math.PI/2;
       if(along>d+8&&Math.abs(gap)<.05){u.clock=0;u.phase=u.retreat.side>0?2*half+Math.PI*.65/2:4*half+1.5*Math.PI*.65;u.retreat=null}
     }
     if(!world&&Math.abs(d-along)>160)continue;
     const motor=['car','lead','ambulance'].includes(u.type),edge=edgeAt(d);
     const p=motor?motorPoint(d,speed<0,join,s.life.requests):point(d,z),id=({lead:'同向轿车',dog:'路旁小犬',ped:'过街行人',ebike:'路缘骑手',car:'对向车',ambulance:'救护车'})[u.type]+(i+1)+(u.arrivals?'·'+u.arrivals:'');
     let a={id,type:u.type==='lead'?'car':u.type,x:p.x,y:p.h,pz:p.z,ang:p.ang+angle,d:d-origin,z,speed};
     const previous=s.life.positions.get(i);
     if(u.placement){
       a.shift=u.placement.shift;
       a.action=a.shift?'调整过街位置':'原位过街';
     }
     if(u.bypass){a.action='施工绕行';a.extra=u.bypass.length-u.bypass.original}
     if(traffic&&u.type==='ped'&&prior.has(id)&&!u.retreat&&!u.backSteps){
       const old=prior.get(id),blocked=crossingBlocked(old,z,previousActors,{at:along,z:lane,v:s.v,held:s.life.heldForPed},grip);
       if(blocked){
         u.clock-=dt;
         a={...old,d:old.d+old.origin-origin,speed:0,crossWait:blocked};
       }
     }
     const smooth=s.cfg.meeting==='smooth'||traffic;
     const meeting=motor&&(traffic||(smooth||s.cfg.meeting==='yield')&&speed<0);
     if(traffic&&motor)Object.assign(a,{direction:Math.sign(speed),cruise:Math.abs(speed),action:'进入'});
     if(meeting){
       const adjacent=previous&&Math.abs(previous.at+dt-s.t)<1e-6&&
          Math.abs(d-(previous.d+previous.origin)-speed*dt)<1e-5;
       let wait=false;
       if(smooth&&adjacent){
         const at=previous.d+previous.origin,v=Math.abs(previous.speed),b=4*grip;
         const plan=plans.get(id);
         let next=plan?.next??approachSpeed(v,Math.abs(speed),b,Infinity);
         if(speed<0){
           const view=mutualView(ego,previous,previousActors,s.viewRange);
           a.view=view;
           if(view==='互见'||traffic&&s.cfg.link!=='loss'&&at>=along&&at-along<=40)
             u.seen={at,v,t:s.t};
           // Bridge a brief loss with a constant-speed estimate. Existing
           // reservations are released by ego distance even after sight is lost.
           if(previous.approach===undefined&&(u.wait||u.seen&&s.t-u.seen.t<=2)){
             const estimate=u.wait?at:u.seen.at-u.seen.v*(s.t-u.seen.t);
             meetingLimit(s,along,estimate,u,id,stop,v*v/(2*b));
           }
           if(u.wait){
             const cap=approachSpeed(v,-speed,b,Math.max(0,at-u.wait.line));
             if(cap<next){next=cap;if(traffic){a.action='会车';a.target='自车'}}
           }
         }
         if(plan?.yieldTo)a.yieldTo=plan.yieldTo;
         if(plan&&a.action!=='会车'){a.action=plan.action;a.target=plan.target}
         const travel=(v+next)*dt/2;
         u.clock-=dt-travel/Math.abs(speed);
         d=at+Math.sign(speed)*travel;
         const road=edgeAt(d),local=d-ends[road.index]+road.len,q=motorPoint(d,speed<0,join,s.life.requests);
         a={...a,d:d-origin,x:q.x,pz:q.z,y:q.h,ang:q.ang+angle,speed:Math.sign(speed)*next};
         if(traffic)a.z=Math.sign(speed)*N.section(road,local).center;
         if(u.wait&&next<1e-6)a.waiting='预约让行';
       }else if(!smooth)wait=meetingLimit(s,along,d,u,id,stop);
       else{
         delete u.seen;delete u.wait;
         if(traffic){
           const first=driverPlan({...a,origin},previousActors,{at:along,v:s.v},s.t,grip,s.viewRange,world,active,s.life.requests);
           const entrySpeed=Math.sqrt(8*grip*Math.max(0,first.room-.1));
           a.speed=a.direction*Math.min(a.cruise,entrySpeed);
           if(entrySpeed<a.cruise)a.action='入场限速';
         }
         // Reappearance within a vehicle length has no previous sensor
         // sample. Retain a separate, explicit simulation protection event.
         if(Math.hypot(a.x-ego.x,a.pz-ego.z)<DriveChecks.sizes[a.type][0]){
           limit(0,'近距出现保护',id+'首次出现时已在一车长内');
         }
       }
       // A wrapped itinerary or re-entry after culling has no adjacent pose.
       if(adjacent){
         if(!s.life.requests)updateHeading(a,previous);
         if(wait||DriveChecks.contact(ego,a,2.18)){
           u.clock=clock-dt;
           a={...previous,d:previous.d+previous.origin-origin,speed:0,waiting:wait?'预约让行':'近场占用'};
           if(traffic){a.action='近场占用';a.target='自车'}
         }
         if(a.waiting&&previous.waiting!==a.waiting)s.events.push({t:s.t,road:s.id,who:'弯道会车',msg:id+' · '+a.waiting});
       }else if(DriveChecks.contact(ego,a,2.25)){
         if(smooth)s.life.rejected++;
         continue;
       }
       a.at=s.t;
     }else{
       if(!previous&&DriveChecks.contact(ego,a,2.25)){
         if(smooth&&motor)s.life.rejected++;
         continue;
       }
       if(walking&&previous){
         const c=Math.cos(ego.ang),sn=Math.sin(ego.ang),x=a.x-ego.x,z=a.pz-ego.z;
         const side=Math.abs(z*c-x*sn),alongBody=Math.abs(x*c+z*sn);
         if(alongBody<2.25+.6&&side<(s.cfg.body==='suv'?1.025:.96)+.6){
           u.clock=priorClock;
           u.backSteps??=Math.ceil(3/(u.v*dt));
           a={...previous,d:previous.d+previous.origin-origin,speed:0,crossWait:'自车'};
         }else if(u.backSteps){
           u.backSteps--;
           if(!u.backSteps)delete u.backSteps;
         }
       }else if(previous&&DriveChecks.contact(ego,a,2.18)){
         a={...previous,d:previous.d+(previous.origin??origin)-origin};if(u.type==='ped')u.clock-=dt;
         if(u.type==='ped'&&!u.retreat)u.retreat={z:previous.z,side:previous.z>lane?1:-1};
       }
       if(previous)updateHeading(a,previous);
     }
     a.origin=origin;
     if(meeting)d=a.d+origin;
     if(join!==undefined&&d>join)a.approach=join;
     a.opacity=Math.min(1,u.type==='lead'?(length-d)/8:1,(160-Math.abs(d-along))/22);
     if(['car','ambulance'].includes(u.type)){
       const from=u.oncoming?.from||0,to=u.oncoming?.to||length;
       a.opacity*=Math.min(1,(d-from)/8,((world&&u.oncoming?to+30:to)-d)/8);
     }
     s.life.positions.set(i,a);
     if(world&&Math.abs(d-along)>160){a.opacity=0;s.life.outside.push(a)}
     else s.actors.push(a);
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
 return {create,apply,junctions,phase,signals,listen,reset,mutualView,approachSpeed,driverPlan,motorPoint};
}
