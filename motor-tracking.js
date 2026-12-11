// Motor tracks receive only visible measurements. Scene labels are for presentation.
const MotorTracking = (() => {
  const lifetime = 5;
  const motor = a => ['car', 'truck', 'ambulance', 'fire'].includes(a.type);
  const gate = age => 1.1 + .65 * age + .19 * age * age;
  function blocker(p, x, z, walls, vehicles, self) {
    const distance = Math.hypot(x - p.x, z - p.z);
    if (distance < .1) return '';
    const dx = (x - p.x) / distance, dz = (z - p.z) / distance;
    const hit = SceneSensing.cast(p, dx, dz, distance, walls);
    let nearest = hit.distance, label = hit.building ? [hit.building.name,hit.building.id].filter(Boolean).join(' ') : '';
    for (const a of vehicles) {
      if (a === self) continue;
      const entry = SceneSensing.motorRange(p, dx, dz, a);
      if (entry > .05 && entry < nearest - .05) {
        nearest = entry;
        label = a.id;
      }
    }
    return label;
  }
  function update(s, p, walls, limit) {
    const visible = s.tracks.filter(motor), matched = new Set(), used = new Set();
    const memory = (s.motorMemory || []).filter(t => s.t - t.seen <= lifetime);
    const pairs = [];
    for (const t of memory) {
      const age = s.t - t.seen;
      for (const a of visible) {
        if (t.count === 1 && age > Trip.dt + .01) continue;
        if (t.type !== a.type || Math.cos(t.ang - a.ang) < .35) continue;
        const error = Math.hypot(a.x - t.x - t.vx * age, a.pz - t.z - t.vz * age);
        if (error <= gate(age) + (t.count === 1 ? age * 16 : 0)) pairs.push({t, a, error});
      }
    }
    // Enforce one-to-one association. On a reappearance an ambiguous pair gets a fresh track.
    pairs.sort((a, b) => a.error - b.error);
    for (const pair of pairs) {
      const {t, a, error} = pair, age = s.t - t.seen;
      if (matched.has(t) || used.has(a)) continue;
      if (age > Trip.dt + .01 && pairs.some(q => q !== pair && (q.a === a || q.t === t) && q.error <= error + .55)) continue;
      const vx = (a.x - t.x) / age, vz = (a.pz - t.z) / age;
      if (age > Trip.dt + .01) t.match = {at:s.t, gap:age, error, gate:gate(age), px:t.x+t.vx*age, pz:t.z+t.vz*age, x:a.x, z:a.pz};
      const weight = t.count === 1 ? 1 : .55;
      Object.assign(t, {x:a.x, z:a.pz, y:a.y, ang:a.ang, label:a.id, seen:s.t, count:t.count+1,
        vx:t.vx + weight * (vx-t.vx), vz:t.vz + weight * (vz-t.vz)});
      matched.add(t); used.add(a); a.trackKey=t.key; a.vx=t.vx; a.vz=t.vz;
    }
    for (const a of visible) {
      if (used.has(a)) continue;
      s.trackSerial = (s.trackSerial || 0) + 1;
      a.trackKey = 'T' + String(s.trackSerial).padStart(2, '0');
      memory.push({key:a.trackKey, type:a.type, label:a.id, x:a.x, z:a.pz, y:a.y,
        ang:a.ang, seen:s.t, vx:0, vz:0, count:1});
    }
    s.motorMemory=memory;
    const cs=Math.cos(p.ang), sn=Math.sin(p.ang);
    s.motorTracks=[];
    for (const t of memory) {
      const age=s.t-t.seen;
      if (age && t.count<2) continue;
      const x=t.x+t.vx*age, z=t.z+t.vz*age, radius=gate(age);
      const obstruction=age ? blocker(p,x,z,walls,visible) : '';
      const phase=age ? 'predict' : t.match && s.t-t.match.at<1.2 ? 'match' : 'seen';
      const f={...t, age, px:x, pz:z, radius, phase, obstruction, cap:null};
      const front=(x-p.x)*cs+(z-p.z)*sn, side=(z-p.z)*cs-(x-p.x)*sn;
      // Include possible deceleration of the hidden lead and the widening position gate.
      const forwardSpeed=Math.max(0,t.vx*cs+t.vz*sn);
      const clear=front-4.8-radius;
      if (age && front>1 && front<60 && Math.abs(side)<2.1+radius && Math.cos(t.ang-p.ang)>.5) {
        const lowerSpeed=Math.max(0,forwardSpeed-2.5*age);
        f.cap=Math.max(0,lowerSpeed+(clear-4-s.v*(1.5+age*.35))*.48);
        limit(f.cap,'遮挡跟车控速',t.key+' '+t.label+' 预测范围与车道重叠，按可用间距保留制动余量');
      }
      s.motorTracks.push(f);
    }
  }
  return {motor, blocker, update};
})();
