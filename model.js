// 距离以车头为基准。障碍物前缘位于纵向坐标 0。
const Bench = (() => {
  const dt = 0.02;
  const deceleration = 4;
  const buffer = 2;
  function create(scene, speed, latency) {
    return {scene, speed, latency, t:0, x:-56, v:speed/3.6, phase:'巡航',
      seen:null, decision:null, brake:null, done:false, events:[], trace:[]};
  }
  function mark(s, phase) {
    s.phase = phase;
    s.events.push({time:+s.t.toFixed(2), phase, gap:+(-s.x).toFixed(2)});
  }
  function step(s) {
    if (s.done) return;
    const gap = -s.x;
    const range = s.scene === 'open' ? 42 : 12;
    if (s.seen === null && gap <= range) {
      s.seen = s.t;
      mark(s,'发现施工区');
    }
    if (s.seen !== null && s.decision === null &&
        gap <= s.v * s.latency + s.v*s.v/(2*deceleration) + buffer) {
      s.decision = s.t;
      mark(s,'请求制动');
    }
    if (s.decision !== null && s.brake === null && s.t + 1e-9 >= s.decision + s.latency) {
      s.brake = s.t;
      mark(s,'执行制动');
    }
    const a = s.brake === null ? 0 : deceleration;
    let elapsed = a ? Math.min(dt, s.v/a) : dt;
    let travel = s.v*elapsed - a*elapsed*elapsed/2;
    const contact = travel >= gap;
    if (contact) {
      // Interpolate the instant of contact within the last integration step.
      const impactSpeed = Math.sqrt(Math.max(0,s.v*s.v-2*a*gap));
      elapsed = 2*gap/(s.v+impactSpeed);
      travel = gap;
    }
    s.x += travel;
    s.v = Math.max(0,s.v-a*elapsed);
    s.t += elapsed;
    if (contact || s.v <= 1e-9) {
      s.done = true;
      if (s.v <= 1e-9) s.v = 0;
      mark(s,contact ? '触及施工线' : '停车完成');
    }
    s.trace.push([+s.t.toFixed(2), +(-s.x).toFixed(3), +s.v.toFixed(3), s.phase]);
  }
  function run(scene,speed,latency) {
    const s = create(scene,speed,latency);
    while (!s.done) step(s);
    return s;
  }
  return {create,step,run,dt,deceleration,buffer};
})();
