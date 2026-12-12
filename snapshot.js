// Classic script shared by the page and the simulation worker.
// Preserve the legacy field order and shallow references. Never step or mutate the trip.
function serializeSnapshot(network, trip, s) {
  const edge = network.byId[s.id];
  const a = network.sample(edge, s.d - 1), b = network.sample(edge, s.d + 1);
  const pitch = Math.atan2(b.h - a.h, Math.hypot(b.x - a.x, b.z - a.z));
  return {
    motorTracks: s.motorTracks || [], sight: s.sight, preview: s.preview,
    kw: s.kw || 0, pitch, d: s.d, steer: s.steer || 0, accel: s.accel || 0,
    siren: s.siren, t: s.t, id: s.id, p: trip.pose(s), slope: s.encounters.slope,
    cfg: {...s.cfg}, path: s.path, ban: [...s.ban], mode: s.mode, reason: s.reason,
    actual: s.actual || '—', cloud: s.cloud || '—', gear: s.gear, v: s.v,
    km: s.km, energy: s.energy, equip: s.equip || [], lamp: s.lamp,
    feedback: s.feedback, brake: s.brake, marking: s.marking,
    surface: s.surface || '干燥铺装', viewRange: s.viewRange || 80, light: s.light,
    gate: s.gate ?? 1, tracks: s.tracks, actors: s.actors, rules: s.rules,
    dock: s.dock ? {...s.dock} : null, available: s.available || [], done: s.done
  };
}
