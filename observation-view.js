// One selection follows the observation ID across map, cockpit and teaching figures.
const ObservationView=(()=>{
  let selected='',lastOptions='';
  const select=document.getElementById('inspectObject');
  function focus(s){
    if(selected)return selected;
    const risk=s.motorTracks.find(t=>t.phase==='predict'&&t.cap!==null&&s.reason?.includes(t.key))||s.motorTracks.find(t=>t.phase==='match');
    if(risk)return risk.key;
    const nearest=s.tracks.find(t=>s.reason?.includes(t.id))||s.tracks[0];
    return (s.mode==='建筑盲区预减速'&&s.sight?.corner?.id)||nearest?.trackKey||nearest?.id||s.sight?.faces[0]?.id||'';
  }
  function name(id){
    const b=SceneSensing.catalog.get(id);return b?b.name+' · '+id:id;
  }
  function choose(id){
    const observed=frames[playback.tick]?.tracks.find(t=>t.id===id);
    selected=observed?.trackKey||id;lastOptions='';pause();draw();
  }
  select.onchange=()=>choose(select.value);
  document.addEventListener('tripbuild',()=>{selected='';lastOptions=''});
  document.getElementById('inspectMoment').onclick=()=>{
    const match=f=>f.rules.some(r=>r.action==='建筑盲区预减速')&&f.sight?.corner;
    let i=frameIndex().findIndex((f,i)=>i>playback.tick&&match(f));if(i<0)i=frameIndex().findIndex(match);
    if(i>=0){selected=frames[i].sight.corner.id;jump(i)}
    else{pause();draw();document.getElementById('inspectDetail').textContent='本段没有触发建筑盲区预减速。'}
  };
  function update(s){
    const faces=s.sight?.faces||[],ids=[...new Set([...faces.map(f=>f.id),...s.tracks.filter(a=>!a.trackKey).map(a=>a.id),...s.motorTracks.map(t=>t.key),...(selected?[selected]:[])])];
    const signature=JSON.stringify([ids,s.motorTracks.map(t=>t.label)]);
    if(signature!==lastOptions){
      select.replaceChildren(new Option('自动关注',''),...ids.map(id=>new Option(s.motorTracks.some(t=>t.key===id)?id+' · '+s.motorTracks.find(t=>t.key===id).label:name(id),id)));
      select.value=selected;lastOptions=signature;
    }
    const id=focus(s),b=SceneSensing.catalog.get(id),face=faces.find(f=>f.id===id),track=s.tracks.find(a=>(a.trackKey||a.id)===id);
    let detail='随时间轴查看立面回波、交通目标与本帧决策。';
    const motor=s.motorTracks.find(t=>t.key===id);
    if(motor)detail=TrackingView.describe(motor,s);
    else if(face){
      const hits=s.sight.rays.filter(r=>r.id===id).length;
      detail='最近立面 '+face.distance.toFixed(1)+' m · '+hits+' 条视线在此终止。'+(s.sight.corner?.id===id&&s.rules.some(r=>r.action==='建筑盲区预减速')?'路口盲区已进入候选限速。':'轮廓来自地图或场景模型，蓝色标记表示本帧命中。');
    }else if(track){
      const range=Math.hypot(track.x-s.p.x,track.pz-s.p.z);
      detail=track.source+' · 距车 '+range.toFixed(1)+' m · '+(Number.isFinite(track.vx)?'估计速度 '+(Math.hypot(track.vx,track.vz)*3.6).toFixed(1)+' km/h，箭头外推 2 秒。':'等待下一帧估计运动。');
      const linked=s.rules.find(r=>r.cause.includes(track.id));
      if(linked)detail+=' '+linked.action+'上限 '+(linked.v*3.6).toFixed(1)+' km/h。';
    }else if(selected)detail=/^T[0-9]+$/.test(selected)?'当前帧没有这条轨迹。失测超过五秒后结束跟踪，之后的观测重新编号。':'当前帧没有观测到此对象。';
    document.getElementById('inspectTitle').textContent=motor?motor.key+' · '+motor.label:id?name(id):'等待目标进入视域';
    document.getElementById('inspectDetail').textContent=detail;
  }
  function paint(g,s,pt){
    const sight=s.sight;if(!sight)return;
    const id=focus(s),o=pt(sight.origin.x,sight.origin.z);
    g.save();
    g.beginPath();g.moveTo(...o);for(const r of sight.rays)g.lineTo(...pt(r.x,r.z));g.closePath();
    g.fillStyle='rgba(61,118,155,.14)';g.fill();
    for(const face of sight.faces){
      const b=SceneSensing.catalog.get(face.id);if(!b)continue;
      g.beginPath();
      for(const ring of b.rings){ring.forEach(([x,z],i)=>i?g.lineTo(...pt(x,z)):g.moveTo(...pt(x,z)));g.closePath()}
      g.fillStyle=face.id===id?'rgba(181,88,32,.22)':'rgba(124,106,85,.14)';g.fill('evenodd');
      g.strokeStyle=face.id===id?'#b45725':'#8b8174';g.lineWidth=face.id===id?1.8:.8;g.stroke();
    }
    for(const r of sight.rays){
      if(!r.id)continue;
      const [x,y]=pt(r.x,r.z);g.fillStyle=r.id===id?'#bb5a25':'#31668a';g.fillRect(x-1.5,y-1.5,3,3);
    }
    const face=sight.faces.find(f=>f.id===id),target=s.tracks.find(t=>(t.trackKey||t.id)===id);
    const pos=face||target;if(pos){
      const [x,y]=pt(pos.x,face?pos.z:pos.pz);g.beginPath();g.moveTo(...o);g.lineTo(x,y);g.setLineDash([4,4]);g.strokeStyle='#a65026';g.lineWidth=1.3;g.stroke();g.setLineDash([]);
      g.beginPath();g.arc(x,y,6,0,Math.PI*2);g.stroke();
    }
    if(target&&!target.trackKey&&Number.isFinite(target.vx)){
      const [x,y]=pt(target.x,target.pz),[x2,y2]=pt(target.x+2*target.vx,target.pz+2*target.vz);g.beginPath();g.moveTo(x,y);g.lineTo(x2,y2);g.stroke();
    }
    const vehicle=s.motorTracks.find(t=>t.key===id);
    if(vehicle)TrackingView.paint(g,vehicle,pt);
    g.restore();
  }
  return {paint,update,focus,choose,name};
})();
