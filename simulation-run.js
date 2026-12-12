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

  function snapshot() {
    const r = current();
    const raw = serializeSnapshot(r.Network, r.Trip, r.state);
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
  return {reset, step, snapshot, chooseBay, finalState, dispose};
}
