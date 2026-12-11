function makeAtlasWorld(canvas,reuse){
 const T=THREE,N=Network,k=streetKit(T),r=reuse||new T.WebGLRenderer({canvas,antialias:!matchMedia('(pointer:coarse)').matches,powerPreference:'high-performance'});
 r.setPixelRatio(Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1:1.35));const scene=new T.Scene(),fixed=new T.Group();scene.add(fixed);
 const hemi=new T.HemisphereLight(0xffffef,0x9caa95,1.9),sun=new T.DirectionalLight(0xffeac9,2);scene.add(hemi,sun,sun.target);
 sun.castShadow=true;r.shadowMap.enabled=false;r.shadowMap.type=T.PCFShadowMap;Object.assign(sun.shadow.camera,{left:-52,right:52,top:47,bottom:-47,far:160});sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0005;
 function box(x,h,z,l,b,w,col,ang=0){const m=k.box(fixed,x,h,z,l,b,w,col);m.rotation.y=-ang;return m}
 function at(e,d,z,h,l,b,w,col){const p=N.sample(e,d,z);return box(p.x,p.h+h,p.z,l,b,w,col,p.ang)}

 function textSign(str,x,y,z,angle,wide=5){
  const cv=document.createElement('canvas');cv.width=512;cv.height=96;const g=cv.getContext('2d');g.fillStyle='#335a4e';g.fillRect(0,0,512,96);g.fillStyle='#fff6de';g.font='bold 54px sans-serif';g.textAlign='center';g.fillText(str,256,69,490);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(wide,.9),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=-angle-Math.PI/2;fixed.add(m);
 }
 const labels=document.createElement('div');labels.className='partLabels';canvas.parentElement.append(labels);
 const parts=Array.from({length:3},()=>{const el=document.createElement('span');labels.append(el);return el});
 const overlay=document.createElement('div');overlay.className='vehicleBoxes';canvas.parentElement.append(overlay);
 const boxes=Array.from({length:8},()=>{const el=document.createElement('span');const label=document.createElement('button');label.type='button';
   label.onclick=()=>ObservationView.choose(el.dataset.id);el.append(label);overlay.append(el);return el});
 const projected=new T.Vector3();
 function detections(s,eye,w,h){
  overlay.hidden=canvas.dataset.detect!=='on';if(overlay.hidden)return;
  const id=ObservationView.focus(s),used=[];
  const missing=s.motorTracks.filter(t=>t.phase==='predict'&&t.key===id)
    .map(t=>({id:t.key,x:t.px,y:t.y+1,z:t.pz,prediction:t}));
  const points=[...missing,...s.tracks.map(a=>({id:a.trackKey||a.id,x:a.x,y:a.y+1,z:a.pz,actor:a})),...(s.sight?.faces||[]).map(f=>({id:f.id,x:f.x,y:2.4,z:f.z,face:f}))];
  points.sort((a,b)=>Number(b.id===id)-Number(a.id===id)||Number(!!a.face)-Number(!!b.face));
  let n=0;
  for(const q of points){
   if(n>=5||n===boxes.length)break;
   projected.set(q.x,q.y,q.z).project(eye);
   if(projected.z<0||projected.z>=1||Math.abs(projected.x)>.91||Math.abs(projected.y)>.75)continue;
   const range=Math.hypot(q.x-s.p.x,q.z-s.p.z),pixels=h/(2*Math.tan(eye.fov*Math.PI/360)*Math.max(3,range));
   const motor=q.actor&&['car','truck','fire','ambulance'].includes(q.actor.type);
   const bw=q.face?10:Math.max(7,pixels*(motor?2.1:.65)),bh=q.face?10:Math.max(7,pixels*(motor?1.6:1.65));
   const x=(projected.x+1)*w/2,y=(1-projected.y)*h/2;
   if(used.some(p=>Math.abs(p.x-x)<85&&Math.abs(p.y-y)<32))continue;
   used.push({x,y});const el=boxes[n++];el.hidden=false;el.dataset.id=q.id;el.dataset.focus=q.id===id;el.dataset.face=!!q.face;el.dataset.phase=q.prediction?'predict':(s.motorTracks.find(t=>t.key===q.actor?.trackKey)?.phase||'');
   el.style.cssText='left:'+(x-bw/2)+'px;top:'+(y-bh/2)+'px;width:'+bw+'px;height:'+bh+'px';
   el.firstChild.textContent=(q.prediction?q.prediction.key+' 推测位置':q.actor?.trackKey?q.actor.trackKey+' '+(el.dataset.phase==='match'?'重新匹配':q.actor.id):q.face?'立面 '+q.id:q.id)+' '+Math.round(range)+' m';
  }
  for(;n<boxes.length;n++)boxes[n].hidden=true;
 }
 const anchor=new T.Vector3();
 function annotate(s,view,w,h){
  const open=view==='inside',exterior=view==='detail';labels.hidden=!open&&!exterior;if(labels.hidden)return;
  const fusion=s.cfg.sensor==='fusion',electric=s.cfg.power==='ev';
  const data=open?[[.69,1.18,.1,s.mode],[-1.65,.75,0,'融合跟踪 '+s.tracks.length+' 个'],[electric?.05:1.46,electric?.37:.75,0,electric?'电量 '+s.energy.toFixed(0)+'%':'发动机 '+(s.v>0?'驱动':'怠速')]]:
    [[fusion?-.23:.49,fusion?1.92:1.53,0,fusion?'车顶测距':'前向双目'],[.78,1.16,.97,'外后视镜'],[-1.42,.37,.94,'轮端']];
  ego.updateMatrixWorld(true);cam.updateMatrixWorld(true);
  data.forEach(([x,y,z,name],i)=>{
   anchor.set(x,y,z).applyMatrix4(ego.matrixWorld).project(cam);
   const el=parts[i];el.style.left=((anchor.x+1)*.5*w)+'px';el.style.top=((1-anchor.y)*.5*h)+'px';
   el.dataset.n=i;if(el.textContent!==name)el.textContent=name;
  });
 }
 const treeGeo=new T.IcosahedronGeometry(1,1);
 function tree(e,d,z,i){const p=N.sample(e,d,z);box(p.x,1.5,p.z,.25,3,.25,0x7f715e);const m=k.mesh(fixed,treeGeo,i%2?0x79977f:0x91a57c,p.x,3.5,p.z);m.scale.set(1.65,2,1.55)}
 const within=e=>e.pts.some(([x,z])=>Math.abs(x)<1300&&Math.abs(z)<1150);
 if(N.roads.some(within)){
  District.geometry(T,fixed);box(0,-.42,0,2900,.7,2500,0xb7c6ae);
  for(const [i,[x,z]] of ShanghaiData.trees.entries()){
    box(x,1.45,z,.22,2.9,.22,0x6f6652);const m=k.mesh(fixed,treeGeo,i%2?0x789b70:0x698e70,x,3.8,z);m.scale.set(1.65,2,1.65);
  }
 }
 // Online corridors outside the offline survey get continuous road and verge geometry.
 for(const e of N.roads){
   for(let i=1;i<e.pts.length;i++){
     const a=e.pts[i-1],b=e.pts[i],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
     if(Math.abs(x)<1170&&Math.abs(z)<990)continue;
     const len=Math.hypot(b[0]-a[0],b[1]-a[1]),ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
     box(x,-.5,z,len+12,.55,400,0xb6c5ae,ang);box(x,-.085,z,len+2,.16,9,0x56646b,ang);
     box(x,.015,z,len,.025,.12,0xe5c581,ang);
     for(let d=8;d<len;d+=24)tree(e,e.marks[i-1]+d,10,Math.floor(d));
   }
   if(e.len>35){const p=N.sample(e,18,-5.5);textSign(e.name,p.x,2.8,p.z,p.ang)}
 }
 for(const b of SceneSensing.additions){
  box(b.x,b.h/2,b.z,14,b.h,10,0xcfc3ae,b.ang);
  for(let y=2.1;y<b.h-1;y+=3)for(const side of [-1,1]){
    box(b.x-side*Math.sin(b.ang)*5.02,y,b.z+side*Math.cos(b.ang)*5.02,10,.85,.04,0x6a8088,b.ang);
  }
 }
 const heads=StreetLife.signals.map(({p})=>{
   box(p.x,1.7,p.z,.13,3.4,.13,0x626d70);box(p.x,3.8,p.z,.32,1.2,.4,0x253237,p.ang);
   const lights=[0,1,2].map(i=>{const m=new T.Mesh(new T.SphereGeometry(.12,8,6),new T.MeshBasicMaterial());m.position.set(p.x-.19*Math.cos(p.ang),4.16-i*.32,p.z-.19*Math.sin(p.ang));scene.add(m);return m});
   return lights;
 });
 for(const q of StreetLife.signals){
  at(q.edge,q.d,1.65,.067,.28,.02,3.1,0xe9e4d7);
  for(let z=-3.2;z<=3.3;z+=.88)at(q.edge,q.d+3,z,.064,2.4,.018,.45,0xf3f1dc);
 }
 k.batchCity(fixed);fixed.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}});
 const tail=[],blink=[];
 function emitter(parent,x,y,z,color){const m=new T.Mesh(new T.BoxGeometry(.065,.16,.34),new T.MeshBasicMaterial({color}));m.position.set(x,y,z);parent.add(m);return m}
 
 const shade=new T.Mesh(new T.CircleGeometry(1,28),new T.MeshBasicMaterial({color:0x253132,transparent:true,opacity:.24,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));scene.add(shade);
 const shadeRig=new T.Group();scene.add(shadeRig);shadeRig.add(shade);shade.rotation.x=-Math.PI/2;shade.scale.set(2.48,1.21,1);
 const beam=new T.SpotLight(0xffedc6,90,32,.51,.5,1);scene.add(beam,beam.target);
 const rainGeo=new T.BufferGeometry(),rainXYZ=new Float32Array(900);
 rainGeo.setAttribute('position',new T.BufferAttribute(rainXYZ,3));const streaks=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xc3dce3,transparent:true,opacity:.58}));streaks.frustumCulled=false;scene.add(streaks);
 const hood=new T.Group();k.box(hood,1.45,.94,0,1.25,.12,1.77,0xba6039);k.box(hood,.76,.88,0,.65,.24,1.8,0x33443a);scene.add(hood);
 const vehicle=buildVehicle(T,k),ego=vehicle.root,fleet=new Map();scene.add(ego);for(const sign of [-1,1]){tail.push(emitter(ego,-2.24,.77,sign*.60,0x913c2c));blink.push(emitter(ego,-2.25,.76,sign*.84,0x785933))}
 function actor(a){let g;if(['child','officer','ped','bike','ebike'].includes(a.type)){g=k.human(['bike','ebike'].includes(a.type));if(a.type==='child')g.scale.setScalar(.65)}
  else if(['fire','ambulance'].includes(a.type)){
    g=k.car(a.type==='fire'?0xce4738:0xe7ece5,true);
    k.box(g,-.55,1.8,0,4.6,1.68,2.18,a.type==='fire'?0xb44738:0xe7eae3);
    for(const z of [-1,1]){k.box(g,-.6,1.5,z*1.11,4.55,.17,.03,a.type==='fire'?0xe9d5aa:0xb94941);if(a.type==='fire')k.box(g,-.4,2.8,z*.7,4.8,.09,.08,0xb9c3c6)}
    g.userData.flash=k.box(g,1.85,2.16,0,.24,.22,1.36,0x368bcd);
  }else if(['car','truck'].includes(a.type))g=k.car(a.type==='truck'?0x8ca4aa:[0xb3b8a1,0xc4cbd0,0x597d90,0x9f6b56,0x545d65,0xe2ddd1][a.id.charCodeAt(a.id.length-1)%6],a.type==='truck');
  else if(a.type==='cone'){g=new T.Group();k.mesh(g,new T.ConeGeometry(.24,.67,10),0xef833b,0,.34,0);k.box(g,0,.04,0,.5,.08,.5,0x474f50)}
  else {g=new T.Group();if(['dog','cow'].includes(a.type)){const m=a.type==='cow'?1:.42;k.box(g,0,.98*m,0,1.8*m,.84*m,.62*m,0x93775e);k.box(g,.92*m,1.32*m,0,.55*m,.58*m,.52*m,0x82674e);
   for(const x of [-.64,.63])for(const z of [-.21,.21])k.box(g,x*m,.38*m,z*m,.15*m,.75*m,.16*m,0x655846)}
   else k.box(g,0,a.type==='crop'?.05:.4,0,a.type==='crop'?5:1,.1+(a.type==='crate'?.7:0),1.5,a.type==='crop'?0xcba962:0x91826c)}
  const materials=new Map();g.traverse(m=>{if(!m.isMesh||!m.material)return;
    if(!materials.has(m.material))materials.set(m.material,m.material.clone());m.material=materials.get(m.material);
  });g.userData.materials=[...materials.values()];scene.add(g);return g}
 const puddle=k.box(scene,0,0,0,13,.035,5,0x648c94);puddle.visible=false;
 const cam=new T.PerspectiveCamera(51,1,.16,260),L=new T.PerspectiveCamera(75,1.65,.16,120),R=L.clone(),W=240,H=146;
 const rt=()=>new T.WebGLRenderTarget(W,H,{depthBuffer:true,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
 const left=rt(),right=rt();left.depthTexture=new T.DepthTexture(W,H,T.UnsignedShortType);
 const cloud=new T.Scene();cloud.background=new T.Color(0x1d302a);const cc=new T.PerspectiveCamera(57,1,.1,145);
 const u={im:{value:left.texture},other:{value:right.texture},depthTex:{value:left.depthTexture},inv:{value:new T.Matrix4()},cw:{value:new T.Matrix4()},fusion:{value:0},quality:{value:1}};
 const data=new Float32Array(W*H*3);for(let i=0;i<W*H;i++){data[3*i]=(i%W+.5)/W;data[3*i+1]=(Math.floor(i/W)+.5)/H}
 const geo=new T.BufferGeometry();geo.setAttribute('position',new T.BufferAttribute(data,3));
 const material=new T.ShaderMaterial({uniforms:u,vertexShader:`
 uniform sampler2D im,other,depthTex;uniform mat4 inv,cw;uniform float fusion,quality;varying vec3 c;
 float lum(sampler2D tx,vec2 uv){return dot(texture2D(tx,uv).rgb,vec3(.299,.587,.114));}
 void main(){vec2 uv=position.xy,px=vec2(1./240.,1./146.);vec3 color=texture2D(im,uv).rgb;
 float best=100.,disp=0.,second=100.;for(int j=1;j<=23;j++){float err=0.;vec2 off=vec2(float(j)*px.x,0.);
 for(int a=-1;a<=1;a++){vec2 p=uv+vec2(float(a)*px.x,0.);err+=abs(lum(im,p)-lum(other,p-off));p.y+=px.y;err+=abs(lum(im,p)-lum(other,p-off));}
 if(err<best){second=best;best=err;disp=float(j);}else second=min(second,err);}
 vec4 ray=inv*vec4(uv*2.-1.,1.,1.);ray/=ray.w;
 float d=95.13*.5/max(disp,1.);bool valid=best<.32*quality&&second-best>.006/quality&&uv.x>disp/240.;
 bool laser=fusion>.5&&mod(floor(uv.y*146.),4.)<1.;
 if(laser){float z=texture2D(depthTex,uv).r;vec4 hit=inv*vec4(uv*2.-1.,z*2.-1.,1.);d=-hit.z/hit.w;valid=d<80.;}
 vec4 wp=cw*vec4(ray.xyz*(-d/ray.z),1.);gl_Position=projectionMatrix*viewMatrix*wp;
 if(!valid||d>95.)gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=laser?2.9:3.;c=laser?mix(color,vec3(.38,.82,.75),.62):color;
 }`,fragmentShader:'varying vec3 c;void main(){gl_FragColor=vec4(c,1.);\n#include <colorspace_fragment>\n}'});
 const points=new T.Points(geo,material);points.frustumCulled=false;cloud.add(points);
 const outline=new T.EdgesGeometry(new T.BoxGeometry(1,1,1)), semantic=[];
 const outlineMat=new T.LineBasicMaterial({color:0x74edd7});
 for(let i=0;i<24;i++){const m=new T.LineSegments(outline,outlineMat);m.visible=false;cloud.add(m);semantic.push(m)}
 const pathXYZ=new Float32Array(48*3),pathGeo=new T.BufferGeometry();
 pathGeo.setAttribute('position',new T.BufferAttribute(pathXYZ,3));const planned=new T.Line(pathGeo,new T.LineBasicMaterial({color:0x55bbff}));planned.frustumCulled=false;cloud.add(planned);
 const returns=new Float32Array(33*6),wallLines=new T.BufferGeometry();
 wallLines.setAttribute('position',new T.BufferAttribute(returns,3));
 const facadeReturns=new T.LineSegments(wallLines,new T.LineBasicMaterial({color:0x76b5d5}));facadeReturns.frustumCulled=false;cloud.add(facadeReturns);
 const cueXYZ=new Float32Array(33*6),cueGeo=new T.BufferGeometry();
 cueGeo.setAttribute('position',new T.BufferAttribute(cueXYZ,3));
 const cue=new T.LineSegments(cueGeo,new T.LineBasicMaterial({color:0xf7a465}));cue.frustumCulled=false;scene.add(cue);
 const focusMaterial=new T.LineBasicMaterial({color:0xf7a465});
 function focusCue(s){
   const id=ObservationView.focus(s),rays=s.sight?.rays||[];let n=0;
   for(let i=1;i<rays.length;i++){
     const a=rays[i-1],b=rays[i];
     if(a.id!==id||b.id!==id||!SceneSensing.catalog.has(id)||Math.abs(a.distance-b.distance)>5)continue;
     const o=s.sight.origin;
     cueXYZ.set([a.x+(o.x-a.x)*.003,1.5,a.z+(o.z-a.z)*.003,b.x+(o.x-b.x)*.003,1.5,b.z+(o.z-b.z)*.003],6*n++);
   }
   const a=s.tracks.find(q=>(q.trackKey||q.id)===id);
   if(a&&Number.isFinite(a.vx))cueXYZ.set([a.x,.18,a.pz,a.x+2*a.vx,.18,a.pz+2*a.vz],6*n++);
   cueGeo.setDrawRange(0,n*2);cueGeo.attributes.position.needsUpdate=true;
   cue.visible=canvas.dataset.detect==='on'&&n>0;
 }
 const grid=new T.GridHelper(140,35,0x587365,0x314a40);cloud.add(grid);
 let orbit=.32,drag;canvas.onpointerdown=e=>{drag=[e.clientX,orbit];canvas.setPointerCapture(e.pointerId)};canvas.onpointerup=canvas.onpointercancel=()=>drag=null;canvas.onpointermove=e=>{if(drag){orbit=drag[1]+(e.clientX-drag[0])*.011;canvas.dispatchEvent(new Event('orbit'))}};
 const flat=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const cameraImage=new T.ShaderMaterial({uniforms:{tex:{value:left.texture},glare:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tex;uniform float glare;void main(){vec3 col=texture2D(tex,v).rgb;col=mix(col,vec3(1.,.88,.65),glare*.8*exp(-3.*distance(v,vec2(.62,.64))));gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`});flat.add(new T.Mesh(new T.PlaneGeometry(2,2),cameraImage));
 const mirrors=[-1,0,1].map(side=>({side,rt:new T.WebGLRenderTarget(128,72),eye:new T.PerspectiveCamera(62,128/72,.12,120)}));
 const mirrorScene=new T.Scene(),mirrorMat=new T.MeshBasicMaterial();
 const mirrorScreen=new T.Mesh(new T.PlaneGeometry(2,2),mirrorMat);mirrorScreen.geometry.attributes.uv.array.set([1,1,0,1,1,0,0,0]);mirrorScene.add(mirrorScreen);
 let mirrorTime=-Infinity,mirrorIndex=0;
 function draw(s,view,perception){
  const width=canvas.clientWidth,height=canvas.clientHeight;const size=r.getSize(new T.Vector2());if(size.x!==width||size.y!==height)r.setSize(width,height,false);
  const p=s.p,an=p.ang,dx=Math.cos(an),dz=Math.sin(an),wet=['storm','drizzle'].includes(s.cfg.weather),night=s.cfg.weather==='night'||s.cfg.period==='late',fog=s.cfg.weather==='fog';
  const bg=night?0x354553:fog?0xc7c9bf:wet?0x9db0b5:s.cfg.weather==='glare'?0xf3dbb5:0xcdddd8;
  if(!scene.background){scene.background=new T.Color();scene.fog=new T.Fog(bg,58,230)}scene.background.setHex(bg);scene.fog.color.setHex(bg);scene.fog.near=fog?6:wet?21:58;scene.fog.far=fog?49:wet?105:230;
  sun.intensity=night?.35:wet?.8:s.cfg.weather==='glare'?3.7:2;hemi.intensity=night?.64:1.65;
  sun.position.set(p.x+24,p.h+48,p.z+30);sun.target.position.set(p.x,p.h,p.z);

  vehicle.update(s,view==='inside');ego.position.set(p.x,p.h,p.z);ego.rotation.order='YXZ';ego.rotation.y=-an;ego.rotation.z=s.pitch||0;ego.scale.set(1,s.cfg.body==='suv'?1.24:1,s.cfg.body==='suv'?1.08:1);
  shadeRig.position.set(p.x,p.h+.065,p.z);shadeRig.rotation.order='YXZ';shadeRig.rotation.y=-an;shadeRig.rotation.z=s.pitch||0;
  tail.forEach(m=>m.material.color.setHex(s.brake||s.gear==='P'?0xff4530:0x963e31));
  blink.forEach((m,i)=>m.material.color.setHex((s.lamp==='危险警示灯'||s.lamp===(i?'右转向灯':'左转向灯'))&&Math.floor(s.t*2)%2===0?0xffbb34:0x86592e));
  beam.visible=!!s.light;beam.position.set(p.x+dx*1.9,p.h+.8,p.z+dz*1.9);beam.target.position.set(p.x+dx*17,p.h,p.z+dz*17);
  streaks.visible=wet;
  if(wet){for(let i=0;i<150;i++){const x=p.x+(i*43)%37-18,z=p.z+(i*29)%39-19,y=p.h+14-(s.t*11+i*.71)%14;rainXYZ.set([x,y,z,x+.07,y-(s.cfg.weather==='storm'?.68:.29),z+.06],i*6)}rainGeo.attributes.position.needsUpdate=true}
  hood.position.copy(ego.position);hood.rotation.order='YXZ';hood.rotation.y=-an;hood.rotation.z=s.pitch||0;hood.visible=false;
  for(const m of fleet.values())m.visible=false;
  for(const a of s.actors){if(!fleet.has(a.id))fleet.set(a.id,actor(a));const m=fleet.get(a.id);m.visible=true;const alpha=a.opacity??1;
   if(m.userData.alpha!==alpha){for(const mat of m.userData.materials){const translucent=alpha<.999;
     if(mat.transparent!==translucent){mat.transparent=translucent;mat.depthWrite=!translucent;mat.needsUpdate=true}mat.opacity=alpha}m.userData.alpha=alpha}
   m.position.set(a.x,a.y,a.pz);m.rotation.y=-a.ang;if(m.userData.flash)m.userData.flash.visible=Math.floor(s.t*6)%2===0;if(m.userData.legs)m.userData.legs.forEach((leg,i)=>leg.rotation.z=(i?1:-1)*.25*Math.sin(s.t*(4+Math.abs(a.speed||0)*.5)+a.id.charCodeAt(a.id.length-1)))}
  heads.forEach((head,i)=>{const q=StreetLife.signals[i],color=StreetLife.phase(s.t,q.offset).color;head.forEach((lamp,j)=>lamp.material.color.setHex(color===['红','黄','绿'][j]?[0xff4940,0xffbb32,0x42ed99][j]:0x384548))});
  puddle.visible=s.surface.includes('积水');if(puddle.visible){const spot=N.sample(N.byId[s.id],N.byId[s.id].len*(s.id==='tidal'?.51:.61));puddle.position.set(spot.x,spot.h+.08,spot.z);puddle.rotation.y=-spot.ang}
  const split=perception?Math.floor(width*.63):width;
  r.setScissorTest(false);ego.visible=false;cue.visible=false;
  for(const [cam,target,lat] of [[L,left,-.25],[R,right,.25]]){
   if(!perception&&(view!=='camera'||target===right))continue;
   cam.position.set(p.x+dx*.8-dz*lat,p.h+1.6,p.z+dz*.8+dx*lat);cam.lookAt(cam.position.x+dx*24,p.h+.95,cam.position.z+dz*24);cam.updateMatrixWorld();r.setRenderTarget(target);r.render(scene,cam)
  }
  r.setRenderTarget(null);r.setScissorTest(true);r.setViewport(0,0,split,height);r.setScissor(0,0,split,height);
  ego.visible=['chase','detail','inside','driver'].includes(view);vehicle.update(s,view==='inside'||view==='driver',view==='driver');hood.visible=view==='driver';cam.aspect=split/height;cam.fov=view==='driver'?67:52;cam.updateProjectionMatrix();
  if(view==='camera'){cameraImage.uniforms.glare.value=s.cfg.weather==='glare'?1:0;r.render(flat,ortho)}
  else{focusCue(s);if(view==='driver')cam.position.set(p.x+dx*.2+dz*.33,p.h+1.34,p.z+dz*.2-dx*.33);else {const close=view==='detail'||view==='inside',dist=close?5.4:11.5,angle=an+orbit+(close?.73:0);cam.position.set(p.x-dist*Math.cos(angle),p.h+(view==='inside'?3.8:close?2.1:5.1),p.z-dist*Math.sin(angle))}const aim=view==='driver'?32:view==='chase'?4.2:0;const yaw=view==='driver'&&canvas.dataset.look==='right'?1.38:0;cam.lookAt(p.x+Math.cos(an+yaw)*aim,p.h+(aim?1.05:.88)+(view==='driver'?aim*Math.sin(s.pitch||0):0),p.z+Math.sin(an+yaw)*aim);r.render(scene,cam)}
  annotate(s,view,split,height);detections(s,view==='camera'?L:cam,split,height);
  if(perception){const w=width-split;r.setScissor(split,0,w,height);r.setViewport(split,0,w,height);
   let hitCount=0;
   for(const hit of s.sight?.rays||[])if(SceneSensing.catalog.has(hit.id)){
     returns.set([hit.x,.1,hit.z,hit.x,1.5,hit.z],hitCount*6);hitCount++;
   }
   wallLines.setDrawRange(0,hitCount*2);wallLines.attributes.position.needsUpdate=true;
   semantic.forEach((m,i)=>{const a=s.tracks[i];m.visible=!!a;if(!a)return;
    m.material=(a.trackKey||a.id)===ObservationView.focus(s)?focusMaterial:outlineMat;
    const motor=['car','truck','ambulance','fire'].includes(a.type),h=motor?1.65:1.72;
    m.scale.set(motor?4.6:.8,h,motor?1.94:.68);m.position.set(a.x,a.y+h/2,a.pz);m.rotation.y=-a.ang;
   });
   let road=0,d=s.d;for(let i=0;i<48;i++,d+=1.2){
    let e=N.byId[s.path[road]]||N.byId[s.id];while(d>e.len&&road<s.path.length-1){d-=e.len;e=N.byId[s.path[++road]]}
    const q=N.sample(e,d,Trip.lane(e));pathXYZ.set([q.x,q.h+.12,q.z],i*3);
   }
   pathGeo.attributes.position.needsUpdate=true;
   u.inv.value.copy(L.projectionMatrixInverse);u.cw.value.copy(L.matrixWorld);u.fusion.value=s.cfg.sensor==='fusion'?1:0;u.quality.value=s.viewRange<35?.45:1;
   cc.aspect=w/height;cc.updateProjectionMatrix();cc.position.set(p.x-dx*9+dz*4,p.h+5,p.z-dz*9-dx*4);cc.lookAt(p.x+dx*16,p.h,p.z+dz*16);grid.position.set(p.x,p.h-.1,p.z);r.render(cloud,cc)}
  cue.visible=false;
  if(view==='driver'){
   const now=performance.now(),refresh=now-mirrorTime>55,initial=mirrorTime===-Infinity;ego.visible=false;
   hood.visible=false;
   for(const {side,rt,eye} of mirrors){
    if(initial||refresh&&side===mirrorIndex-1){
     r.setScissorTest(false);r.setRenderTarget(rt);
     eye.position.set(p.x-dz*side*1.03,p.h+1.19,p.z+dx*side*1.03);
     eye.lookAt(eye.position.x-20*dx-side*dz*3,p.h+.9,eye.position.z-20*dz+side*dx*3);
     r.render(scene,eye);r.setRenderTarget(null);r.setScissorTest(true);
    }
    const w=Math.round(split*(side===0?.17:.14)),h=Math.round(w*(side===0?.32:.52)),x=side===0?split*.52:side<0?3:split-w-3,y=Math.round(height*(side===0?.77:.33));
    r.setScissor(x,y,w,h);r.setViewport(x,y,w,h);mirrorMat.map=rt.texture;r.render(mirrorScene,ortho);
   }
   if(refresh){mirrorTime=now;mirrorIndex=(mirrorIndex+1)%3}
  }
  r.setScissorTest(false);
 }
 return {draw,renderer:r,dispose(){
  labels.remove();overlay.remove();focusMaterial.dispose();outlineMat.dispose();
  const resources=new Set();
  for(const graph of [scene,cloud,flat,mirrorScene])graph.traverse(m=>{
    if(m.geometry)resources.add(m.geometry);
    if(m.material){resources.add(m.material);if(m.material.map)resources.add(m.material.map)}
    if(m.isInstancedMesh)m.dispose();
  });
  for(const resource of resources)resource.dispose();
  for(const target of [left,right,...mirrors.map(m=>m.rt)])target.dispose();
 },quality(ratio){r.setPixelRatio(ratio)}};
}
