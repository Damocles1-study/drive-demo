// Lifecycle for a single independent replay. The UI keeps its classic bindings
// while the worker and isolation tests exercise this boundary.
function createRun() {
  const usedIds = new Set();
  let active = null, disposed = false;

  function reset({runId, route, stage = 0, config = {}}) {
    if (disposed) throw Error('Run disposed');
    if (typeof runId !== 'string' || !runId.trim() || usedIds.has(runId)) throw Error('Invalid or reused runId');
    if (!route?.steps?.length) throw Error('Missing route');
    if (!Number.isSafeInteger(stage) || stage < 0) throw RangeError('Invalid stage');
    // Build first, then swap. A failed reset must leave the previous run usable.
    route=structuredClone(route);
    const {Network, Trip} = createSimulation(route, stage);
    if (Network.stage !== stage) throw RangeError('Invalid stage');
    const state = Trip.create(structuredClone(config));
    if (!Object.hasOwn(Trip.climates,state.cfg.weather) || !['front','rear','all'].includes(state.cfg.drive))
      throw RangeError('Invalid driving configuration');
    if (!Number.isSafeInteger(state.cfg.seed) || state.cfg.seed < 0 || state.cfg.seed > 0xffffffff)
      throw RangeError('Invalid seed');
    if (!Network.byId[state.id]) throw Error('Invalid starting road');
    const relay=createRelay(route,config);
    const next={runId, stage, tick:0, Network, Trip, state, relay};
    if(relay)relay.install(next,0);
    active=next;
    usedIds.add(runId);
  }

  function current() {
    if (!active) throw Error(disposed ? 'Run disposed' : 'Run not initialized');
    return active;
  }

  function step() {
    const r = current();
    if (r.state.done || r.state.t >= 1500) return false;
    r.Trip.step(r.state);
    r.relay?.advance(r);
    r.tick++;
    if (Math.round(r.state.t * 1000) !== r.tick * 200) throw Error('Simulation clock mismatch');
    return true;
  }

  function snapshot(auditWorld=false) {
    const r = current();
    const raw = serializeSnapshot(r.Network, r.Trip, r.state);
    if (auditWorld && r.state.life.outside) raw.outside = r.state.life.outside;
    // The speed profile is a large, immutable table shared across adjacent ticks.
    // Detach it once per path, without freezing or exposing the live simulation.
    const profile = raw.preview?.profile;
    if (profile) {
      if (r.source !== profile) {
        const copy = structuredClone(profile);
        copy.samples.forEach(Object.freeze);
        Object.freeze(copy.samples);
        r.profile = Object.freeze(copy);
        r.source = profile;
      }
      raw.preview = {...raw.preview, profile:null};
    }
    const frame = structuredClone(raw);
    if (profile) frame.preview.profile = r.profile;
    return {runId:r.runId, stage:r.stage, tick:r.tick, frame};
  }

  // Apply after sampling the decision tick, as in atlas-ui.chooseBay.
  function chooseBay(bay) {
    const {state} = current();
    if (!state.dock || state.dock.chosen || !state.available?.includes(bay))
      throw Error('Invalid parking decision');
    state.cfg = {...state.cfg, bay};
  }

  // In-memory only. Clone the state as one graph to retain Map entries and
  // shared path/profile references. Never accept a user-supplied save file.
  function checkpoint() {
    const {runId, stage, tick, state} = current();
    return {version:1, runId, stage, tick, state:structuredClone(state)};
  }

  function restore(point) {
    const r = current();
    if (point?.version !== 1 || point.runId !== r.runId || point.stage !== r.stage ||
        !Number.isSafeInteger(point.tick) || point.tick < 0 || point.tick > 7500 ||
        point.state?.t !== point.tick / 5 || point.state.cfg?.seed !== r.state.cfg.seed ||
        !r.Network.byId[point.state.id] || !(point.state.life?.positions instanceof Map))
      throw Error('Invalid replay checkpoint');
    const state = structuredClone(point.state);
    if(r.relay)r.relay.install(r,r.relay.index(state.id));
    Object.assign(r, {tick:point.tick, state, source:null, profile:null});
  }

  function finalState() {
    const {state} = current();
    if (!state.done && state.t < 1500) throw Error('Run not finished');
    return structuredClone(state);
  }

  function dispose() {
    active = null;
    usedIds.clear();
    disposed = true;
  }
  return {reset, step, snapshot, chooseBay, checkpoint, restore, finalState, dispose};
}

// A sector owns its local road IDs and projection. Physics uses a common
// world frame so that changing map origin never changes signal or loop time.
function createRelay(route,config){
  if(config.meeting!=='priority'||!route.continuous||(!Routes.canJoin(route)&&route.relay!==true))return;
  const split={...route,continuous:false},parts=Routes.stages(split);
  const starts=[0];
  for(const part of parts)starts.push(starts.at(-1)+part.length);
  function index(id){
    const i=Number(id.slice(3));
    if(!Number.isInteger(i)||i<0||i>=starts.at(-1))throw Error('Unknown sector road');
    return starts.findIndex(n=>n>i)-1;
  }
  function install(r,i){
    if(r.sector?.index===i)return;
    const map=createNetwork(split,i),start=starts[i];
    if(map.stage!==i)throw Error('Invalid sector');
    const sector={map,start,index:i};
    const sim=createSimulation(route,0,sector);
    Object.assign(r,sim,{sector,source:null,profile:null});
  }
  function advance(r){
    const s=r.state,i=index(s.id);
    if(i===r.sector.index)return;
    if(i!==r.sector.index+1)throw Error('Skipped sector');
    const before=r.Network,prev=r.sector.map,p=r.Trip.pose(s);
    const target={};
    install(target,i);
    const map=target.sector.map,edge=map.roads[0];
    const end=before.project(prev.geo(prev.roads.at(-1).pts.at(-1)));
    const start=before.project(map.geo(edge.pts[0]));
    if(Math.hypot(start[0]-end[0],start[1]-end[1])>.05)throw Error('Disconnected sectors');
    const state=structuredClone(s),world=target.Network;
    // Check the transfer at the actual tick, including offscreen objects
    // and the tracker memory. Keep references shared inside the state graph.
    let error=0;
    function local(x,z){
      const q=map.project(before.geo([x,z]));
      const [a,b]=world.project(map.geo(q));
      error=Math.max(error,Math.hypot(x-a,z-b));
      return q;
    }
    const xy=local(p.x,p.z);
    for(const a of state.actors.concat(state.life.outside))local(a.x,a.pz);
    for(const a of state.motorMemory||[])local(a.x,a.z);
    const here=target.Trip.pose(state);
    error=Math.max(error,Math.hypot(here.x-p.x,here.z-p.z));
    if(!Number.isFinite(error)||error>.01)throw Error('Invalid map transfer');
    (state.transfers??=[]).push({tick:Math.round(s.t*5),sector:i,road:s.id,localRoad:edge.id,xy,error,
      actors:state.actors.length+state.life.outside.length,tracks:state.motorMemory?.length||0});
    Object.assign(r,target,{state});
  }
  return {index,install,advance};
}
