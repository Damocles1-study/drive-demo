// Road users keep their own routes and clocks across ego route transitions.
const StreetLife=(()=>{
 const N=Network, graph=new Map(),walk=[],signals=[];
 const isFoot=new Set(['footway','pedestrian','path','cycleway']);
 const key=p=>p.join(',');
 const flows=[];
 function link(kind,pts,width,oneWay,type){
   let length=0;const marks=[0];
   for(let i=1;i<pts.length;i++){length+=Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]);marks.push(length)}
   if(length<.5)return;
   const edge={pts,marks,len:length,kind,width,oneWay,type};kind.push(edge);
   if(kind===flows)return;
   const id=key(pts[0]);if(!graph.has(id))graph.set(id,[]);graph.get(id).push(edge);
 }
 const shared=new Map();
 for(const [type,,,,pts] of MitteData.roads)if(isFoot.has(type))for(const pt of pts)shared.set(key(pt),(shared.get(key(pt))||0)+1);
 for(const [type,,width,one,pts] of MitteData.roads){
   if(!isFoot.has(type))continue;let from=0;
   for(let i=1;i<pts.length;i++){
    if(i<pts.length-1&&shared.get(key(pts[i]))<2)continue;
    const segment=pts.slice(from,i+1);link(walk,segment,width,one,type);if(!one)link(walk,[...segment].reverse(),width,one,type);
    from=i;
   }
 }
 for(const pts of MitteData.flows)link(flows,pts,3.5,true);
 function phase(t,offset){const u=((t+offset)%38+38)%38;return {color:u<16?'绿':u<19?'黄':'红',left:Math.ceil((u<16?16:u<19?19:38)-u)}}
 function project(edge,x,z){
   let best={distance:Infinity};for(let i=1;i<edge.pts.length;i++){
     const a=edge.pts[i-1],b=edge.pts[i],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
     if(!len)continue;const f=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(len*len)));
     const distance=Math.hypot(x-a[0]-dx*f,z-a[1]-dz*f);
     if(distance<best.distance)best={distance,d:edge.marks[i-1]+len*f,ang:Math.atan2(dz,dx)};
   }return best;
 }
 for(const e of N.roads.filter(e=>e.type==='network')){
   const candidates=MitteData.signals.map(([x,z])=>project(e,x,z)).filter(p=>p.distance<6.5).sort((a,b)=>a.d-b.d);
   for(const q of candidates){if(q.d<4||signals.some(v=>v.edge===e&&Math.abs(v.d-q.d)<18))continue;
     const p=N.sample(e,q.d,4.9);signals.push({edge:e,d:q.d,p,offset:Math.round(p.x/95)*3+(Math.abs(Math.cos(q.ang))>.7?0:19)});
   }
 }
 for(const id of ['cross','campusSt','direct','clinicSt']){
   const edge=N.byId[id],d=edge.len-6,p=N.sample(edge,d,4.6);
   signals.push({edge,d,p,offset:id==='campusSt'?19:0});
 }
 // Coordinate cross-street traffic with the ego carriageway at the same signal group.
 for(const edge of flows){
   edge.stops=[];
   for(const q of signals){
     const at=project(edge,q.p.x,q.p.z);
     if(at.distance<20)edge.stops.push({d:at.d,offset:q.offset+(Math.abs(Math.cos(at.ang-q.p.ang))<.65?19:0)});
   }
 }
 function generator(seed){let state=seed>>>0;return ()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296)}
 function create(s){
   const rand=generator(s.cfg.seed^0xa6e2b1),agents=[];
   if(s.cfg.start==='osm0'){
    const count=s.cfg.period==='rush'?142:s.cfg.period==='late'?43:89;
    const placed=[];for(let i=0;i<count;i++){
     const person=i%3!==0,list=person?walk:flows;
     // Weight the initial distribution by street length, avoiding piles on tiny segments.
     let edge;for(let n=0;n<32;n++){edge=list[Math.floor(rand()*list.length)];if(edge.len>15+rand()*50)break}
     const d=rand()*edge.len,bike=person&&edge.type==='cycleway',v=bike?3.4:person?.85+rand()*.8:4.3+rand()*3.6;
     const at=N.sample(edge,d,person?.35:oneSide(edge));if(Math.hypot(at.x-1450,at.z-500)<14||placed.some(q=>Math.hypot(at.x-q.x,at.z-q.z)<(person?1.1:9)))continue;placed.push(at);
     agents.push({id:(bike?'骑手 ':person?'步行者 ':'街区车辆 ')+i,type:bike?'bike':person?'ped':'car',edge,d,v,cruise:v,rand:generator(Math.floor(rand()*2**32))});
    }
   }
   return {agents,history:[],rescueSeed:rand(),delay:6+rand()*4};
 }
 function oneSide(edge){return edge.kind===walk?.35:0}
 function sample(a){
   const e=a.edge,p=N.sample(e,a.d,e.kind===walk?.35:e.oneWay?0:Math.min(e.width*.24,1.65));
   if(a.blend){const f=Math.max(0,1-a.d/4);p.x+=a.blend.dx*f;p.z+=a.blend.dz*f;p.ang+=Math.atan2(Math.sin(a.blend.ang-p.ang),Math.cos(a.blend.ang-p.ang))*f}
   return {id:a.id,type:a.type,x:p.x,y:0,pz:p.z,ang:p.ang,speed:a.v,background:true};
 }
 function advance(a,dt){
   a.d+=a.v*dt;
   if(a.edge.kind===flows){if(a.d>=a.edge.len){a.edge=flows[Math.floor(a.rand()*flows.length)];a.d=0}return}
   if(a.d< a.edge.len)return;
   const e=a.edge,ends=e.pts,options=graph.get(key(ends.at(-1)))||[];
   const allowed=options.filter(n=>a.type==='bike'?n.type==='cycleway'||n.type==='path':n.type!=='cycleway');
   const other=allowed.filter(n=>key(n.pts[1])!==key(ends.at(-2)));
   const possible=other.length?other:allowed;
   if(!possible.length){a.d=e.len;a.v=0;return}
   const old=sample(a);a.blend=null;const next=possible[Math.floor(a.rand()*possible.length)];a.d=Math.min(a.d-e.len,next.len*.5);a.edge=next;const now=sample(a);a.blend={dx:old.x-now.x,dz:old.pz-now.pz,ang:old.ang};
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
 function apply(s,e,{obj,limit,stop},lane){
   const life=s.life,p=Trip.pose(s),dt=Trip.dt;s.siren=null;
   const signal=signals.find(q=>q.edge===e&&q.d>=s.d-2);
   if(signal){
     const f=phase(s.t,signal.offset);s.actual=f.color+' '+f.left+'s';
     if(f.color!=='绿'&&s.d<signal.d-3)stop(signal.d-3,'信号控制','按路侧信号在停止线前等待');
   }
   const rescue=(s.cfg.trip==='rescue'||life.rescueSeed>.48)&&(e.id==='fast'||e.type==='network'&&e.len>240&&e.name==='Unter den Linden');
   if(rescue){
     const t=s.t-s.startTime-life.delay,d=t*11.5,lat=e.type==='network'?-1.8:1.5;
     if(d>=0&&d<e.len-3){
       const fire=s.cfg.seed%2?'消防车':'救护车';obj(fire,s.cfg.seed%2?'fire':'ambulance',d,lat,11.5);
       const gap=d-s.d,range=Math.hypot(gap,lat-s.lat),heard=listen(s.t,range,s.cfg.seed%17);
       life.history.push(heard.confidence>.68?heard.hz:0);if(life.history.length>8)life.history.shift();
       const identified=life.history.includes(500)&&life.history.includes(750)&&heard.confidence>.6;
       s.siren={...heard,identified,range,gap,vehicle:fire};
       if(identified&&gap<10&&gap> -85){
         lane=e.type==='network'?1.8:4.9;limit(2.5,'警笛让行','双音交替且声源接近，保持右侧车道减速，留出左侧通道');s.lamp='右转向灯';
       }
     }else life.history.length=0;
   }
   if(e.type!=='network'){
     // Pedestrians walk back and forth along sidewalks even when ego is waiting at a light.
     for(const id of ['school','cross','campusSt','farm']){
       const street=N.byId[id];if(Math.hypot(street.pts[0][0]-p.x,street.pts[0][1]-p.z)>200)continue;
       const count=s.cfg.period==='rush'?6:3,span=street.len-24;
       for(let i=0;i<count;i++){
         const u=(s.t*(.9+(i%3)*.13)+s.cfg.seed%31+i*29)%(2*span),v=u<=span?u:2*span-u;
         const at=N.sample(street,12+v,(i%2?1:-1)*(id==='cross'&&i%2?6.35:5.05));
         if(Math.hypot(at.x-p.x,at.z-p.z)<95)s.actors.push({id:street.name+'行人'+i,type:'ped',x:at.x,y:at.h,pz:at.z,ang:at.ang+(u>span?Math.PI:0),speed:1,background:true});
       }
     }return lane;
   }
   const loc=life.agents.map(sample);
   for(let i=0;i<life.agents.length;i++){
     const a=life.agents[i],here=loc[i],dist=Math.hypot(here.x-p.x,here.pz-p.z);
     let v=a.cruise;
     if(a.type==='car'){
       const dx=Math.cos(here.ang),dz=Math.sin(here.ang);
       function follow(x,z,speed){
         const u=x-here.x,w=z-here.pz,along=u*dx+w*dz,side=Math.abs(w*dx-u*dz);
         if(along>0&&along<24&&side<2.15)v=Math.min(v,Math.max(0,(along-6)*.55+speed*.5));
       }
       follow(p.x,p.z,s.v);
       for(const signal of a.edge.stops){
        const distance=signal.d-a.d;
        if(distance>4&&distance<35&&phase(s.t,signal.offset).color!=='绿')v=Math.min(v,Math.max(0,(distance-5)*.7));
       }
       for(let k=0;k<loc.length;k++){const b=loc[k];if(k===i||b.type!=='car')continue;
         const parallel=Math.cos(b.ang-here.ang)>.65;
         if(parallel||k<i)follow(b.x,b.pz,parallel?b.speed:0);
       }
     }
     // A crossing road user also checks the occupied space of the approaching car.
     const ux=Math.cos(here.ang),uz=Math.sin(here.ang),ex=p.x-here.x,ez=p.z-here.pz;
     const ahead=ex*ux+ez*uz,across=Math.abs(-ex*uz+ez*ux),rot=here.ang-p.ang;
     const egoLength=Math.abs(Math.cos(rot))*2.3+Math.abs(Math.sin(rot))*1.05;
     const egoWidth=Math.abs(Math.sin(rot))*2.3+Math.abs(Math.cos(rot))*1.05;
     if(ahead>0&&ahead<12&&across<egoWidth+(a.type==='car'?1:.35))
       v=Math.min(v,Math.max(0,(ahead-egoLength-(a.type==='car'?2.6:.65))*1.1));
     a.v+=Math.max(-3.8*dt,Math.min(1.4*dt,v-a.v));
     const before=a.d,oldEdge=a.edge,blend=a.blend;advance(a,dt);
     // A near-field occupancy check reserves the footprint of a car already in the junction.
     if(dist<10&&DriveChecks.contact(p,sample(a),2.24)&&!DriveChecks.contact(p,here,2.24)){
       a.edge=oldEdge;a.d=before;a.blend=blend;a.v=0;
     }
     if(dist>110)continue;
     const actor=sample(a);s.actors.push(actor);
     const dx=actor.x-p.x,dz=actor.pz-p.z,forward=dx*Math.cos(p.ang)+dz*Math.sin(p.ang),side=dz*Math.cos(p.ang)-dx*Math.sin(p.ang);
     const direction=actor.ang-p.ang,motor=a.type==='car',length=motor?2.25:.34,width=motor?1:.32;
     const reach=Math.abs(Math.cos(direction))*length+Math.abs(Math.sin(direction))*width;
     const halfWidth=Math.abs(Math.sin(direction))*length+Math.abs(Math.cos(direction))*width;
     if(forward>0&&forward<Math.min(38,s.viewRange)){
       const longitudinal=a.v*Math.cos(direction),lateral=a.v*Math.sin(direction);
       for(const horizon of [0,.6,1.2,1.8,2.4,3]){
         const gap=forward+longitudinal*horizon-reach-2.35;
         if(gap< -2||Math.abs(side+lateral*horizon)>halfWidth+1.2)continue;
         const sameLane=Math.abs(direction)<.45||Math.cos(direction)>.9;
         if(sameLane)limit(Math.max(0,longitudinal+(forward-reach-4.4-s.v*.95)*.62),'动态目标让行','跟踪'+a.id+'的相对距离与速度');
         else if(horizon===0||gap<s.v*(horizon+1.5)+4)stop(s.d+Math.max(0,gap)-1,'交叉轨迹让行','预测'+a.id+'进入车辆通行空间');
         break;
       }
     }
   }
   return lane;
 }
 return {create,apply,phase,signals,listen};
})();
