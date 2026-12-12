importScripts('shanghai-data.js','route-planner.js','network.js','roadside.js','street-life.js','traffic-encounters.js','scene-sensing.js','motor-tracking.js','itinerary.js','drive-checks.js','snapshot.js','simulation-run.js');
onmessage=({data})=>{
 const send=message=>postMessage(data.runId===undefined?message:{...message,runId:data.runId});
 try{
  if(data.replay){
   const replay=createRun();
   try{
    replay.reset({runId:data.replay,route:data.route,stage:data.stage,config:data.config});
    let batch=[];
    for(;;){
     const {runId,stage,tick,frame}=replay.snapshot();
     batch.push(frame);
     const finished=!replay.step();
     if(batch.length===128||finished){
      postMessage({runId,stage,tick:tick+1-batch.length,frames:batch,finished});
      batch=[];
     }
     if(finished)return;
    }
   }finally{replay.dispose()}
  }
  const {Network,Trip,StreetLife,DriveChecks}=createSimulation(data.route,data.stage);
  function simulate(c){
   const s=Trip.create(c),contacts=new Set();let first=null,visible=0,heard=false,red=0,laneFrames=0,minMargin=null;
   while(!s.done&&s.t<1500){
    const id=s.id,d=s.d;Trip.step(s);const p=Trip.pose(s);
    const envelope=DriveChecks.laneEnvelope(Network.byId[s.id],s.d,p,c.body);
    if(envelope.straight){
      const margin=Math.min(envelope.left,envelope.right);
      minMargin=minMargin===null?margin:Math.min(minMargin,margin);
      if(margin<.07){laneFrames++;first??=s.t}
    }
    heard||=!!s.siren?.identified;if(s.tracks.length)visible+=Trip.dt;
    for(const a of s.actors)if(DriveChecks.contact(p,a,c.body==='suv'?2.05:1.92)){contacts.add(a.id);first??=s.t}
    const q=StreetLife.signals.find(q=>q.edge.id===id && q.d>d+2.25);
    if(q&&s.id===id&&d+2.25<q.d&&s.d+2.25>=q.d&&StreetLife.phase(s.t,q.offset).color==='红'){red++;first??=s.t}
   }
   return {c,t:s.t,done:s.done,contacts:[...contacts],first,heard,red,visible,laneFrames,minMargin};
  }
  if(data.probe){
   const presets={brake:[['开阔视野',{dirty:false,leadBrake:true}],['镜头遮挡',{dirty:true,leadBrake:true,sensor:'camera'}]],junction:[['常规接近',{preview:false}],['提前预瞄',{preview:true}]],fleet:[['正常通信',{link:'full'}],['间歇丢包',{link:'loss'}]],impact:[['标准跟车',{leadBrake:true,headway:1.1}],['加大时距',{leadBrake:true,headway:2.1}]],dirty:[['镜头污损',{dirty:true,sensor:'camera'}],['污损与测距补偿',{dirty:true,sensor:'fusion'}]],sensor:[['纯视觉',{sensor:'camera'}],['融合测距',{sensor:'fusion'}]],visibility:[['柔和日照',{weather:'soft'}],['浓雾',{weather:'fog'}]],surface:[['干燥',{weather:'soft'}],['暴雨',{weather:'storm'}]]};
   const rows=presets[data.probe].map(([name,patch])=>{const r=simulate({...data.config,...patch});return [name,(r.done?'抵达':'超时')+' '+r.t.toFixed(1)+' s · 跟踪 '+r.visible.toFixed(1)+' s · 接触 '+r.contacts.length]});send({rows});return;
  }
  for(let i=0;i<12;i++)send(simulate({...data.config,seed:(data.config.seed+Math.imul(i+1,2654435761))>>>0,weather:Object.keys(Trip.climates)[i%6],trip:i%3?'auto':'rescue',body:i%3?'sedan':'suv',period:i%3?'rush':'late'}));
  send({finished:true});
 }catch(e){send({error:e.message})}
};
