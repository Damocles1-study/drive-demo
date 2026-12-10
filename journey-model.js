// Curvilinear road coordinates: x is chainage in metres, z is offset to the right.
const Journey=(()=>{
  const dt=.1,end=4820;
  const legs=[
    {at:0,name:'南岸中心',kind:'city',lanes:4,width:7,speed:11,focus:'信号灯、斑马线与行人反馈'},
    {at:520,name:'榆巷支路',kind:'alley',lanes:2,width:3.4,speed:5.5,focus:'窄巷、手势与低矮路障'},
    {at:830,name:'环城高架',kind:'bridge',lanes:4,width:7,speed:18,focus:'上坡汇入、盲区与变道'},
    {at:1680,name:'东港高速',kind:'motorway',lanes:6,width:10.5,speed:25,focus:'强行切入、前车制动与跟车'},
    {at:3340,name:'青禾郊区',kind:'suburb',lanes:2,width:3.6,speed:12,focus:'施工瓶颈与对向车辆协商'},
    {at:4080,name:'溪口乡道',kind:'rural',lanes:2,width:3.2,speed:8,focus:'自行车、低速靠站与近场测距'}
  ];
  const names={ped:'行人',bike:'骑行者',car:'轿车',truck:'厢货',officer:'指挥员',post:'限位柱',av:'协同车'};
  const sizes={ped:[.6,.6],bike:[1.8,.65],officer:[.6,.6],car:[4.4,1.86],av:[4.4,1.86],truck:[6.3,2.15],post:[.42,.42]};
  const leg=x=>legs.reduce((a,l)=>l.at<=x?l:a,legs[0]);
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  function smooth(x){x=clamp(x,0,1);return x*x*(3-2*x)}
  function height(x){return 9*smooth((x-830)/180)*(1-smooth((x-1480)/200))}
  function bend(x){return 13*Math.sin(x/181)+9*Math.sin(x/89)}
  function width(x){
    const l=leg(x),i=legs.indexOf(l);
    return i?legs[i-1].width+(l.width-legs[i-1].width)*smooth((x-l.at)/60):l.width;
  }
  const defaults={kit:'full',time:'morning',weather:'dry',link:'fleet',stress:'traffic',strategy:'forecast'};
  function vehicle(id,kind,x,z,v=0){return {id,kind,x,z,v,vz:0,turn:'',brake:false,l:sizes[kind][0],w:sizes[kind][1]}}
  function event(s,key,who,word){if(s.last[key]===word)return;s.last[key]=word;s.events.push({t:s.t,x:s.x,who,word})}
  function create(options={}){
    const cfg={...defaults,...options};
    return {cfg,t:0,x:0,z:1.75,v:7,a:0,targetZ:1.75,actors:[],spawned:new Set(),last:{},events:[],observed:[],points:[],echo:[],signal:'',gesture:'',indicator:'',mode:'巡航',out:'正常行驶',reply:'周边交通正常',range:0,contact:null,done:false,request:null,granted:false,queue:[],bus:'等待协同区',minGap:Infinity,maxBrake:0,blindTime:0,previous:{},legName:'',turn:'',signalRead:0,gestureRead:0,indRead:0,stopTime:0};
  }
  function spawn(s,key,at,factory){
    if(s.x<at||s.spawned.has(key))return;
    s.spawned.add(key);s.actors.push(...factory());
  }
  function populate(s){
    spawn(s,'city',0,()=>[vehicle('P1','ped',82,8.2),vehicle('T1','truck',63,5.9),vehicle('C1','car',100,-1.75,-6)]);
    spawn(s,'alley',510,()=>[vehicle('G1','officer',647,4.1),vehicle('U1','post',715,3.45)]);
    spawn(s,'merge',870,()=>[vehicle('M1','car',s.x-9,5.25,16)]);
    spawn(s,'express',1700,()=>[vehicle('A2','av',s.x+39,5.25,19),vehicle('F1','car',s.x-18,1.75,20)]);
    spawn(s,'gate',3400,()=>[vehicle('A3','av',3620,-1.75,-7)]);
    spawn(s,'rural',4160,()=>[vehicle('B1','bike',s.x+35,1.7,4.3)]);
    spawn(s,'park',4700,()=>[vehicle('U2','post',end+2.65,2.85)]);
    const density=s.cfg.time==='morning'?76:s.cfg.time==='evening'?89:145;
    const n=Math.floor(s.x/density);
    spawn(s,'on'+n,n*density,()=>[vehicle('N'+n,'car',s.x+90,-1.8,-leg(s.x).speed*.82)]);
    s.actors=s.actors.filter(a=>!a.exit&&a.x>s.x-135&&a.x<s.x+300);
  }
  function light(s){return s.t%30<13?'红':s.t%30<28?'绿':'黄'}
  function pose(s){return s.gStart===undefined||s.t-s.gStart<12?'hold':'go'}
  function visualRange(s){
    const time={morning:1,evening:.68,night:.48}[s.cfg.time],wet={dry:1,rain:.7,fog:.46}[s.cfg.weather];
    const dirty=s.cfg.stress==='dirty'&&s.x>1780&&s.x<2010;
    return 92*time*wet*(dirty?.14:1);
  }
  function rayBox(x,z,dx,dz,a){
    let lo=0,hi=Infinity;
    for(const [o,d,mid,h] of [[x,dx,a.x,a.l/2],[z,dz,a.z,a.w/2]]){
      if(Math.abs(d)<1e-7){if(Math.abs(o-mid)>h)return Infinity;continue}
      const left=(mid-h-o)/d,right=(mid+h-o)/d;
      lo=Math.max(lo,Math.min(left,right));hi=Math.min(hi,Math.max(left,right));
    }
    return hi>=lo?lo:Infinity;
  }
  function scan(s){
    const cfg=s.cfg,r=visualRange(s),all=cfg.kit==='full',laser=cfg.kit!=='vision';
    const observed=new Map(),points=[],echo=[];
    const actors=s.actors.filter(a=>Math.abs(a.x-s.x)<160);
    function add(a,source,x,z,weight,speed){
      let t=observed.get(a.id);
      if(!t){t={id:a.id,kind:'object',x:0,z:0,wgt:0,sources:[],l:a.l,w:a.w,v:undefined};observed.set(a.id,t)}
      if(source==='视觉')t.kind=a.kind;
      t.x+=x*weight;t.z+=z*weight;t.wgt+=weight;t.sources.push(source);if(speed!==undefined)t.v=speed;
    }
    for(const a of actors){
      const dx=a.x-s.x,dz=a.z-s.z,dist=Math.hypot(dx,dz)||.001;
      const occluded=actors.some(b=>a!==b&&b.l>3&&rayBox(s.x,s.z,dx/dist,dz/dist,b)<dist-a.l*.5);
      const noise=Math.sin(s.t*1.3+a.x*.037);
      if(!occluded&&dist<r){
        const f=310,h=a.kind==='post'?.65:a.kind==='truck'?2.8:1.6;
        const pixels=Math.max(1,Math.round(f*h/dist*2)/2),d=f*h/pixels;
        add(a,'视觉',s.x+dx*d/dist+noise*.09,s.z+dz*d/dist,1);
      }
      if(all&&!occluded&&dx>0&&Math.abs(dz)<dx*.55+1&&dist<145&&a.l>1){
        add(a,'毫米波',a.x+noise*.28,a.z+noise*.45,1.4,a.v+noise*.12);
      }
    }
    if(laser){
      const hits=new Map(),range=cfg.weather==='fog'?47:cfg.weather==='rain'?68:92;
      for(let i=0;i<180;i++){
        const angle=i*Math.PI/90,dx=Math.cos(angle),dz=Math.sin(angle);
        let nearest=range,hit;
        for(const a of actors){const d=rayBox(s.x,s.z,dx,dz,a);if(d<nearest){nearest=d;hit=a}}
        if(hit){const px=s.x+dx*nearest,pz=s.z+dz*nearest;points.push([px,pz]);const h=hits.get(hit)||[];h.push([px,pz]);hits.set(hit,h)}
      }
      for(const [a,h] of hits){
        const px=h.reduce((v,p)=>v+p[0],0)/h.length,pz=h.reduce((v,p)=>v+p[1],0)/h.length;
        add(a,'激光',px+Math.sign(a.x-s.x)*a.l*.42,pz,2.2);
      }
    }
    if(all){
      for(let i=0;i<12;i++){
        const an=i*Math.PI/6,dx=Math.cos(an),dz=Math.sin(an);
        const ox=s.x+dx*2.1,oz=s.z+dz*.91;
        let nearest=4.5,hit;
        for(const a of actors){const d=rayBox(ox,oz,dx,dz,a);if(d<nearest){nearest=d;hit=a}}
        if(hit){echo.push({i,d:nearest,ms:2*nearest/343*1000});add(hit,'超声',ox+dx*nearest,oz+dz*nearest,.4)}
      }
    }
    for(const t of observed.values()){
      t.x/=t.wgt;t.z/=t.wgt;t.sources=[...new Set(t.sources)];
      const prev=s.previous[t.id];const recent=prev&&s.t-prev.t<.8;
      t.v=t.v??(recent?.65*prev.v+.35*(t.x-prev.x)/Math.max(.1,s.t-prev.t):0);
      t.vz=recent?.55*prev.vz+.45*(t.z-prev.z)/Math.max(.1,s.t-prev.t):0;
      s.previous[t.id]={x:t.x,z:t.z,v:t.v,vz:t.vz,t:s.t};
    }
    s.observed=[...observed.values()];s.points=points;s.echo=echo;s.range=r;
    const lightGap=82-s.x,armGap=647-s.x;
    // Synthetic lamp channels and raised-arm angle supply semantic cues only to the camera.
    const rgb={红:[.95,.08,.05],绿:[.09,.91,.11],黄:[.89,.74,.04]}[light(s)];
    s.signal=lightGap>=-3&&lightGap<r?(rgb[0]>.65&&rgb[1]>.5?'黄':rgb[1]>rgb[0]?'绿':'红'):'';
    const arm=pose(s)==='hold'?78:16;
    s.gesture=armGap>=-2&&armGap<r*.8&&observed.get('G1')?.sources.includes('视觉')?(arm>55?'举臂停车':'挥手放行'):'';
    const merge=actors.find(a=>a.id==='A2');
    if(merge&&observed.get(merge.id)?.sources.includes('视觉')){
      const lit=merge.turn==='左'&&Math.floor(s.t*2)%2===0;
      if(lit&&!s.amberLit){
        if(s.lastFlash!==undefined&&s.t-s.lastFlash<1.45)s.flashUntil=s.t+1.2;
        s.lastFlash=s.t;
      }
      s.amberLit=lit;
    }else{s.amberLit=false;s.lastFlash=undefined}
    s.indicator=s.t<(s.flashUntil||0)?'邻车左转向灯':'';
    if(s.signal)s.signalRead++;if(s.gesture)s.gestureRead++;if(s.indicator)s.indRead++;
  }
  function interact(s){
    const a3=s.actors.find(a=>a.id==='A3');
    if(!a3)return;
    // A request, delivery, acknowledgement and expiring reservation in the simulated bus.
    const cfg=s.cfg;
    if(s.x>3430&&!s.request){
      s.request={t:s.t};s.bus=cfg.link==='off'?'离线 · 双方观察让行':'发出单车道通行请求';
      event(s,'bus','自车 → 对向车',s.bus);
      if(cfg.link!=='off')s.queue.push({due:s.t+(cfg.link==='fleet'?.25:1.25),kind:'request'});
    }
    while(s.queue.length&&s.queue[0].due<=s.t){
      const m=s.queue.shift();
      if(cfg.stress==='loss'){s.bus='丢包 · 等待本地确认';event(s,'bus','通信链路',s.bus);continue}
      if(m.kind==='request'){
        a3.yield=true;s.bus=cfg.link==='fleet'?'同车队排定先后':'互通网关接受请求';event(s,'bus','对向车',s.bus);
        s.queue.push({due:s.t+(cfg.link==='fleet'?.25:1.25),kind:'ack'});
      }else{s.granted=true;s.until=s.t+28;s.bus='对向车确认让行';event(s,'bus','对向车 → 自车',s.bus)}
    }
    if(s.granted&&s.x>3563){s.granted=false;s.bus='已驶出瓶颈，释放通行时隙';event(s,'bus','自车 → 对向车',s.bus)}
    if(s.granted&&s.t>s.until){s.granted=false;s.bus='通行授权过期';event(s,'bus','协同链路',s.bus)}
  }
  function actorsStep(s){
    for(const a of s.actors){
      if(a.id==='P1'){
        if(!a.walk&&s.x>40&&s.v<3.4){a.walk=true;event(s,'ped','行人 P1','观察到自车减速，开始过街')}
        a.vz=a.walk&&a.z>-8?-1.55:0;
      }
      if(a.id==='A2'){
        if(s.x>1770&&!a.start){a.start=s.t;a.turn='左';event(s,'cut','相邻车辆 A2','开启左转灯，准备切入')}
        if(a.start){
          const age=s.t-a.start,delay=s.cfg.stress==='traffic'?.45:2.6;
          if(age>delay){
            a.vz=a.z>1.78?-.95:0;
            const target=age<delay+5?(s.cfg.stress==='traffic'?8:14):25;
            a.brake=target<a.v-.2;a.v+=clamp(target-a.v,-dt*2.8,dt*1.15);
            if(a.z<=1.78){a.z=1.75;a.turn=''}
          }
          // After the merge, the other vehicle returns to normal car following.
          const lead=s.x-a.x-4.4;
          if(lead>0&&Math.abs(a.z-s.z)<1.86&&lead<4+a.v*1.4){
            const safe=Math.max(0,(lead-3)/1.4);
            if(safe<a.v){a.v=Math.max(safe,a.v-5.5*dt);a.brake=true}
          }
          if(a.x>3050){a.turn='右';a.vz=.85;if(a.z>12)a.exit=true}
        }
      }
      if(a.id==='F1'){
        const rearCar=s.actors.find(other=>other.id==='R1'&&other.x>a.x);
        const gap=(rearCar?Math.min(rearCar.x,s.x):s.x)-a.x-4.4;
        const response=s.contact?2.2:s.out==='制动灯亮'?1.65:1.35;
        const desired=clamp((gap-4)/response,0,26);
        a.brake=desired<a.v-.2;a.v+=clamp(desired-a.v,-5*dt,2*dt);
        if(s.contact&&s.out.startsWith('双闪')&&a.brake){
          event(s,'hazardReply','后车 F1','发现前方双闪与占道车辆，制动排队');
        }
        if(s.contact&&a.v<.12){a.v=0;event(s,'rearAck','后车 F1','已在事故车后停车等候')}
        if(!s.contact&&s.a<-2&&a.brake)event(s,'follower','后车 F1','看到制动灯，减速扩大间距');
      }
      if(a.id==='A3'){
        if(s.x<3560&&a.x<3588){
          if(a.yield){a.v=Math.min(0,a.v+dt*3.8);a.z=Math.max(-2.8,a.z-dt*.6)}
          else{a.v=-6;a.z=a.x>3510?1.4:-1.75}
        }else if(s.x>=3560){a.v=-7;a.z=-1.75}
      }
      if(a.id==='B1'&&s.x>a.x-21&&s.v<6){a.z=Math.min(4.1,a.z+dt*.58);event(s,'bike','骑行者 B1','观察到后车减速，逐步靠右')}
      if(a.id==='R1'){
        a.v=s.contact?0:Math.max(0,a.v-(s.t-s.incidentAt>1.1?3.2*dt:0));
      }
      a.x+=a.v*dt;a.z+=a.vz*dt;
    }
  }
  function step(s){
    if(s.done)return;
    const road=leg(s.x),wet=s.cfg.weather!=='dry',forecast=s.cfg.strategy==='forecast';
    if(road.name!==s.legName){s.legName=road.name;event(s,'leg','道路',road.name+' · '+road.focus)}
    populate(s);interact(s);
    if(s.cfg.stress==='dirty'&&s.x>=1780&&s.x<2010)event(s,'lens','相机健康','镜头污损，视觉量程下降');
    if(s.cfg.stress==='dirty'&&s.x>=2010)event(s,'lens','相机健康','污损工况结束，恢复标称量程');
    if(s.x>602&&s.gStart===undefined)s.gStart=s.t;
    if(Math.round(s.t/dt)%2===0||!s.range)scan(s);
    let limit=road.speed,mode='沿线巡航',why='保持本路段目标车速';
    const baseTarget=road.kind==='bridge'&&s.x>985&&s.x<1390?5.25:1.75;
    s.targetZ=baseTarget;s.turn='';
    function cap(v,label,cause){if(v<limit){limit=Math.max(0,v);mode=label;why=cause}}
    const brake=wet?4:5.5;
    function stopping(gap){return Math.sqrt(2*brake*.58*Math.max(0,gap-1-s.v*.42))}
    if(forecast)cap(Math.sqrt(s.range*brake*.9),'可见距离限速','在可观测范围内预留制动距离');
    if(s.x<81&&s.x>25){
      const p=s.observed.find(a=>a.id==='P1');
      if(p&&p.z<-.2)s.crossClear=true;
      const wait=!s.crossClear;
      if(s.signal!=='绿'||wait)cap(stopping(77-s.x-2.2),'路口让行',s.signal==='绿'?'等待过街行人离开':'灯态 '+(s.signal||'待确认'));
    }
    if(s.x>605&&s.x<647&&s.gesture!=='挥手放行')cap(stopping(643-s.x-2.2),'手势确认',s.gesture||'等待辨认指挥员');
    const peer=s.observed.find(t=>t.id==='A3');
    if(peer&&peer.x<3503&&peer.z<0&&!s.peerClear){
      s.peerClear=true;event(s,'peerClear','本车观测','对向车已离开瓶颈并回到对向侧');
    }
    if(s.x>3435&&s.x<3525){
      if(!s.peerClear&&!s.granted)cap(stopping(3497-s.x),'瓶颈等待','尚未获确认，等待对向车清空');
    }
    if(s.x>4730){s.targetZ=2.78;cap(3,'低速靠站','驶向乡道终点的限位柱');cap(stopping(end+1.1-s.x),'泊车减速','地图泊位边界')}
    for(const tr of s.observed){
      const gap=tr.x-s.x-(tr.l+4.4)/2;
      if(gap<-.5||tr.z<-.15)continue;
      const horizon=forecast?clamp(gap/Math.max(2,s.v),.5,2.5):0;
      const lateral=(1.86+tr.w)/2+(forecast&&tr.kind==='bike'?.8:0);
      const near=Math.min(tr.z,tr.z+tr.vz*horizon)<s.z+lateral&&Math.max(tr.z,tr.z+tr.vz*horizon)>s.z-lateral;
      if(!near)continue;
      const closing=s.v-Math.max(0,tr.v),inLane=Math.abs(tr.z-s.z)<(1.86+tr.w)/2;
      if(inLane&&gap>0&&closing>2&&gap/closing<1.1){
        cap(0,'紧急制动','预计追近时间 '+(gap/closing).toFixed(2)+' s · '+tr.id);
      }
      const safe=Math.max(0,tr.v)+Math.max(0,gap-2)/1.6;
      cap(tr.v<1?stopping(gap):safe,'目标跟随',tr.id+' · '+tr.sources.join('＋'));
    }
    if(s.x>4730&&s.v<4){
      const front=s.echo.filter(e=>e.i<=1||e.i===11);
      if(front.length){const d=Math.min(...front.map(e=>e.d));cap(Math.max(0,(d-.52)*.85),'超声近停','前向回波 '+d.toFixed(2)+' m，收敛至低速停车')}
    }
    if(forecast&&s.indicator&&s.x>1740&&s.x<1940)cap(14,'切入预警','识别左转向灯，预留车距');
    if(Math.abs(s.z-s.targetZ)>.15){
      s.turn=s.targetZ>s.z?'右':'左';
      const blind=s.observed.find(tr=>Math.abs(tr.z-s.targetZ)<1.5&&tr.x-s.x<7&&tr.x-s.x>-14);
      if(blind){s.targetZ=s.z;cap(limit-.05,'盲区等待','侧后目标 '+blind.id+' 占用并线间隙')}
    }
    if(s.cfg.stress==='impact'&&s.x>4728&&!s.incidentAt&&s.v<4){
      s.incidentAt=s.t;s.actors.push(vehicle('R1','car',s.x-8.4,s.z,s.v+5));event(s,'rear','后车 R1','低速靠站区内跟车过近，制动延迟');
    }
    if(s.contact){
      limit=0;mode=s.v>.08?'碰后制动':'驻车保持';why='保持制动，禁止自动重新起步';s.turn='双闪';
      if(s.t-s.contact.t>2)event(s,'rescue','车端记录器','保留事件前后轨迹，生成模拟协助请求');
    }
    s.mode=mode;s.why=why;
    const oldV=s.v;s.a=clamp((limit-s.v)*1.4,-brake,2.2);
    s.v=Math.max(0,s.v+s.a*dt);s.x+=(oldV+s.v)*dt/2;
    if(!s.contact)s.z+=clamp(s.targetZ-s.z,-dt*.72,dt*.72);
    s.out=s.contact?'双闪 · 停驶警示':s.turn?s.turn+'转向提示':s.a<-.8?'制动灯亮':mode==='路口让行'?'减速让行':'正常行驶';
    event(s,'out','自车外部提示',s.out);event(s,'decision','驾驶决策',s.mode);
    actorsStep(s);s.t=+(s.t+dt).toFixed(1);
    for(const a of s.actors){
      const gx=Math.abs(a.x-s.x)-(4.4+a.l)/2,gz=Math.abs(a.z-s.z)-(1.86+a.w)/2;
      s.minGap=Math.min(s.minGap,Math.hypot(Math.max(0,gx),Math.max(0,gz)));
      if(!s.contact&&gx<=0&&gz<=0){
        s.contact={t:s.t,id:a.id,v:s.v};event(s,'impact','接触检测','与 '+a.id+' 边界相交，启动碰后处置');
      }
    }
    s.maxBrake=Math.max(s.maxBrake,-s.a);if(s.v<.15)s.stopTime+=dt;
    if(s.contact&&s.t>s.contact.t+9&&s.v<.08)s.done='事故后驻车';
    else if(!s.contact&&s.x>end-6&&s.v<.12)s.done='靠站完成';
    else if(s.t>900)s.done='行程超时';
    if(s.done){s.v=0;s.a=0;if(!s.contact)s.out='驻车保持';event(s,'end','行程终态',s.done)}
  }
  return {legs,leg,width,bend,height,names,create,step,defaults,end,light,pose,dt};
})();
