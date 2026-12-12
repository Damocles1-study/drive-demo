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
    const {Network, Trip} = createSimulation(structuredClone(route), stage);
    if (Network.stage !== stage) throw RangeError('Invalid stage');
    const state = Trip.create(structuredClone(config));
    if (!Object.hasOwn(Trip.climates,state.cfg.weather) || !['front','rear','all'].includes(state.cfg.drive))
      throw RangeError('Invalid driving configuration');
    if (!Number.isSafeInteger(state.cfg.seed) || state.cfg.seed < 0 || state.cfg.seed > 0xffffffff)
      throw RangeError('Invalid seed');
    if (!Network.byId[state.id]) throw Error('Invalid starting road');
    active = {runId, stage, tick:0, Network, Trip, state};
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
