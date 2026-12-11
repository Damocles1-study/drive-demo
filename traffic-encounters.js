// Each run draws once. Seeking, branching and sensor comparisons retain those draws.
const Encounters = (() => {
  function plan(seed) {
    let state=Number(seed)>>>0;
    function rand(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
    return {ped:rand()<.78,late:rand()<.46,walk:.85+rand()*.7,bike:rand()<.68,
      queue:rand()<.62,count:2+Math.floor(rand()*3),delay:4+rand()*6,
      cut:rand()<.72,shop:rand()<.8,slope:rand()<.55};
  }
  function apply(s,e,{at,obj,stop,limit},lane) {
    const q=s.encounters,focus=s.cfg.trip;
    if(['fast','express','levee','cross','stationOut'].includes(e.id)){
      const interval=(s.cfg.period==='rush'?8:16)+q.delay, speed=e.type==='express'?14:6.5;
      const age=s.t-s.startTime+q.delay,first=Math.max(0,Math.floor((age-e.len/speed)/interval));
      for(let i=first;i<=Math.floor(age/interval);i++){
        const d=e.len-(age-i*interval)*speed;
        if(d>3&&d<e.len-3)obj('对向通行车 '+i,'car',d,e.type==='express'||e.type==='avenue'?-4.9:-1.82,-speed,Math.PI);
      }
    }
    if(e.id==='school'&&(q.ped||focus==='crosswalk')){
      // A walker reaches the curb on their own clock, sometimes entering late.
      const entry=q.late?12.5:8,clock=s.t+4-entry,cycle=Math.floor(clock/24);
      const elapsed=(clock%24+24)%24,sign=cycle%2?1:-1;
      const goal=sign*(5.25-Math.min(10.5,elapsed*q.walk)),old=s.local.walkZ??goal;
      let z=old+Math.max(-q.walk*Trip.dt,Math.min(q.walk*Trip.dt,goal-old));
      if(Math.abs(e.len-10-s.d)<3.8&&Math.abs(z-s.lat)<1.65&&Math.abs(z-s.lat)<Math.abs(old-s.lat))z=old;
      s.local.walkZ=z;
      obj('横道行人','ped',e.len-10,z,0,-sign*Math.PI/2);
      const vehicleGap=e.len-10-s.d;
      if(vehicleGap>2&&vehicleGap<36&&(Math.abs(z-lane)<2||elapsed<10.5/q.walk&&Math.abs(z-lane)<5.3))
        stop(e.len-16,s.actual.startsWith('绿')?'绿灯二次确认':'横道让行',q.late?'行人迟进入横道，等待本车道清空':'行人过街尚未完成，按实际占用让行');
    }
    // Northbound approach turns east onto the roundabout approach.
    if(e.id==='cross'&&(q.bike||focus==='right')){
      const t=at('rightBike',e.len-32);
      if(t>=0 && t<17){
        const travel=e.len-25+t*2.4;
        if(travel<=e.len)obj('右侧直行骑手','bike',travel,4.42,2.4);
        else {const p=Network.sample(Network.byId.busSt,travel-e.len,4.42);s.actors.push({id:'右侧直行骑手',type:'bike',d:travel,z:4.42,speed:2.4,x:p.x,y:p.h,pz:p.z,ang:p.ang})}
        if(travel<e.len+3)stop(e.len-7,'右转让行','右侧骑手沿路缘直行，保持车道等待转角清空');
        s.lamp='右转向灯';
      }
    }
    if(e.id==='cross'&&(q.queue||focus==='jam')){
      const t=at('queueStart',2);
      for(let i=0;i<q.count;i++){
        const d=18+9*i+Math.max(0,t-q.delay-(q.count-i)*1.1)*5.2;
        if(d<e.len-4)obj('排队车 '+(i+1),'car',d,1.65,t>q.delay+(q.count-i)*1.1?5.2:0);
      }
      if(s.d<48)limit(5.1,'跟随队列','保留队尾间距并沿车道中心对正车身');
    }
    if(e.id==='fast'&&focus!=='rescue'&&(q.cut||focus==='cutin')){
      const t=at('cutIn',8);
      if(t>=0){
        const d=24+t*5.8;
        if(d<e.len-4){
          const f=Math.max(0,Math.min(1,(t-2)/3));
          obj('并入轿车','car',d,1.65+3.25*f*f*(3-2*f),5.8);
          if(d>s.d&&d-s.d<33)limit(5.4,'预留并入空间','邻车向本车道靠拢，提前收油，减少后车急刹风险');
        }
      }
    }
    if(e.id==='farm'&&(q.shop||focus==='shops')){
      const t=at('forecourt',45);
      if(t>=0&&t<17){
        obj('店前行人','ped',82,5.4+Math.sin(t*.3),0,Math.PI/2);
        obj('店前电动车','ebike',77+Math.min(t,13)*.8,4.65,.8);
        obj('装卸车辆','car',92,6.7);
        if(s.d>56)limit(2.4,'店前空地缓行','店门与路缘之间有装卸车辆、行人与骑手，降低接近速度');
      }
    }
    if(e.id==='off'&&(q.slope||focus==='slope')&&s.d>35&&s.d<111){
      const t=at('cycleRelease',36),rider=55+Math.max(0,t)*1.7;
      if(rider<110)obj('临时通道骑手','ebike',rider,4.8,1.7);
      if(s.d<64 && rider<83)stop(54,'借道前让行','施工导改口，等待先行骑手离开窄段');
      limit(2.6,'按导改标志通行','路侧临时共用通道，低速通过后回到机动车道');
      const f=Math.min(1,Math.max(0,(s.d-49)/15),Math.max(0,(108-s.d)/18));
      return lane+(4.7-lane)*f;
    }
    return lane;
  }
  return {plan,apply};
})();
