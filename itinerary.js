function createSimulation(route, stage=0, sector) {
 const N=createNetwork(route,stage,sector),dt=.2;
 const DriveChecks=createDriveChecks(N),Roadside=createRoadside(N);
 const SceneSensing=createSceneSensing(N),MotorTracking=createMotorTracking(SceneSensing,dt);
 const StreetLife=createStreetLife(N,Roadside,DriveChecks,pose,dt,SceneSensing),Encounters=createEncounters(N,dt);
 const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
 let follower,firstRoad;
 function controller(){
   if(firstRoad!==N.roads[0]){
     follower=DriveVehicle.laneFollower(N);firstRoad=N.roads[0];
     // Keep the original station projection if a stop bar lies on the final approach.
     if(follower.terminal&&StreetLife.signals.some(q=>
       follower.end-follower.at(follower.starts[q.edge.index]+q.d,'station').arc<=follower.terminal.approach+3))
       follower.terminal=undefined;
   }
   return follower;
 }
 const defaults={start:'osm0',dest:'lot',route:'fast',period:'rush',weather:'soft',body:'sedan',drive:'front',power:'ev',energy:'normal',sensor:'fusion',trip:'auto',seed:1,stop:'none',bay:'auto'};
 const climates={soft:['柔和日照',85,1,0],glare:['低角度强光',27,.97,0],drizzle:['小雨',62,.83,1],storm:['暴雨',24,.58,3],fog:['浓雾',17,.72,0],night:['夜间',32,.86,0]};
 const bays=[{id:'A',width:2.45,walk:8},{id:'B',width:2.95,walk:16},{id:'C',width:2.7,walk:11}];
 function record(s,who,msg){s.events.push({t:s.t,road:s.id,who,msg})}
 function once(s,key,who,msg){if(!s.flags[key]){s.flags[key]=true;record(s,who,msg)}}
 function create(input={},learn={}){
   const cfg={...defaults,...input},s={cfg,learn,autoDest:cfg.dest==='auto',t:0,id:null,d:0,lat:0,v:0,km:cfg.initialKm||0,energy:cfg.initialEnergy??(cfg.energy==='low'?8.2:74),flags:{},events:[],ban:[],history:[],waits:{},costs:{...learn},path:[],actors:[],tracks:[],rules:[],marks:[],violations:[],dock:null,done:false,dir:1,mode:'准备出发',lamp:'',gear:'D',eta:0};
   if(cfg.route==='rural'||cfg.trip==='closure'){s.costs.cross=(s.costs.cross||0)+110;s.costs.join=(s.costs.join||0)+95}
   s.encounters=Encounters.plan(cfg.seed);s.life=StreetLife.create(s);
   if(cfg.start==='osm0'){cfg.dest=N.roads.at(-1).b;s.autoDest=false}
   if(['rescue','right','jam','cutin','slope','crosswalk'].includes(cfg.trip)||cfg.trip==='auto'&&(cfg.seed%4!==0))s.costs.direct=500;
   next(s,cfg.start);
   if((cfg.motion==='integrated'||cfg.motion==='terminal')&&cfg.start==='osm0'&&!N.route.trackingLesson){
     s.motion={p:pose(s),arc:0,error:0};
   }
   return s;
 }
 function next(s,node){
   const c=s.cfg;
   if(s.autoDest){
     const candidates=['lot','market'].map(id=>({id,cost:N.plan(node,id,s.ban,s.costs).cost+(id==='market'?20:0)}));
     if(c.trip==='jam'&&node==='village')s.flags.lotFull=true;
     const best=candidates.filter(v=>!s.flags.lotFull||v.id!=='lot').sort((a,b)=>a.cost-b.cost)[0];
     if(c.dest!==best.id){c.dest=best.id;record(s,'目的地选择','按可用停车场、行车与步行时间选定'+N.nodes[c.dest][2])}
   }
   if(node==='service'&&s.flags.energy&&!s.flags.served){s.service='补能';s.until=s.t+12;s.energyStart=s.energy;record(s,'能源',c.power==='ev'?'进入充电位，开始压缩时间补电':'进入加油位，开始压缩时间加油')}
   if(node==='cafe'){s.service=c.stop==='meal'?'用餐停车':'临时靠边停车';s.until=s.t+9;record(s,'行程',s.service)}
   if(node===c.dest&&c.start==='osm0'){s.done=true;s.v=0;s.gear='P';s.mode='到达路线终点';s.reason='已抵达当前导航路段终点';
     if(s.motion){
       const edge=N.byId[s.id],goal=N.drivingPoint(edge,edge.len);
       const gap=Math.hypot(s.motion.p.x-goal.x,s.motion.p.z-goal.z);
       s.mode='本段驻车';s.reason='车身中心距本段终点 '+gap.toFixed(2)+' 米';
     }
     record(s,'到达',s.reason);return}
   if(node===c.dest){s.dock={since:s.t,chosen:null,dist:0};s.v=0;s.gear='P';record(s,'泊车','到达候选车位，等待选择 8 秒');return}
   if(c.trip==='tidal'&&node==='school'&&!s.ban.includes('tidal')){s.ban.push('tidal');record(s,'重规划','现场车道箭头反向，将南堤潮汐车道移出候选')}
   const reserve=s.energy-(c.body==='suv'?.55:.38);
   let via=null;
   if(reserve<8&&!s.flags.served&&N.plan(node,'service',s.ban,s.costs).route.length){via='service';once(s,'energy','能源','预计到达余量低于 8%，插入匹配动力类型的补能站')}
   else if(c.stop!=='none'&&!s.flags.rested&&N.plan(node,'cafe',s.ban,s.costs).route.length)via='cafe';
   if(c.stop!=='none'&&node==='service'&&!s.flags.rested){s.flags.rested=true;s.until+=9;record(s,'行程','利用补能停留完成休息')}
   const first=N.plan(node,via||c.dest,s.ban,s.costs),last=via?N.plan(via,c.dest,s.ban,s.costs):{route:[],cost:0};
   s.path=first.route.concat(last.route);s.eta=first.cost+last.cost;
   if(!s.path.length){s.done=true;s.mode='无可用路线，驻车';return}
   s.prevId=s.id;s.prevLat=s.lat;s.id=s.path[0];s.d=0;s.dir=1;s.startTime=s.t;s.local={};s.marking='中心实线';s.history.push(s.id);s.lat=s.id==='bay'?0:lane(N.byId[s.id]);
   record(s,'导航',N.byId[s.id].name+' · '+(via?'途经'+N.nodes[via][2]:'前往'+N.nodes[c.dest][2]));
 }
 function lane(e,d=0){if(e.sections)return N.section(e,d).center;return ['express','avenue','ramp'].includes(e.type)?4.9:e.type==='alley'?1.1:1.65}
 function offset(s,e){
   return s.lat*(e.type==='garage'?Math.min(1,s.d/7):e.type==='park'?Math.min(1,(e.len-s.d)/7):1);
 }
 function pose(s){
   if(s.motion)return {...s.motion.p};
   const e=N.byId[s.id],p=e.sections?N.drivingPoint(e,s.d):N.laneSample(e,s.d,offset(s,e));
   if(s.dir<0){p.ang+=Math.PI;p.z+=Math.cos(p.ang)*2.25;p.x-=Math.sin(p.ang)*2.25}
   if(s.uturn){const f=clamp((s.t-s.uturn)/4,0,1),r=1.125,a=p.ang;
     p.x+=r*(Math.sin(Math.PI*f)*Math.cos(a)+(1-Math.cos(Math.PI*f))*Math.sin(a));
     p.z+=r*(Math.sin(Math.PI*f)*Math.sin(a)-(1-Math.cos(Math.PI*f))*Math.cos(a));p.ang-=Math.PI*f}
   if(s.dock?.chosen){const b=parkingPose(s.dock.chosen,s.dock.dist),a=p.ang;
     p.x+=b.x*Math.cos(a)-b.z*Math.sin(a);p.z+=b.x*Math.sin(a)+b.z*Math.cos(a);p.ang-=b.turn}
   return p;
 }
 // Sample the same lane and rounded junctions used to move the rendered vehicle.
 function makeSpeedProfile(s){
   const samples=[];
   let distance=0;
   for(let i=0;i<s.path.length;i++){
     const id=s.path[i],edge=N.byId[id],prevId=i?s.path[i-1]:s.prevId;
     const cursor={id,path:s.path.slice(i),prevId,prevLat:prevId?lane(N.byId[prevId]):0,lat:lane(edge),dir:1};
     for(let d=0;d<edge.len;d+=2)samples.push({...pose({...cursor,d}),distance:distance+d});
     distance+=edge.len;
     if(i===s.path.length-1)samples.push({...pose({...cursor,d:edge.len}),distance});
   }
   const grip=climates[s.cfg.weather][2],lateral=(Number(s.cfg.comfort)||2)*grip;
   const braking=2.2*grip*(s.cfg.body==='suv'?.92:1);
   for(let i=samples.length-1;i>=0;i--){
     const q=samples[i],before=samples[Math.max(0,i-1)],after=samples[Math.min(samples.length-1,i+1)];
     const turn=after.ang-before.ang;
     q.curvature=Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))/Math.max(.1,after.distance-before.distance);
     q.bendSpeed=q.curvature>1e-5?Math.sqrt(lateral/q.curvature):Infinity;
     q.cap=q.bendSpeed;q.bend=i;
     if(i+1<samples.length){
       const approach=Math.sqrt(after.cap**2+2*braking*(after.distance-q.distance));
       if(approach<q.cap){q.cap=approach;q.bend=after.bend}
     }
   }
   return {samples,lateral,braking};
 }
 function curveLimit(s,limit){
   if(s.profilePath!==s.path){s.profilePath=s.path;s.profile=makeSpeedProfile(s)}
   const samples=s.profile.samples;
   const i=Math.min(samples.length-1,Math.floor(s.d/2)),q=samples[i],bend=samples[q.bend];
   const distance=Math.max(0,bend.distance-s.d);
   const cap=Math.sqrt(bend.bendSpeed**2+2*s.profile.braking*distance);
   s.preview={profile:s.profile,index:i,bend:q.bend,d:s.d,cap};
   if(cap<N.byId[s.id].speed)limit(cap,'弯道预减速','按前方曲率与剩余制动距离限制入弯速度');
 }
 function parkingPose(id,dist=Infinity){
   const lead=1+3.15*bays.findIndex(b=>b.id===id),radius=4.8,arc=radius*Math.PI/2,total=lead+arc+1.8;
   const d=Math.min(dist,total),turn=clamp((d-lead)/radius,0,Math.PI/2);
   return {x:-Math.min(lead,d)-radius*Math.sin(turn),z:radius*(1-Math.cos(turn))+Math.max(0,d-lead-arc),turn,total};
 }
 function step(s){
   if(s.done)return;const e=N.byId[s.id],c=s.cfg,cl=climates[c.weather],wet=cl[3],suv=c.body==='suv',traction={front:.93,rear:.86,all:1}[c.drive];
   const previousActors=s.actors;
   s.motorTracks=[];s.preview=null;s.siren=null;s.t=+(s.t+dt).toFixed(1);s.actors=[];s.tracks=[];s.rules=[];s.marks=[];
   const age=s.t-s.startTime,frac=s.d/e.len;
   const tunnel=e.type==='express'&&frac>.66&&frac<.93,garage=e.type==='garage'&&frac<.56;
   s.viewRange=cl[1]*(c.dirty?.37:1)*(c.period==='late'?.63:1)*(garage?.48:tunnel?.68:1);s.light=c.period==='late'||garage||tunnel||['night','fog','storm'].includes(c.weather);
   s.equip=[s.light?'近光灯':'日行灯',wet?wet===3?'高速雨刷':'间歇雨刷':'雨刷关闭',wet?'牵引力控制':'正常牵引'];
   s.lamp='';s.gear='D';s.cloud='—';s.actual='—';s.feedback='';s.surface='干燥铺装';s.gate=1;
   function at(key,position){if(s.local[key]===undefined&&s.d>=position)s.local[key]=s.t;return s.local[key]===undefined?-1:s.t-s.local[key]}
   function obj(id,type,d,z,speed=0,heading=0){
     const p=N.sample(e,clamp(d,0,e.len),z);if(d<0||d>e.len)return; s.actors.push({id,type,d,z,speed,heading,x:p.x,y:p.h,pz:p.z,ang:p.ang+heading});
   }
   function limit(v,action,cause){s.rules.push({v:Math.max(0,v),action,cause})}
   const decel=4.6*cl[2]*(suv?.92:1);
   function stop(line,action,cause){limit(Math.sqrt(2*decel*.58*Math.max(0,line-s.d-.7-s.v*.42)),action,cause)}
   function segment(name,a,b){if(s.d>=a&&s.d<=b)s.marks.push(name)}
   const laneGoal=lane(e,s.d);if(e.sections)s.lat=laneGoal;let targetLane=laneGoal;
   if(s.autoDest&&s.t<8&&s.history.length===1){s.gear='P';s.v=0;s.mode='等待出发确认';s.reason='8 仿真秒内可指定目的地，超时使用推荐停车场';return}
   if(s.service&&s.t<s.until){s.gear='P';s.v=0;s.mode=s.service;s.reason='驻车计时，完成后继续导航';
     if(s.service==='补能')s.energy=Math.min(65,s.energyStart+(65-s.energyStart)*(1-(s.until-s.t)/(s.cfg.stop==='none'?12:21)));
     s.rules=[{v:0,action:s.mode,cause:s.reason}];return}
   if(s.service){if(s.service==='补能'){s.flags.served=true;s.energy=65}else s.flags.rested=true;s.service=null;record(s,'行程','停留完成，恢复行驶')}
   if(s.dock){
     const d=s.dock;const minWidth=suv?2.62:2.38;
     const choices=bays.filter(b=>b.width>=minWidth&&!(b.id==='C'&&c.trip==='school'));
     s.available=choices.map(b=>b.id);s.gear='P';s.mode='等待选位';s.reason='按车宽、占用情况与步行距离选择';
     if(!d.chosen&&(s.available.includes(c.bay)||s.t-d.since>=8)){
       d.chosen=s.available.includes(c.bay)?c.bay:choices.slice().sort((a,b)=>a.walk-b.walk)[0].id;
       record(s,'泊车',(s.available.includes(c.bay)?'指定':'超时自动选择')+' '+d.chosen+' 位')}
     if(d.chosen){s.gear='R';s.v=1;s.mode='倒车入位';s.reason='沿倒车弧线进入 '+d.chosen+' 位';const total=parkingPose(d.chosen).total;d.dist=Math.min(total,d.dist+dt);s.km+=dt/1000;
       if(d.dist>=total){s.done=true;s.gear='P';s.v=0;s.mode='泊车完成';record(s,'到达',d.chosen+' 位 · 驻车锁止')}}
     return;
   }
   if(s.uturn){s.v=0;s.mode='在回转湾调头';s.reason='对向车流已清空，返回上一分岔';if(s.t-s.uturn>=4){s.dir=-1;s.uturn=0}return}
   if(s.dir<0){s.v=Math.min(4,s.v+dt);const move=Math.min(s.d,s.v*dt);s.d-=move;s.km+=move/1000;s.mode='原路返回';s.reason='封闭路段已从导航图排除';if(s.d<=0){s.v=0;next(s,e.a)}return}
   limit(e.speed,'沿导航行驶',e.name+'目标车速');limit(Math.sqrt(s.viewRange*decel*.6),'可视距离限速','按可见距离保留制动余量');
   curveLimit(s,limit);
   if(s.motion){
     const path=controller(),arc=s.motion.arc;
     limit(path.at(arc).cap*Math.sqrt(cl[2]),'转向预瞄','按偏移车道实际弧长预留转向距离');
     if(s.steer)limit(1.1/Math.abs(s.steer),'回正控速','转角较大，回正前限制驱动速度');
     const turn=c.motion==='terminal'&&path.terminal;
     if(turn&&path.end-arc<turn.approach)limit(turn.speed,'终点急弯','按最大转角轨迹低速对准车心，路幅需另行复核');
     const remaining=s.motion.remaining??(path.end-arc);
     if(remaining<40)limit(Math.sqrt(Math.max(0,3.2*cl[2]*(remaining-.03))),'终点制动','按车道剩余距离提前减速，停稳后驻车');
   }
   if(wet)limit(e.speed*(wet===3?.63:.83)*traction,'湿滑限速','路面附着、驱动形式与车重共同约束');
   if(e.type==='cross'&&c.period==='rush')limit(6,'路口控速','高峰车流，给两侧支路留出观察时间');
   if(frac>.86)limit(e.type==='park'||['station','meal'].includes(e.id)?1.5:4.2,'减速转向','接近节点，准备转弯或停车');
   if(e.id==='bay'){s.surface=garage?'车库混凝土':'出口坡道';limit(3.1,'车位驶出','车库明暗过渡，保持低速')}
   if(e.id==='school'){
     const k=age-3-(c.seed%10),period=(s.t+4)%24,field=period<11?'红':period<22?'绿':'黄',online=(s.t+13)%24;
     s.actual=field+' '+Math.ceil((period<11?11:period<22?22:24)-period)+'s';s.cloud=(online<11?'红':online<22?'绿':'黄')+' '+Math.ceil((online<11?11:online<22?22:24)-online)+'s';
     const line=e.len-14-2.2;
     const fault=c.trip==='late'&&s.d>line-14;
     if(fault&&s.local.redAt===undefined)s.local.redAt=s.t;
     const forcedRed=fault&&s.t-s.local.redAt<12;
     if(forcedRed)s.actual='红 '+Math.ceil(12-s.t+s.local.redAt)+'s';
     const seen=forcedRed&&!s.flags.late?'迟报':s.actual[0];
     obj('玩耍儿童','child',40,k<0?6:Math.max(-5,6-Math.max(0,k-2)*1.1),0,-Math.PI/2);
     obj('路口电动车','ebike',46,k<0?-5:Math.min(7,-5+Math.max(0,k-7)*1.35),0,Math.PI/2);
     obj('直行车辆','car',k<0?65:65-k*4,-1.7,-4,Math.PI);
     if(s.d<39&&s.d>5&&k>0&&k<12)stop(33,'校门停车让行','儿童和电动车正在穿过校门车道');
     if(seen!=='绿'&&seen!=='迟报'&&s.d<line)stop(line,'现场灯态优先','地图倒计时 '+s.cloud+'，现场 '+s.actual);
     if(s.flags.late&&s.actual.startsWith('红')&&s.d<line+3.5)stop(line+3,'越线后安全停车','冲突区仍在前方，保留越线记录并等灯');
   }
   if(e.id==='direct'||e.id==='join'){
     const k=at('meet',9);obj('对向厢货','truck',Math.max(0,e.len-6-Math.max(0,k)*4),-1,-4,Math.PI);
     if(k>=0&&s.v<3)s.local.cyclistYield=true;
     if(s.local.cyclistYield){s.local.bikeZ=Math.min(3.45,(s.local.bikeZ||2.45)+dt*.6);s.feedback='骑行者看到自车减速，移到错车湾'}
     if(18+age*1.4<e.len-3){obj('路肩自行车','bike',18+age*1.4,s.local.bikeZ||2.45,1.4);if(s.d>e.len-19)stop(e.len-10,'转角保持间距','前方骑手接近转角，待其离开后转弯')}
     if(k>=0&&k<(e.len-20)/4)targetLane=2.1;
     if(k>=0&&k<(e.len-20)/4)stop(22,'窄巷错车','对向大车占用会车空间，停在路宽处');
   }
   if(e.id==='ring'){
     const k=at('circle',39);const theta=Math.max(0,k)*.45;
     const car={id:'环内车辆',type:'car',x:229+17*Math.cos(theta),pz:-82+17*Math.sin(theta),y:0,ang:theta+Math.PI/2,d:50,z:0,speed:5};
     if(k<8)s.actors.push(car);
     if(k>=0&&k<8)stop(46,'环岛入口让行','等待环内车通过交织区');
     if(k>=8&&k<12){car.x+=4*(k-8);car.pz-=5*(k-8);s.actors.push(car)}if(frac>.7)s.lamp='右转向灯';
   }
   if(e.id==='tidal'&&(wet===3||c.trip==='closure')){
     const line=e.len*.44,k=at('flood',line-28);s.surface='深积水 · 水深不明';s.lamp='危险警示灯';s.feedback='警示后车，等待可安全回转';
     if(s.d>line-28)stop(line,'停止涉水','疑似深积水，提前停车确认');
     if(k>=0){stop(line,'停止涉水','现场积水封路，先等对向直行车');obj('对向直行车','car',Math.max(0,line+36-k*4),-1.7,-4,Math.PI);
       if(k>10&&s.v<.3){s.uturn=s.t;s.ban.push('tidal');record(s,'重规划','现场封路，使用回转湾调头并返回榆巷');s.lamp='左转向灯'}}
   }
   if(e.id==='ramp'){
     const k=at('toll',5);s.gate=k<0?0:clamp((k-7)/2,0,1);if(s.gate<1)stop(15,'收费杆前等候','等待放行并确认杆体抬起');
     if(frac>.6){s.lamp='左转向灯';const t=at('merge',e.len*.6);const mainCar=e.len*.6-13+t*15;if(t>=0&&mainCar<e.len)obj('主线快车','car',mainCar,1.6,15);if(t>=0&&mainCar-s.d<12)limit(4,'寻找并线间隙','左侧主线车正在超越');else targetLane=1.75}
   }
   if(e.id==='express'||e.id==='fast'){
     const slow=Math.min(e.len+12,29+age*3.8),fast=-15+age*15;
     const merging=e.id==='fast'&&(s.encounters.cut||c.trip==='cutin');
     if(!merging&&slow<e.len)obj('慢速货车','truck',slow,4.9,3.8);
     if(!merging&&fast>=0&&fast<e.len)obj('后方快车','car',fast,1.7,15);
     const tail=e.id==='express'&&frac>.2&&frac<.63;
     if(tail){if(s.local.rearD===undefined){s.local.rearD=s.d-10;s.local.rearV=s.v+2}
       const rearGap=s.d-s.local.rearD-4.4,target=Math.max(0,s.v+(rearGap-4)*.6-(s.brake?1.6:0));
       s.local.rearV+=clamp(target-s.local.rearV,-4*dt,2*dt);s.local.rearD=Math.min(s.local.rearD+s.local.rearV*dt,slow-9,s.d-7);
       obj('近距跟车','car',s.local.rearD,4.9,s.local.rearV);s.feedback='后车贴近，增加前向缓冲';limit(e.speed*.85,'留出缓冲','避免急刹与连续变道')}
     const solid=frac<.16||frac>.64;s.marking=solid?'实线':'虚线';
     if(!merging&&slow<e.len&&slow>s.d-8&&slow-s.d<25){
       if(!solid&&frac<.52&&Math.abs(fast-s.d)>16&&s.viewRange>24){targetLane=1.7;s.lamp='左转向灯';
       if(4.9-s.lat<2.45&&slow>s.d)limit(3.8+Math.max(0,slow-s.d-8)*.55,'先拉开横向间距','车身完整进入相邻车道后再加速');
       limit(e.speed*.93,'借同向车道超车','虚线、侧后间隙与前方视距均满足')}
       else if(slow>s.d)limit(Math.max(0,3.8+(slow-s.d-(tail?15:10))*.55),'保持跟车',solid?'实线区禁止跨线':'侧后快车或视距不足，推迟超车');
     }else if(s.lat<4.35&&!solid)s.lamp='右转向灯';
     const remaining=e.len*.64-s.d,change=Math.abs(targetLane-s.lat);
     if(!solid&&change>.08){
       if(s.lat<2.25&&targetLane>3&&(slow>s.d-8||remaining<(change+1.4)*Math.max(4,s.v)))targetLane=1.7;
       else limit(Math.max(.5,remaining/(change+1.8)),'实线前完成变道','按剩余虚线长度限制纵向速度');
     }
     if(solid&&s.lat>0&&s.d>4)targetLane=s.lat;
     if(tunnel){s.surface='隧道混凝土';limit(11,'隧道控速','入口暗适应，近光灯开启')}
   }else s.marking='中心实线';
   if(e.id==='off'){
     const k=at('check',18);obj('现场交警','officer',35,4.3);
     if(s.local.inspection===undefined&&s.d>24&&s.v<.35){s.local.inspection=s.t;record(s,'交警','车辆已停稳，开始现场检查')}
     if(k>=0&&(s.local.inspection===undefined||s.t-s.local.inspection<5))stop(31,'配合现场检查','停车等候酒驾检查点放行');
   }
   if(e.id==='farm'||e.id==='market'){
     const k=at('animal',7),big=c.trip==='animals'||wet===3;
     obj(big?'牛':'犬',big?'cow':'dog',31,k<0?5:Math.max(-6,5-Math.max(0,k-2)*(big?.8:1.5)),0,-Math.PI/2);
     if(k>=0&&k<(big?15:9))stop(24,'避让动物',big?'大型动物缓慢横穿，等待完全离开':'小动物方向不确定，停车观察');
     obj('晾晒作物','crop',56,-3.6);obj('遮布下箱体','crate',67,2.8);
     const uncertain=(c.weather==='fog'||c.weather==='glare')&&c.sensor==='camera';
     if(uncertain&&s.d>42&&s.d<65){const inspect=at('inspect',45);
       if(inspect<0||inspect<10)stop(53,'等待辨明遮盖物','逆光或低对比，无法确认遮布下高度，先在空地前等候');
       else once(s,'farmCheck','现场确认','近距观测区分出路外薄层谷物和路内凸起箱体')}
     if(s.d>40&&s.d<74){s.surface=wet?'浅积水与坑洼':'坑洼与晾晒区';limit(suv?3.6:2.8,'低速绕开硬物','薄层作物位于路外，布下凸起占道，保留侧向间距');targetLane=.55;s.feedback='制动灯提示后车减速'}
   }
   targetLane=Encounters.apply(s,e,{at,obj,stop,limit},targetLane);
   targetLane=StreetLife.apply(s,e,{obj,limit,stop},targetLane,previousActors,cl[2]);
   if(c.trip==='jam'&&e.id==='cross'&&!s.flags.jam){s.costs.fast=90;once(s,'jam','路况更新','队列延误，上调大道行驶代价')}
   // A visibility-limited observation stream, with different coverage per sensor kit.
   const p=pose(s),fusion=c.sensor==='fusion',motors=s.actors.filter(MotorTracking.motor);
   SceneSensing.prepare();
   const laserRange=fusion?(c.weather==='storm'?42:c.weather==='fog'?46:76):0;
   const reach=Math.max(laserRange,s.viewRange),walls=SceneSensing.nearby(p,reach);
   s.sight=SceneSensing.scan(s,p,reach,walls);
   const corner=s.sight.corner;
   if(corner&&e.len-s.d<28&&s.path.length>1){
     const building=SceneSensing.catalog.get(corner.id);
     limit(Math.min(5,Math.sqrt(decel*corner.distance*.42)),'建筑盲区预减速',building.name+' '+corner.id+' 限制路口视线，预留观察距离');
   }
   const candidates=s.actors.map(a=>{
    const dx=a.x-p.x,dz=a.pz-p.z;
    return {a,range:Math.hypot(dx,dz),bearing:Math.atan2(Math.sin(Math.atan2(dz,dx)-p.ang),Math.cos(Math.atan2(dz,dx)-p.ang))};
   }).filter(q=>q.range<(fusion?Math.max(c.weather==='storm'?42:c.weather==='fog'?46:76,s.viewRange):s.viewRange)).sort((a,b)=>a.range-b.range);
   for(const {a,range,bearing} of candidates){
    const camera=Math.abs(bearing)<1.08&&range<s.viewRange;
    const laser=fusion&&range<laserRange;
    if(!camera&&!laser)continue;
    if(MotorTracking.blocker(p,a.x,a.pz,walls,motors,a))continue;
    s.tracks.push({...a,source:camera?(laser?'相机＋测距':'相机'):'激光几何'});
   }
   MotorTracking.update(s,p,walls,limit);
   // Non-motor actors retain their consecutive-frame motion estimate.
   const previous=s.observations||new Map(), observations=new Map();
   for(const target of s.tracks){
     const gap=target.d-s.d;
     if(target.type==='ped'&&(!target.crossWait||Math.abs(target.z-laneGoal)<1.8)&&gap>0&&gap<32&&Math.abs(target.z-laneGoal)<3.2)
       stop(target.d-4,'横道让行','跟踪到'+target.id+'占用过街通道，等待净空');
     if(target.type==='ebike'&&gap>0&&gap<17)
       limit(4.5,'混行控速','跟踪到'+target.id+'沿路缘行驶，留出侧向余量');
     if(target.type==='car'&&gap>0&&gap<22&&Math.cos(target.ang-p.ang)<-.75&&Math.abs(target.z-s.lat)<4.8)
       limit(5.5,'窄距会车','观测到'+target.id+'接近，对向车身间距有限，减速交会');
     const last=previous.get(target.id);
     if(last&&!MotorTracking.motor(target)){
       const vx=(target.x-last.x)/dt,vz=(target.pz-last.pz)/dt;
       if(Math.hypot(vx,vz)<30){
         target.vx=last.vx==null?vx:.55*last.vx+.45*vx;
         target.vz=last.vz==null?vz:.55*last.vz+.45*vz;
         const dx=target.x-p.x,dz=target.pz-p.z,cs=Math.cos(p.ang),sn=Math.sin(p.ang);
         const forward=dx*cs+dz*sn,side=dz*cs-dx*sn;
         const lateral=target.vz*cs-target.vx*sn,closing=s.v-(target.vx*cs+target.vz*sn);
         const arrival=closing>.2?forward/closing:Infinity;
         if(['ped','ebike','bike','child'].includes(target.type)&&forward>3&&arrival>0&&arrival<=2&&
            Math.abs(side)>1.5&&side*lateral<0&&Math.abs(side+arrival*lateral)<1.7){
           stop(s.d+forward-3.8,'预测横穿让行',target.id+' 按连续观测速度外推，将接近自车通道');
         }
       }
     }
     observations.set(target.id,target);
   }
   s.observations=observations;
   if(c.sensor==='camera'&&s.viewRange<35)limit(5.8,'视觉降级','低对比目标距离不确定，缩短停车距离');
   // Compare perceived longitudinal envelopes throughout the requested lane change.
   for(const a of s.tracks){
     if(a.background||a.crossWait&&Math.abs(a.z-s.lat)>=1.8||a.d<=s.d||a.id==='环内车辆')continue;
     const motor=a.type==='car'||a.type==='truck',clear=motor?2.12:a.type==='crop'?1.9:1.65;
     if(Math.abs(a.z-s.lat)>clear&&Math.abs(a.z-targetLane)>clear)continue;
     const gap=a.d-s.d-2.3-(motor?(a.type==='truck'?3.15:2.3):.9);
     if(motor){
       if(Math.cos(a.ang-p.ang)<0)continue;
       const measured=Number.isFinite(a.vx)?Math.max(0,a.vx*Math.cos(p.ang)+a.vz*Math.sin(p.ang)):0;
       limit(Math.max(0,measured+(gap-3-s.v*(c.headway||1.1))*.7),'保持动态车距','跟踪'+a.trackKey+' '+a.id+'，按观测速度预留制动距离');
     }
     else if(a.speed>=0&&a.type!=='crop')stop(a.d-3.8,'低速避让','预测路径上存在'+a.id);
   }
   s.rules.sort((a,b)=>a.v-b.v);const win=s.rules[0];s.mode=win.action;s.reason=win.cause;
   if(s.mode!==s.lastMode){record(s,'控制',s.mode+' · '+s.reason);s.lastMode=s.mode}
   const speed=s.v;s.v=Math.max(0,s.v+clamp((win.v-s.v)*1.7,-decel,1.8*traction)*dt);
   if(s.v<.04&&win.v<.04)s.v=0;
   if((e.type==='express'||e.type==='avenue')&&s.d<e.speed*dt&&s.lat===0)s.lat=laneGoal;
   const lateralMove=clamp(targetLane-s.lat,-dt,dt);s.lat+=lateralMove;s.brake=s.v<speed-.09;
   const oldD=s.d;let move=Math.min(e.len-s.d,(speed+s.v)*dt/2);
   let travelled;
   if(s.motion){
     const path=controller(),start=path.starts[e.index];
     let line=s.signalStop==null?undefined:start+s.signalStop;
     // A stop bar just past an edge boundary can be closer than the braking distance.
     if(c.motion==='terminal'){
       const nextSignal=StreetLife.signals.find(q=>q.edge.index>e.index);
       if(nextSignal&&StreetLife.phase(s.t,nextSignal.offset).color!=='绿'){
         const stopAt=path.starts[nextSignal.edge.index]+nextSignal.d-2.5;
         if(path.at(stopAt,'station').arc-s.motion.arc<=s.viewRange)
           line=Math.min(line??Infinity,stopAt);
       }
     }
     const advance=target=>path.advance(s.motion,speed,s.steer||0,target,1.8*traction,decel,line,c.motion==='terminal'&&!!path.terminal);
     let result=advance(s.v);
     if(line!=null&&line>start+e.len&&result.v<s.v-1e-6){
       s.reason+='，提前为后续路段的非绿灯制动';
     }
     if(result.distance>0&&s.actors.some(a=>DriveChecks.contact(result.motion.p,a,suv?2.22:2.1))){
       result=advance(0);s.mode='近场占用制动';s.reason='检测到下一步占用，按当前制动上限制动';
     }
     s.motion=result.motion;s.steer=result.steer;s.v=result.v;
     s.brake=s.v<speed-.09;move=result.station-start-oldD;travelled=result.distance;
   }else{
     // The offset lane can be longer than the reference polyline. Limit
     // station advance to the distance budget on the actual curved lane.
     if((c.meeting==='world'||c.meeting==='junction'||c.meeting==='crosswalk'||c.meeting==='priority')&&move>0&&e.sections){
       const budget=(speed+s.v)*dt/2;
       function arc(step){
         let last=p,length=0;
         for(let i=1;i<=4;i++){
           const q=N.drivingPoint(e,oldD+step*i/4);
           length+=Math.hypot(q.x-last.x,q.z-last.z);
           last=q;
         }
         return length;
       }
       if(arc(move)>budget+1e-7){
         let lo=0,hi=move;
         for(let i=0;i<16;i++){
           const mid=(lo+hi)/2;
           if(arc(mid)>budget)hi=mid;else lo=mid;
         }
         move=lo;
       }
     }
     if(s.signalStop!=null&&move>=s.signalStop-s.d){
       move=Math.max(0,s.signalStop-s.d);s.v=0;s.brake=true;s.mode='信号控制';s.reason='车头停在停止线前，等待放行';
     }
     // Check the steered pose at the next tick, including the curved connector at a junction.
     if(move>0){
       s.d+=move;const ahead=pose(s);s.d=oldD;
       if(s.actors.some(a=>DriveChecks.contact(ahead,a,suv?2.22:2.1))){
         move=0;s.v=0;s.brake=true;s.mode='近场占用停车';s.reason='下一步车身扫过区域仍被占用';
       }
     }
     travelled=move;
   }
   s.d+=move;s.km+=travelled/1000;
   const mass=suv?2150:1780,acc=(s.v-speed)/dt,wheel=s.v*(mass*acc+mass*.011*9.81+.42*s.v*s.v)/1000;
   const aux=.48+(s.light?.12:0)+wet*.06+(c.period==='late'?.65:1.1);
   s.kw=wheel>=0?wheel/.91+aux:wheel*.62+aux;
   s.energy=clamp(s.energy-(c.power==='ev'?s.kw*dt/3600/(suv?84:66)*100:travelled*.00026),0,100);
   if(e.id==='school'&&oldD+2.2<e.len-14&&s.d+2.2>=e.len-14&&s.actual.startsWith('红')){
     once(s,'late','规则复核','车头在现场红灯期间越过停止线，记录待复核');
     s.violations.push('红灯期间越过停止线 · 待复核');
   }
   if(e.type==='express'||e.type==='avenue'){
     const onSolid=s.marking==='实线'&&Math.abs(s.lat-3.5)<(suv?1.02:.93)&&frac>.04&&frac<.94;
     s.local.lineTime=onSolid?(s.local.lineTime||0)+dt:0;
     if(s.local.lineTime>=.4&&!s.local.flaggedLine){s.local.flaggedLine=true;s.violations.push(e.name+' · 车身触及实线待复核');record(s,'规则复核','车身投影持续触及实线，保存位置供复核')}
   }
   if(s.motion){
     s.accel=acc;
     const final=e.b===c.dest;
     if(final?s.v===0&&(s.motion.remaining??(controller().end-s.motion.arc))<.08:s.d>=e.len){
       s.waits[e.id]=s.t-s.startTime;
       const over=s.d-e.len;next(s,e.b);
       if(!final){
         s.d=over;
         // Keep sub-step distance when several short edges share the same tick.
         while(N.byId[s.id].b!==c.dest&&s.d>=N.byId[s.id].len){
           const edge=N.byId[s.id],rest=s.d-edge.len;
           s.waits[s.id]=0;next(s,edge.b);s.d=rest;
         }
       }
     }
     return;
   }
   const heading=pose(s).ang;const turn=s.lastHeading===undefined?0:Math.atan2(Math.sin(heading-s.lastHeading),Math.cos(heading-s.lastHeading));
   s.steer=.6*(s.steer||0)+.4*clamp(Math.atan2(2.84*turn,Math.max(.35,s.v*dt))+Math.atan2(lateralMove,Math.max(.45,s.v*dt)),-.52,.52);s.lastHeading=heading;s.accel=(s.v-speed)/dt;
   if(s.d>=e.len-.001||(c.start==='osm0'&&e.b===c.dest&&e.len-s.d<2.5&&s.v<.15)){
     s.waits[e.id]=s.t-s.startTime;next(s,e.b);
   }
 }
 const Trip={defaults,climates,bays,create,step,pose,lane,dt,parkingPose};
 return {Network:N,DriveChecks,Roadside,SceneSensing,MotorTracking,StreetLife,Encounters,Trip};
}
