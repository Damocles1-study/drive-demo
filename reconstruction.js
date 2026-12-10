// Perspective monitor in ego coordinates. Only measured tracks enter the object layer.
function drawReconstruction(canvas,s){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  const bg=g.createLinearGradient(0,0,0,h);bg.addColorStop(0,'#1e3530');bg.addColorStop(1,'#111f1c');g.fillStyle=bg;g.fillRect(0,0,w,h);
  const f=Math.min(w*1.23,h*1.44);
  function p(x,z,y=0){
    const forward=x-s.x+16,down=9-y,depth=forward*.92+down*.39;
    if(depth<=.3)return null;
    return [w*.5+(z-Traffic.lane)*f/depth,h*.52+(down*.92-forward*.39)*f/depth];
  }
  function polygon(points,fill,edge){
    if(points.some(v=>!v))return;
    g.beginPath();points.forEach((v,i)=>i?g.lineTo(...v):g.moveTo(...v));g.closePath();g.fillStyle=fill;g.fill();
    if(edge){g.strokeStyle=edge;g.lineWidth=.75;g.stroke()}
  }
  function tile(x1,x2,z1,z2,color){
    x1=Math.max(x1,s.x-13);x2=Math.min(x2,s.x+62);
    if(x1>=x2)return;
    polygon([p(x1,z1),p(x2,z1),p(x2,z2),p(x1,z2)],color);
  }
  function stroke(a,b,c){
    if(!a||!b)return;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.lineWidth=1;g.strokeStyle=c;g.stroke();
  }
  for(let x=Math.floor(s.x-12);x<s.x+62;x+=4)stroke(p(x,-42),p(x,42),'#294039');
  for(let z=-40;z<=40;z+=4)stroke(p(s.x-13,z),p(s.x+62,z),'#294039');
  tile(-100,105,-5.8,5.8,'#344940');tile(-5.8,5.8,-50,50,'#344940');
  for(const k of [-1,1]){
    tile(-100,-5.8,k*5.8,k*5.8+.13,'#839788');tile(5.8,105,k*5.8,k*5.8+.13,'#839788');
    for(let x=12;x<100;x+=6){tile(k*x-1.45,k*x+1.45,-.09,.09,'#9cae96');tile(-.09,.09,k*x-1.45,k*x+1.45,'#9cae96')}
    for(let i=-5;i<=5;i++){tile(k*8-1.1,k*8+1.1,i-.28,i+.28,'#84958a');tile(i-.28,i+.28,k*8-1.1,k*8+1.1,'#84958a')}
  }
  tile(s.x+2,s.x+2+2*s.v,Traffic.lane-.62,Traffic.lane+.62,'#84ad7c');
  const ego={id:'EGO',type:'ego',x:s.x,z:Traffic.lane,l:4.4,w:1.86};
  for(const a of [...s.tracks,ego].sort((a,b)=>b.x-a.x)){
    if(a.x<s.x-10)continue;
    const l=a.l/2,b=a.w/2,y=Traffic.heights[a.type]||1.62;
    const corners=[[-l,-b],[l,-b],[l,b],[-l,b]];
    const base=corners.map(([dx,dz])=>p(a.x+dx,a.z+dz));
    const roof=corners.map(([dx,dz])=>p(a.x+dx,a.z+dz,y));
    const vulnerable=['person','bike'].includes(a.type),isEgo=a.type==='ego';
    const edge=isEgo?'#cdf8ab':vulnerable?'#ffd295':'#acd4de';
    const tone=isEgo?'#779965':vulnerable?'#b08355':'#597d85';
    const side=a.z<Traffic.lane?[2,3]:[0,1];
    polygon([base[side[0]],base[side[1]],roof[side[1]],roof[side[0]]],tone,edge);
    polygon([base[3],base[0],roof[0],roof[3]],tone,edge);
    polygon(roof,isEgo?'#accf96':vulnerable?'#ddb181':'#8aabb1',edge);
    const loc=p(a.x,a.z,y+.6);
    if(loc&&loc[0]>8&&loc[0]<w-8&&loc[1]>12&&loc[1]<h-5){
      g.font='10px sans-serif';g.textAlign='center';g.fillStyle=edge;
      const label=isEgo?'自车':a.id+' '+Traffic.types[a.type];
      g.fillText(label,loc[0],loc[1]);
    }
    if(!isEgo)stroke(p(a.x,a.z,.08),p(a.x+a.vx*.8,a.z+a.vz*.8,.08),edge);
  }
  g.textAlign='left';g.font='10px sans-serif';g.fillStyle='#b6cabb';g.fillText('自车局部重建 · 向前',8,15);
}
function drawImageBoxes(canvas,s){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
  const cell=w/4,k=cell/640,f=320/Math.tan(52*Math.PI/180);
  for(const m of s.observations){
    const i=['前','左','右','后'].indexOf(m.camera),track=s.tracks.find(t=>t.id===m.id);
    const extent=i===0||i===3?track.w:track.l;
    const x=cell*i+m.u*k,ground=h/2+1.55*f*k/m.depth,bh=m.pixels*k,bw=Math.max(3,extent*f*k/m.depth);
    g.save();g.beginPath();g.rect(cell*i,0,cell,h);g.clip();
    g.strokeStyle=['person','bike'].includes(track.type)?'#ffcb8a':'#b5e2f2';
    g.lineWidth=1;g.strokeRect(x-bw/2,ground-bh,bw,bh);
    g.font='9px Menlo,monospace';g.fillStyle=g.strokeStyle;g.fillText(m.id,x-bw/2,ground-bh-2);g.restore();
  }
}
