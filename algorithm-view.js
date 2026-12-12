// The diagrams read the same immutable simulation frames as the map and cockpit.
const AlgorithmView = (() => {
  let comparison = null;
  document.addEventListener('tripbuild',()=>{comparison=null});
  const kmh = speed => (speed * 3.6).toFixed(1);
  const blue = '#235f83', orange = '#b15324', green = '#227860';

  function surface(id) {
    const canvas = $(id), w = canvas.clientWidth, h = canvas.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio);
      canvas.height = Math.round(h * ratio);
    }
    const g = canvas.getContext('2d');
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.font = '11px system-ui';
    return {g, w, h};
  }

  function road(s) {
    const {g, w, h} = surface('algoRoad'), scale = (h - 34) / 48;
    const cx = w / 2, cy = h - 18, cos = Math.cos(s.p.ang), sin = Math.sin(s.p.ang);
    function project(x, z) {
      const dx = x - s.p.x, dz = z - s.p.z;
      return [cx + (-dx * sin + dz * cos) * scale, cy - (dx * cos + dz * sin) * scale];
    }
    for (let m = 10; m <= 40; m += 10) {
      const y = cy - m * scale;
      g.fillStyle = '#d4ddd4'; g.fillRect(0, y, w, 1);
      g.fillStyle = '#52625d'; g.fillText(m + ' m', 5, y - 3);
    }
    ObservationView.paint(g,s,project);
    const v = s.preview;
    if (v) {
      const points = v.profile.samples;
      g.beginPath(); g.moveTo(cx, cy);
      for (let i = v.index + 1; i < points.length && points[i].distance < v.d + 65; i++)
        g.lineTo(...project(points[i].x, points[i].z));
      g.lineWidth = 3; g.strokeStyle = blue; g.stroke();
      const bend = points[v.bend];
      if (bend.curvature > .002 && bend.distance < v.d + 60) {
        g.fillStyle = orange; g.beginPath(); g.arc(...project(bend.x, bend.z), 5, 0, 2 * Math.PI); g.fill();
      }
    }
    g.fillStyle = green;
    for (const a of s.tracks) {
      if(Number.isFinite(a.vx)){
        g.beginPath();g.moveTo(...project(a.x,a.pz));g.lineTo(...project(a.x+2*a.vx,a.pz+2*a.vz));
        g.lineWidth=1.5;g.strokeStyle=green;g.stroke();
      }
      g.beginPath(); g.arc(...project(a.x, a.pz), 3.6, 0, Math.PI * 2); g.fill();
    }
    g.fillStyle = '#243d35'; g.beginPath();
    g.moveTo(cx, cy - 6); g.lineTo(cx + 5, cy + 5); g.lineTo(cx - 5, cy + 5); g.fill();
  }

  function speedTrace(s) {
    const {g, w, h} = surface('algoSpeed'), first = Math.max(0, playback.tick - 40);
    const target = f => f.rules[0]?.v;
    const baseline = comparison?.frames === frames ? comparison.speeds : null;
    $('baselineLegend').hidden = !baseline;
    let max = 5;
    for (let i = first; i <= playback.tick; i++)
      max = Math.max(max, frames[i].v, target(frames[i]) || 0, baseline?.[i] || 0);
    max = Math.ceil(max * 3.6 / 10) * 10;
    g.fillStyle = '#5e7066'; g.fillText(String(max), 3, 12); g.fillText('0', 3, h - 6);
    const x = i => w - 5 - (playback.tick-i) / 40 * (w - 32);
    const y = v => h - 7 - v * 3.6 / max * (h - 18);
    function plot(value, color, dashed) {
      g.beginPath(); g.setLineDash(dashed ? [4, 3] : []); g.strokeStyle = color; g.lineWidth = 2;
      let started = false;
      for (let i = first; i <= playback.tick; i++) {
        const v = value(i);
        if (!Number.isFinite(v)) { started = false; continue; }
        if (started) g.lineTo(x(i), y(v)); else g.moveTo(x(i), y(v));
        started = true;
      }
      g.stroke(); g.setLineDash([]);
    }
    if (baseline) plot(i => baseline[i], '#737e75', true);
    plot(i => target(frames[i]), orange, false);
    plot(i => i === playback.tick ? s.v : frames[i].v, blue, false);
    g.fillStyle = blue; g.beginPath(); g.arc(x(playback.tick), y(s.v), 3, 0, Math.PI * 2); g.fill();
  }

  function draw(s) {
    road(s); speedTrace(s);
    $('algoTime').textContent = playback.simSeconds(s.t).toFixed(1) + ' s';
    const v = s.preview, bend = v?.profile.samples[v.bend];
    const sensed = '视距 ' + s.viewRange.toFixed(0) + ' m，跟踪 ' + s.tracks.length + ' 个目标。';
    $('algoEvidence').textContent = sensed + (bend && bend.curvature > .002
      ? '距约束弯点 ' + Math.max(0, bend.distance-v.d).toFixed(0) + ' m，估算半径 ' + (1/bend.curvature).toFixed(1) + ' m，弯点限速 ' + kmh(bend.bendSpeed) + ' km/h。'
      : '当前位置的路线取样近似直线。');
    const list = $('algoLimits'), rules = s.rules.slice(0, 4);
    const scale = Math.max(10, ...rules.map(rule => rule.v));
    list.replaceChildren(...rules.map((rule, i) => {
      const row = document.createElement('div'), name = document.createElement('span');
      const value = document.createElement('b'), bar = document.createElement('i');
      row.className = 'algoRule'; name.textContent = (i ? '' : '当前最低 · ') + rule.action;
      value.textContent = kmh(rule.v) + ' km/h'; bar.style.width = 100 * rule.v / scale + '%';
      row.append(name, value, bar); return row;
    }));
    $('algoAction').textContent = s.mode + '。' + (s.reason || '') + '　实际车速 ' + kmh(s.v) +
      ' km/h，纵向加速度 ' + s.accel.toFixed(2) + ' m/s²。';
    $('comfortValue').textContent = Number($('comfort').value).toFixed(2) + ' m/s²';
  }

  function seekMatch(test, emptyMessage) {
    let found = frameIndex().findIndex((f, i) => i > playback.tick && test(f, i));
    if (found < 0) found = frameIndex().findIndex(test);
    if (found >= 0) jump(found);
    $('algoNotice').textContent = found < 0 ? emptyMessage : '';
  }
  $('nextDecision').onclick = () => seekMatch((f,i) => i > 0 && f.mode !== frameIndex()[i-1].mode, '本路段没有决策切换。');
  $('findBend').onclick = () => seekMatch((f,i) => f.mode === '弯道预减速' && frameIndex()[i-1]?.mode !== f.mode, '本路段没有由弯道限速主导的时刻。');
  $('comfort').oninput = e => $('comfortValue').textContent = Number(e.target.value).toFixed(2) + ' m/s²';
  $('comfort').onchange = () => {
    const before = frameIndex().map(f => f.v), at = playback.tick;
    build({play:willPlay(),position:{tick:at},prepare(job){
      comparison = {frames, speeds:before};
      $('algoNotice').textContent = frames.length-1 < at ? '新行程提前抵达，已定位到终点。' : '已按相同交通种子重算。灰虚线显示调参前的车速。';
      if(at >= frames.length-1) job.play=false;
    }});
  };
  return {draw};
})();
