// Ego-relative reconstruction. The only objects drawn are present in sensor observations.
function drawFusedPerspective(canvas,s){
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
  const g=canvas.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);
  const sky=g.createLinearGradient(0,0,0,h);sky.addColorStop(0,'#223e34');sky.addColorStop(1,'#10231d');g.fillStyle=sky;g.fillRect(0,0,w,h);
  function project(x,z,y=0){
    const ahead=x-s.x+12,down=7-y,depth=ahead*.94+down*.34,f=Math.min(w*1.3,h*1.3);
    return [w*.5+(z-s.z)*f/depth,h*.55+(down*.94-ahead*.34)*f/depth];
  }
  function poly(points,color,edge){
    g.beginPath();points.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p));g.closePath();g.fillStyle=color;g.fill();
    if(edge){g.strokeStyle=edge;g.lineWidth=.8;g.stroke()}
  }
  function tile(x1,x2,z1,z2,c){
    x1=Math.max(s.x-8,x1);x2=Math.min(s.x+100,x2);if(x1>=x2)return;
    poly([project(x1,z1),project(x2,z1),project(x2,z2),project(x1,z2)],c);
  }
  const rw=Journey.width(s.x);tile(s.x-8,s.x+100,-rw,rw,'#364c41');
  tile(s.x-8,s.x+100,-.08,.08,'#aeaa7d');
  for(const sign of [-1,1]){
    tile(s.x-8,s.x+100,sign*rw-.07,sign*rw+.07,'#99afa0');
    for(let z=3.5;z<rw-.5;z+=3.5)for(let x=Math.floor((s.x-8)/7)*7;x<s.x+100;x+=7)tile(x,x+3.3,sign*z-.09,sign*z+.09,'#9dae9e');
  }
  for(let z=-6.5;z<7;z+=.95)tile(80.3,83.7,z-.28,z+.28,'#a8b5a7');
  tile(s.x+2.2,s.x+2.2+s.v*1.5,s.z-.45,s.z+.45,'#7c9f7b');
  const ego={id:'自车',x:s.x,z:s.z,l:4.4,w:1.86,kind:'ego'};
  const labels=[];
  for(const t of [...s.observed,ego].sort((a,b)=>b.x-a.x)){
    if(t.x<s.x-6||t.x>s.x+100)continue;
    const isEgo=t===ego,vulnerable=['ped','officer','bike'].includes(t.kind);
    const height={ped:1.75,officer:1.75,bike:1.6,truck:2.6,post:.66}[t.kind]||1.45;
    const edge=isEgo?'#d0edb3':vulnerable?'#ffd497':'#c2dfe0';
    function prism(dx,z,l,width,y0,y1,roof,side){
      const corners=[[-l/2,-width/2],[l/2,-width/2],[l/2,width/2],[-l/2,width/2]];
      const plane=y=>corners.map(([x,offset])=>project(t.x+dx+x,z+offset,y));
      const lo=plane(y0),hi=plane(y1),face=z<s.z?[2,3]:[0,1];
      poly([lo[face[0]],lo[face[1]],hi[face[1]],hi[face[0]]],side,edge);
      poly([lo[3],lo[0],hi[0],hi[3]],side,edge);poly(hi,roof,edge);
    }
    const veh=t.l>3,body=veh?height*.57:height;
    const roof=isEgo?'#b1d392':vulnerable?'#dbad76':'#97bac2',side=isEgo?'#739268':vulnerable?'#b78a5b':'#577e83';
    prism(0,t.z,t.l,t.w,.03,body,roof,side);
    if(veh)prism(0,t.z,t.l*.56,t.w*.81,body,height,roof,'#496761');
    const loc=project(t.x,t.z,height+.45);labels.push([loc,t.id,edge]);
  }
  for(const [x,z] of s.points){if(x>=s.x-6){const p=project(x,z,.2);g.fillStyle='#f4b773';g.fillRect(p[0],p[1],2,2)}}
  for(const e of s.echo){const a=e.i*Math.PI/6,ox=s.x+2.1*Math.cos(a),oz=s.z+.91*Math.sin(a);
    g.beginPath();g.moveTo(...project(ox,oz,.15));g.lineTo(...project(ox+e.d*Math.cos(a),oz+e.d*Math.sin(a),.15));g.strokeStyle='#c5ec8d';g.lineWidth=2;g.stroke()}
  for(const [p,id,color] of labels){g.font='10px sans-serif';g.fillStyle=color;g.textAlign='center';g.fillText(id,p[0],p[1]-3)}
  g.textAlign='left';g.font='10px sans-serif';g.fillStyle='#c4d5c4';g.fillText('局部立体重建 · 前向 ↑',8,15);
}
