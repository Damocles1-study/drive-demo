importScripts('online-road.js','mitte-data.js','network.js?v=urban-4','street-life.js?v=urban-4','traffic-encounters.js?v=urban-4','itinerary.js?v=urban-4','drive-checks.js?v=urban-4');
onmessage=({data})=>{
 try{
  if(data.probe){
   if(typeof Bench==='undefined')importScripts('model.js','traffic.js','journey-model.js');
   const wet=['storm','drizzle'].includes(data.weather),weather=wet?'rain':data.weather==='fog'?'fog':'dry';
   let rows;
   if(data.probe==='brake'){
    const speed=Math.max(2,data.speed);
    rows=['open','blind'].map(key=>{const s=Bench.run(key,speed,data.delay);return [key==='open'?'视野开阔':'遮挡',speed.toFixed(1)+' km/h · '+s.phase+' · 余距 '+(-s.x).toFixed(1)+' m']});
   }else if(data.probe==='junction'){
    rows=['predict','react'].map(strategy=>{const s=Traffic.run(weather==='dry'?'clear':weather,strategy,data.signal.startsWith('红')?'red':'normal');return [strategy==='predict'?'预测让行':'即时反应',s.mode+' · 最近 '+s.minGap.toFixed(1)+' m']});
   }else{
    const choices=data.probe==='fleet'?[['同车队','fleet','full'],['互通网关','gateway','full'],['无通信','off','full']]:[['纯视觉','fleet','vision'],['视觉＋激光','fleet','laser'],['含雷达和超声','fleet','full']];
    rows=choices.map(([label,link,kit])=>{const s=Journey.create({link,kit,weather,time:data.period==='late'?'night':'morning',stress:data.probe==='fleet'?'loss':data.probe});
      while(!s.done&&s.t<902)Journey.step(s);
      const last=s.events.filter(e=>e.who.includes('接触')||e.who.includes('调度')||e.who.includes('超声')).at(-1);
      return [label,s.done+' · '+s.t.toFixed(0)+' s'+(last?' · '+last.word:'')];
    });
   }
   postMessage({rows});return;
  }
  for(let i=0;i<12;i++){
   const seed=(data.seed+Math.imul(i+1,2654435761))>>>0;
   const berlin=i%2===0,c={...data,seed,start:berlin?'osm0':'garage',dest:berlin?Network.roads.at(-1).b:'lot',weather:Object.keys(Trip.climates)[i%6],trip:i%3===0?'rescue':'auto',body:i%3?'sedan':'suv',period:i%3===2?'late':'rush'};
   const s=Trip.create(c),contacts=new Set();let first=null,heard=false,red=0,prevLight=null;
   while(!s.done&&s.t<1200){
    const id=s.id,d=s.d;Trip.step(s);const p=Trip.pose(s);heard||=!!s.siren?.identified;
    for(const a of s.actors)if(DriveChecks.contact(p,a,c.body==='suv'?2.05:1.92)){contacts.add(a.id);first??=s.t}
    const signal=StreetLife.signals.find(q=>q.edge.id===id&&d+2.25<q.d-1&&s.d+2.25>=q.d-1);
    if(signal&&StreetLife.phase(s.t,signal.offset).color==='红'&&prevLight!==signal){red++;first??=s.t;prevLight=signal}
   }
   red+=s.violations.filter(v=>v.includes('红灯')).length;
   postMessage({i,c,done:s.done,t:s.t,contacts:[...contacts],first,red,heard});
  }
  postMessage({finished:true});
 }catch(e){postMessage({error:e.message})}
};
