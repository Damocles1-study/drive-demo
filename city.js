// One WebGL scene and five cameras. The strip renders from actual camera poses.
function makeCity(canvas) {
  const T=THREE, renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.65));
  const world=new T.Scene(), fixed=new T.Group();world.add(fixed);
  world.background=new T.Color(0xd4dfdc);
  const sky=new T.HemisphereLight(0xfff5da,0x89978d,2.0),sun=new T.DirectionalLight(0xfff1cf,2.1);
  sun.position.set(-35,60,25);world.add(sky,sun);
  const {box,cyl,mesh,mat,car,human,batch}=streetKit(T);
  function plaque(g,str,x,y,z,width,height,bg,fg,angle=0){
    const c=document.createElement('canvas');c.width=640;c.height=128;
    const ctx=c.getContext('2d');ctx.fillStyle=bg;ctx.fillRect(0,0,640,128);
    ctx.fillStyle=fg;ctx.textAlign='center';ctx.textBaseline='middle';ctx.font='bold 62px sans-serif';ctx.fillText(str,320,66,615);
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
    const m=new T.Mesh(new T.PlaneGeometry(width,height),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));
    m.position.set(x,y,z);m.rotation.y=angle;g.add(m);
  }
  box(fixed,0,-.45,0,300,.65,190,0xbac4ae);
  box(fixed,0,-.08,0,210,.15,11.6,0x505958);
  box(fixed,0,-.06,0,11.6,.15,134,0x505958);
  for(const k of [-1,1]){
    for(const side of [-1,1]){
      box(fixed,k*54,.1,side*7.8,88,.22,4,0xcfcabb);
      box(fixed,side*7.8,.1,k*33,4,.22,47,0xcfcabb);
    }
    for(let x=12;x<99;x+=6){box(fixed,k*x,.025,0,2.9,.02,.12,0xe4c777)}
    for(let z=12;z<63;z+=6){box(fixed,0,.028,k*z,.12,.02,2.9,0xe4c777)}
    for(let i=-5;i<=5;i++) {
      box(fixed,k*8,.032,i,2.3,.018,.56,0xe9e7d7);
      box(fixed,i,.034,k*8,.56,.018,2.3,0xe9e7d7);
    }
    box(fixed,k*11.5,.032,-k*2.8,.36,.02,5.2,0xf5edda);
    box(fixed,k*2.8,.035,k*11.5,5.2,.02,.36,0xf5edda);
    for(let a=13;a<95;a+=6){
      box(fixed,k*a,.025,5.65,5.9,.02,.12,0xe4ce95);
      box(fixed,k*a,.025,-5.65,5.9,.02,.12,0xe4ce95);
    }
  }
  const buildings=Traffic.buildings;
  const walls=[0xd3b89c,0xd2cbbb,0xb6c7bd,0xc3b1a2],signs=['南岸书店','修理工坊','云桥公寓','街角邮局','春禾商店','东港仓库'];
  buildings.forEach(([x,z,l,w,h],i)=>{
    const face=z-Math.sign(z)*w/2,front=-Math.sign(z);
    box(fixed,x,h/2,z,l,h,w,walls[i%4]);
    box(fixed,x,h+.18,z,l+.45,.38,w+.45,0xe7e3cf);
    box(fixed,x+2,h+.65,z,2.4,1.1,2.5,0xa3a79c);
    for(let floor=3.6;floor<h-1;floor+=3.15){
      for(let dx=-l/2+1.7;dx<l/2-1;dx+=2.7){
        box(fixed,x+dx,floor,face+front*.05,1.6,1.55,.11,0x506c70);
        box(fixed,x+dx,floor-.82,face+front*.16,1.95,.12,.37,0xe4dbca);
      }
      for(let dz=-w/2+1.8;dz<w/2-1;dz+=3)box(fixed,x-l/2-.04,floor,z+dz,.1,1.5,1.65,0x64787a);
    }
    for(let dx=-l/2+2;dx<l/2-1;dx+=3.2)box(fixed,x+dx,1.12,face+front*.06,2.65,2.1,.14,0x526765);
    const awning=i%3===0?0xa6523d:i%3===1?0x59746b:0xb78c4d;
    box(fixed,x,2.6,face+front*.7,l-.5,.22,1.55,awning);
    plaque(fixed,signs[i%6],x,3.02,face+front*.16,6,.82,'#e4dfca','#35443e',front===1?0:Math.PI);
  });
  const crown=new T.IcosahedronGeometry(1,0);
  function tree(x,z,i){
    box(fixed,x,.225,z,2.1,.15,2.1,0x929a84);cyl(fixed,x,1.28,z,.14,2.5,0x79684f);
    const m=mesh(fixed,crown,i%2?0x829778:0x819d85,x,3.2,z);m.scale.set(1.5,1.9,1.4);m.rotation.y=i;
    const n=mesh(fixed,crown,0x98ad88,x+.5,4,z+.15);n.scale.set(1.15,1.35,1.1);
  }
  for(let i=0;i<12;i++){const x=-69+i*12;if(Math.abs(x)>11){tree(x,-8.45,i);if(x!==-9)tree(x+2,9.2,i+1)}}
  for(const x of [-55,-24,16,47])for(const k of [-1,1]){
    cyl(fixed,x,3.15,k*7,.1,6.3,0x656f68);box(fixed,x,6.25,k*6.1,.16,.16,1.8,0x6f7770);
    box(fixed,x,6.22,k*5.18,.7,.16,.55,0xe9dfc1);
  }
  // Bus shelter and tactile paving on the approach pavement.
  for(const x of [-20,-16])box(fixed,x,1.5,8.6,.13,2.65,.13,0x637a77);
  box(fixed,-18,2.92,8,5.5,.22,2.25,0x647c79);box(fixed,-18,.75,8.4,3.4,.22,.65,0xb29169);
  for(const z of [-6.8,6.8])for(const x of [-8,8])box(fixed,x,.23,z,2.5,.05,.8,0xcfac64);
  const signals=[];
  function light(x,z,rot,side){
    const grp=new T.Group();grp.position.set(x,0,z);grp.rotation.y=rot;world.add(grp);
    cyl(grp,0,2.2,0,.1,4.4,0x61736b);
    box(grp,0,4.35,0,.46,1.3,.32,0x303c39);
    const bulbs=[0,1,2].map(i=>{const m=new T.Mesh(new T.SphereGeometry(.145,10,8),new T.MeshBasicMaterial());m.position.set(0,4.75-i*.4,.17);grp.add(m);return m});
    signals.push({bulbs,side});
  }
  light(6.2,5.45,-Math.PI/2,'ego');light(-6.2,-5.45,Math.PI/2,'ego');
  light(-5.45,6.2,Math.PI,'cross');light(5.45,-6.2,0,'cross');
  const ego=car(0xc96832);world.add(ego);
  const objects=[human(false),human(true),car(0x64858c),car(0xdec698),car(0x96a695),car(0x829fa6,true)];
  objects.forEach(m=>world.add(m));
  // Batch fixed primitives by material and geometry to keep the surround views affordable.
  batch(fixed);[ego,...objects].forEach(batch);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;
  renderer.shadowMap.autoUpdate=false;sun.castShadow=true;
  Object.assign(sun.shadow.camera,{left:-60,right:60,top:50,bottom:-49,near:1,far:165});
  sun.shadow.mapSize.set(2048,2048);sun.shadow.bias=-.0004;sun.shadow.normalBias=.05;
  world.traverse(o=>{if(o.isMesh){o.receiveShadow=true;o.castShadow=true}});
  const cabin=new T.Group();world.add(cabin);
  box(cabin,1.45,.91,0,1.35,.16,1.84,0xc96832);
  box(cabin,.99,.99,0,.7,.18,1.91,0x303c3a);
  const steering=mesh(cabin,new T.TorusGeometry(.205,.028,8,32),0x27342e,.85,1.12,-.31);
  steering.rotation.y=Math.PI/2;box(cabin,.85,1.1,-.31,.05,.06,.35,0x40514a);
  // Contact shadows anchor the miniatures to the roadway.
  const shades=[ego,...objects].map((o,i)=>{
    const m=new T.Mesh(new T.CircleGeometry(1,24),new T.MeshBasicMaterial({color:0x303f3c,transparent:true,opacity:.30,depthWrite:false}));
    m.rotation.x=-Math.PI/2;world.add(m);m.scale.set(i===1?.48:i===2?1.1:i===6?3.7:2.7,i===1?.34:i===2?.5:1.19,1);return m;
  });
  const rainPositions=new Float32Array(2*3*370);
  const rainG=new T.BufferGeometry();rainG.setAttribute('position',new T.BufferAttribute(rainPositions,3));
  const rainLines=new T.LineSegments(rainG,new T.LineBasicMaterial({color:0xcbd8de,transparent:true,opacity:.64}));rainLines.frustumCulled=false;world.add(rainLines);
  const cam=new T.PerspectiveCamera(49,1,.15,280),feed=new T.PerspectiveCamera(64,1,.15,190);
  let angle=.20,zoom=1,drag=null;
  canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,angle};canvas.setPointerCapture(e.pointerId)});
  canvas.addEventListener('pointermove',e=>{if(drag){angle=drag.angle+(e.clientX-drag.x)*.009;canvas.dispatchEvent(new Event('citychange'))}});
  canvas.addEventListener('pointerup',()=>drag=null);canvas.addEventListener('pointercancel',()=>drag=null);
  canvas.addEventListener('wheel',e=>{if(!e.ctrlKey&&!canvas.matches(':focus'))return;e.preventDefault();zoom=Math.max(.65,Math.min(1.8,zoom+e.deltaY*.001));canvas.dispatchEvent(new Event('citychange'))},{passive:false});
  function draw(s,view){
    const width=canvas.clientWidth,height=canvas.clientHeight,strip=Math.max(55,Math.min(91,width*.12));
    if(!width||!height)return;
    const size=renderer.getSize(new T.Vector2());if(size.x!==width||size.y!==height)renderer.setSize(width,height,false);
    const wet=s.condition==='rain',fog=s.condition==='fog';
    const bg=wet?0x9eafb4:fog?0xd4d9d2:0xcfdcd8;
    world.background.setHex(bg);world.fog=new T.Fog(bg,fog?9:wet?28:50,fog?48:wet?95:158);
    sun.intensity=wet?1.0:2.1;
    ego.position.set(s.x,0,Traffic.lane);
    s.actors.forEach((a,i)=>{
      const m=objects[i];m.position.set(a.x,0,a.z);
      m.rotation.y=i===0?Math.PI/2:i===1?-Math.PI/2:i===2?-Math.PI/2:i===3?Math.PI/2:i===4?Math.PI:0;
      m.userData.legs?.forEach((leg,k)=>leg.rotation.z=Math.abs(a.vz)>.1?Math.sin(s.t*7+k*Math.PI)*.43:0);
    });
    [ego,...objects].forEach((o,i)=>{const m=shades[i];m.position.set(o.position.x,.048,o.position.z);m.rotation.z=o.rotation.y});
    signals.forEach(sig=>{const key=sig.side==='ego'?Traffic.signal(s):Traffic.crossGreen(s)?'green':'red';
      sig.bulbs.forEach((m,i)=>m.material.color.setHex(['red','amber','green'][i]===key?[0xff503f,0xffba42,0x40ec9a][i]:0x38433e))});
    rainLines.visible=wet;
    if(wet){for(let i=0;i<370;i++){
      const x=s.x+((i*43)%73)-35,z=(i*31)%47-23,y=18-((i*.71+s.t*12)%18);
      rainPositions.set([x,y,z,x+.12,y-.7,z+.04],i*6);
    }rainG.attributes.position.needsUpdate=true}
    renderer.setScissorTest(true);
    function drawPort(camera,x,y,w,h){
      renderer.setViewport(x,y,w,h);renderer.setScissor(x,y,w,h);
      camera.aspect=w/h;camera.updateProjectionMatrix();renderer.render(world,camera);
    }
    cam.up.set(0,1,0);ego.visible=view!=='driver';cabin.visible=view==='driver';cabin.position.copy(ego.position);renderer.shadowMap.needsUpdate=true;
    if(view==='driver'){
      cam.position.set(s.x+.45,1.44,Traffic.lane-.31);cam.lookAt(s.x+31,1.2,Traffic.lane-.31);cam.fov=69;
    }else if(view==='map'){
      cam.position.set(s.x+8,44,Traffic.lane+.02);cam.up.set(1,0,0);cam.lookAt(s.x+8,0,Traffic.lane);cam.fov=56;
    }else{
      const d=18*zoom;
      cam.position.set(s.x-Math.cos(angle)*d,8.5*zoom,Traffic.lane+Math.sin(angle)*d);
      cam.lookAt(s.x+6,1,Traffic.lane);cam.fov=49;
    }
    drawPort(cam,0,strip,width,height-strip);
    ego.visible=false;cabin.visible=false;
    for(const [i,idx] of [0,3,1,2].entries()){
      const a=Traffic.sensors[idx].angle;
      feed.position.set(s.x+Math.cos(a)*.65,1.55,Traffic.lane+Math.sin(a)*.55);
      feed.lookAt(feed.position.x+Math.cos(a)*20,1.55,feed.position.z+Math.sin(a)*20);
      const left=Math.floor(i*width/4),right=Math.floor((i+1)*width/4);
      // Match the observation model's horizontal field of view.
      feed.fov=2*Math.atan(Math.tan(52*Math.PI/180)*strip/(right-left))*180/Math.PI;
      drawPort(feed,left,0,right-left,strip);
    }
    ego.visible=true;renderer.setScissorTest(false);
  }
  return {draw};
}
