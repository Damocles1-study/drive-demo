importScripts('vehicle.js','lanes.js','shanghai-data.js','route-planner.js','network.js','roadside.js','street-life.js','traffic-encounters.js','scene-sensing.js','motor-tracking.js','itinerary.js','drive-checks.js','snapshot.js','simulation-run.js');

// One active replay per worker. In pull mode no step beyond the last
// transmitted frame is taken until the reader requests the next batch.
let activeReplay;
function release(job) {
  if (job.timer !== undefined) clearTimeout(job.timer);
  job.run.dispose();
  activeReplay = null;
}
function fail(job, error) {
  const {runId, stage, tick} = job;
  release(job);
  postMessage({runId, stage, tick, error:String(error.message || error)});
}
function produce(job) {
  if (activeReplay !== job) return;
  const {runId, stage, tick, run, fork} = job;
  try {
    const frames = [];
    let finished, checkpoint;
    do {
      if (job.tick && !run.step()) throw Error('Unexpected end of replay');
      if (!frames.length && job.checkpoints) checkpoint = run.checkpoint();
      const sample = run.snapshot(job.auditWorld);
      if (sample.tick !== job.tick) throw Error('Replay tick mismatch');
      frames.push(sample.frame);
      if (fork && fork.tick === job.tick) run.chooseBay(fork.bay);
      finished = sample.frame.done || sample.frame.t >= 1500;
      if (finished && fork && fork.tick > job.tick) throw Error('Missing parking decision tick');
      job.tick++;
    } while (!finished && frames.length < 128);
    const batch = {runId, stage, tick, frames, count:frames.length, finished};
    if (checkpoint) batch.checkpoint = checkpoint;
    if (finished && job.pull) batch.state = run.finalState();
    postMessage(batch);
    if (finished) release(job);
    else if (!job.pull) job.timer = setTimeout(() => produce(job), 0);
  } catch (error) {
    job.tick = tick;
    fail(job, error);
  }
}
function replayMessage(data) {
  if (data.action === 'cancel' || data.action === 'next') {
    const job = activeReplay;
    if (!job || job.runId !== data.runId || job.stage !== data.stage) return;
    if (data.action === 'cancel') {
      release(job);
      postMessage({runId:job.runId, stage:job.stage, tick:job.tick, cancelled:true});
    } else if (job.pull) {
      if (job.tick !== data.tick) return fail(job, Error('Unexpected request tick'));
      produce(job);
    }
    return;
  }
  if (activeReplay) release(activeReplay);
  const {replay:runId, stage=0, route, config, fork} = data;
  const job = activeReplay = {runId, stage, tick:0, run:createRun(), auditWorld:data.auditWorld===true, pull:data.pull === true, checkpoints:data.checkpoints === true, fork};
  try {
    if (fork && (!Number.isSafeInteger(fork.tick) || fork.tick < 0 || typeof fork.bay !== 'string'))
      throw Error('Invalid parking fork');
    job.run.reset({runId, stage, route, config});
    produce(job);
  } catch (error) { fail(job, error) }
}

onmessage=({data})=>{
 if ('replay' in data || data.action === 'next' || data.action === 'cancel') return replayMessage(data);
 const send=message=>postMessage(data.runId===undefined?message:{...message,runId:data.runId});
 try{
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
