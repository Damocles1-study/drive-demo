function makeAtlasWorld(canvas,reuse,onTerrainLoad){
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
  const id=ObservationView.focus(s),used=[],captions=[];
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
   // Shift the caption inside its own view without moving the detection box.
   el.firstChild.textContent=(q.prediction?q.prediction.key+' 推测位置':q.actor?.trackKey?q.actor.trackKey+' '+(el.dataset.phase==='match'?'重新匹配':q.actor.id):q.face?'立面 '+q.id:q.id)+' '+Math.round(range)+' m';
   // Reserve a row before painting. Avoid layout reads during WebGL playback.
   const left=x-bw/2,top=y-bh/2;
   const width=Math.min(w-8,10+el.firstChild.textContent.replace(/[^\x00-\x7f]/g,'XX').length*7);
   const labelX=Math.max(4,Math.min(left,w-width-4));
   let labelY=Math.max(4,top-21);
   if(labelY<99)labelY=Math.max(99,Math.min(h-22,y+bh/2+2));
   while(labelY>=121&&captions.some(p=>p.x<labelX+width&&labelX<p.end&&Math.abs(p.y-labelY)<22))labelY-=22;
   captions.push({x:labelX,end:labelX+width,y:labelY});
   el.firstChild.style.cssText='left:'+(labelX-left-1)+'px;top:'+(labelY-top-1)+'px;max-width:'+width+'px';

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
 const shadowSites=[];
 const treeGeo=new T.IcosahedronGeometry(1,1);
 function canopy(x,z,i){
   if(!Roadside.clear(x,z,2.8) || shadowSites.some(t=>Math.hypot(x-t[0],z-t[1])<5.4)
      || StreetLife.signals.some(q=>Math.hypot(x-q.p.x,z-q.p.z)<5))return;
   const size=1+.2*Math.sin(x+z);shadowSites.push([x,z,size]);
   box(x,1.65,z,.23,3.3,.25,0x6d6154);
   for(let j=0;j<5;j++){
     const theta=j*2.4+i;
     const m=k.mesh(fixed,treeGeo,[0x526d46,0x647d4a,0x759259,0x819855,0x718c54][j],
       x+(j?Math.cos(theta)*1.04:0),3.55+(j===0?1.2:.28*Math.sin(theta)),z+(j?Math.sin(theta):0));
     m.rotation.y=theta;m.scale.set(1.38*size,(j===0?1.9:1.55)*size,1.34*size);
   }
 }
 function tree(e,d,z,i){const p=N.sample(e,d,z);canopy(p.x,p.z,i)}
 const within=e=>N.surveyFrame && e.pts.some(([x,z])=>Math.abs(x)<1300&&Math.abs(z)<1150);
 if(N.roads.some(within)){
  District.geometry(T,fixed);box(0,-.42,0,2900,.7,2500,0xb7c6ae);
  for(const [i,[x,z]] of ShanghaiData.trees.entries()){
    canopy(x,z,i);
  }
 }
 // Online corridors outside the offline survey get continuous road and verge geometry.
 for(const e of N.roads){
   for(let i=1;i<e.pts.length;i++){
     const a=e.pts[i-1],b=e.pts[i],x=(a[0]+b[0])/2,z=(a[1]+b[1])/2;
     if(N.surveyFrame && Math.abs(x)<1170&&Math.abs(z)<990)continue;
     const len=Math.hypot(b[0]-a[0],b[1]-a[1]),ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
     const section=e.sections[i-1],half=section.width/2;
     box(x,-.5,z,len+12,.55,400,0xb6c5ae,ang);box(x,-.085,z,len+.3,.16,section.width,0x56646b,ang);
     for(let n=1;n<section.count;n++){
       const lateral=n*section.laneWidth-half;
       if(!section.one&&n===section.count/2){box(x,.015,z,len,.025,.14,0xe5c581,ang);continue}
       for(let d=2;d<len-2;d+=8)at(e,e.marks[i-1]+d,lateral,.015,2.8,.025,.12,0xf0eee2);
     }
     for(const side of [-1,1]){
       const shift=side*(half-.18);box(x-Math.sin(ang)*shift,.016,z+Math.cos(ang)*shift,len,.025,.12,0xf0eee2,ang);
       const walk=side*(half+.85);box(x-Math.sin(ang)*walk,.055,z+Math.cos(ang)*walk,len,.16,1.7,0xbeb9ab,ang);
     }

   }
   if(e.len>35){
     const p=N.sample(e,18,-(Routes.roadWidth(e,18)/2+.5));
     if(Roadside.clear(p.x,p.z,.4)){
       box(p.x,1.35,p.z,.09,2.7,.09,0x6c7574);
       textSign(e.name,p.x,2.8,p.z,p.ang);
     }
   }
 }
 // Add lane arrows and street furniture along the active corridor.
 const arrowVertices=[];
 for(const e of N.roads){
   for(let d=13;d<e.len-6;d+=35){
     const p=N.sample(e,d,N.section(e,d).center),ax=Math.cos(p.ang),az=Math.sin(p.ang);
     for(const [l,w] of [[-2,-.14], [1,-.14],[1,.14],[-2,-.14],[1,.14],[-2,.14],[.5,-.65],[2.3,0],[.5,.65]])
       arrowVertices.push(p.x+l*ax-w*az,.08,p.z+l*az+w*ax);
   }
   for(let d=17,i=0;d<e.len-8;d+=32,i++){
     const side=i%2?-1:1;
     const width=Routes.roadWidth(e,d);
     const verge=side*(width/2+1.1);
     const p=N.sample(e,d,verge);
     if(Roadside.clear(p.x,p.z,.3)){
       at(e,d,verge,2.7,.14,5.4,.14,0x626e70);
       at(e,d,verge-side*.57,5.38,.32,.13,1.28,0x576567);
       at(e,d,verge-side,5.28,.38,.07,.56,0xffedbe);
     }
     if(!N.route.imagery && !(N.surveyFrame && Math.abs(p.x)<1170 && Math.abs(p.z)<990)){
       const distance=d+5,offset=Routes.roadWidth(e,distance)/2+3.2;
       tree(e,distance,side*offset,i);
     }
   }
 }
 const arrows=new T.BufferGeometry();arrows.setAttribute('position',new T.Float32BufferAttribute(arrowVertices,3));
 fixed.add(new T.Mesh(arrows,new T.MeshBasicMaterial({color:0xf2efdf,side:T.DoubleSide})));
 for(const b of SceneSensing.additions){
  box(b.x,b.h/2,b.z,14,b.h,10,0xcfc3ae,b.ang);
  for(let y=2.1;y<b.h-1;y+=3)for(const side of [-1,1]){
    box(b.x-side*Math.sin(b.ang)*5.02,y,b.z+side*Math.cos(b.ang)*5.02,10,.85,.04,0x6a8088,b.ang);
  }
 }
 const heads=StreetLife.signals.map(({p,x,z})=>{
   const nx=-Math.sin(p.ang),nz=Math.cos(p.ang);
   const reach=2.5*Math.sign((p.x-x)*nx+(p.z-z)*nz);
   const hx=p.x-reach*nx,hz=p.z-reach*nz;
   box(p.x,2.9,p.z,.18,5.8,.18,0x626d70);
   box((p.x+hx)/2,5.72,(p.z+hz)/2,.14,.16,Math.abs(reach),0x626d70,p.ang);
   box(hx,5.52,hz,.38,1.45,.53,0x253237,p.ang);
   const lights=[0,1,2].map(i=>{const m=new T.Mesh(new T.SphereGeometry(.17,10,8),new T.MeshBasicMaterial());m.position.set(hx-.21*Math.cos(p.ang),5.95-i*.44,hz-.21*Math.sin(p.ang));scene.add(m);return m});
   return lights;
 });
 for(const q of StreetLife.signals){
  const section=N.section(q.edge,q.d),span=section.one||section.count===1?section.width:section.width/2;
  at(q.edge,q.d,(section.width-span)/2,.067,.28,.02,span-.16,0xe9e4d7);
  for(let z=-Routes.roadWidth(q.edge,q.d)/2+.4;z<Routes.roadWidth(q.edge,q.d)/2-.15;z+=.88)at(q.edge,q.d+3,z,.064,2.4,.018,.45,0xf3f1dc);
 }
 const shadeCanvas=document.createElement('canvas');shadeCanvas.width=shadeCanvas.height=64;
 const shadeCtx=shadeCanvas.getContext('2d'),shadeRamp=shadeCtx.createRadialGradient(32,32,0,32,32,32);
 shadeRamp.addColorStop(0,'rgba(30,39,45,.36)');shadeRamp.addColorStop(.64,'rgba(32,40,45,.23)');shadeRamp.addColorStop(1,'rgba(36,45,49,0)');
 shadeCtx.fillStyle=shadeRamp;shadeCtx.fillRect(0,0,64,64);
 const shadowMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(shadeCanvas),transparent:true,depthWrite:false});
 const shadowPlane=new T.PlaneGeometry(1,1);shadowPlane.rotateX(-Math.PI/2);
 const shadows=new T.InstancedMesh(shadowPlane,shadowMaterial,shadowSites.length);
 const shadowTransform=new T.Object3D();shadowSites.forEach(([x,z,size],i)=>{
   shadowTransform.position.set(x-1.8,.15,z-1.1);shadowTransform.scale.set(7.4*size,1,4.6*size);
   shadowTransform.rotation.y=-.43;shadowTransform.updateMatrix();shadows.setMatrixAt(i,shadowTransform.matrix);
 });
 fixed.add(shadows);
 k.batchCity(fixed);fixed.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}});
 const imagery=N.route.imagery?RouteImagery.ground(T,scene,onTerrainLoad):null;
 const tail=[],blink=[];
 function emitter(parent,x,y,z,color){const m=new T.Mesh(new T.BoxGeometry(.065,.16,.34),new T.MeshBasicMaterial({color}));m.position.set(x,y,z);parent.add(m);return m}
 
 const shade=new T.Mesh(new T.CircleGeometry(1,28),new T.MeshBasicMaterial({color:0x253132,transparent:true,opacity:.24,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}));scene.add(shade);
 const shadeRig=new T.Group();scene.add(shadeRig);shadeRig.add(shade);shade.rotation.x=-Math.PI/2;shade.scale.set(2.48,1.21,1);
 const beam=new T.SpotLight(0xffedc6,90,32,.51,.5,1);scene.add(beam,beam.target);
 const rainGeo=new T.BufferGeometry(),rainXYZ=new Float32Array(900);
 rainGeo.setAttribute('position',new T.BufferAttribute(rainXYZ,3));const streaks=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xc3dce3,transparent:true,opacity:.58}));streaks.frustumCulled=false;scene.add(streaks);
 const hood=new T.Group();k.box(hood,1.45,.94,0,1.25,.12,1.77,0x9d553a);k.box(hood,.76,.88,0,.65,.24,1.8,0x33443a);scene.add(hood);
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
 const skyCanvas=document.createElement('canvas');skyCanvas.width=512;skyCanvas.height=256;
 const skyContext=skyCanvas.getContext('2d'),skyMap=new T.CanvasTexture(skyCanvas);skyMap.colorSpace=T.SRGBColorSpace;
 skyMap.mapping=T.EquirectangularReflectionMapping;let skyColor;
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
 const trailGeometry=new T.BufferGeometry(),trailData=new Float32Array(24*16*6);
 trailGeometry.setAttribute('position',new T.BufferAttribute(trailData,3));
 const trails=new T.LineSegments(trailGeometry,new T.LineBasicMaterial({color:0xffbe74}));
 trails.frustumCulled=false;trails.visible=false;scene.add(trails);
 const grid=new T.GridHelper(140,35,0x587365,0x314a40);cloud.add(grid);
 const displayCamera=new T.PerspectiveCamera(48,1,.18,270);
 const ribbonGeo=new T.BufferGeometry(),ribbonXYZ=new Float32Array(48*6);
 ribbonGeo.setAttribute('position',new T.BufferAttribute(ribbonXYZ,3));
 const indices=[];for(let i=0;i<47;i++){const n=i*2;indices.push(n,n+1,n+2,n+1,n+3,n+2)}
 ribbonGeo.setIndex(indices);
 const ribbon=new T.Mesh(ribbonGeo,new T.MeshBasicMaterial({color:0x258cf4,transparent:true,opacity:.77,side:T.DoubleSide,depthWrite:false}));
 ribbon.visible=false;ribbon.frustumCulled=false;scene.add(ribbon);
 function display(s,x,w,h){
   let j=0,d=s.d;const route=s.path.length?s.path:[s.id];
   for(let i=0;i<48;i++,d+=1.25){
     let e=N.byId[route[j]];
     while(d>e.len&&j+1<route.length){d-=e.len;e=N.byId[route[++j]]}
     const q=N.drivingPoint(e,d),offX=-Math.sin(q.ang)*.58,offZ=Math.cos(q.ang)*.58;
     ribbonXYZ.set([q.x-offX,q.h+.095,q.z-offZ,q.x+offX,q.h+.095,q.z+offZ],i*6);
   }
   ribbonGeo.attributes.position.needsUpdate=true;ribbon.visible=!s.dock;
   const p=s.p,dx=Math.cos(p.ang),dz=Math.sin(p.ang);
   vehicle.update(s,false);ego.visible=true;hood.visible=false;
   let count=0;
   for(const history of s.actorTrails||[]){
     for(let j=1;j<history.length&&count<trailData.length/6;j++){
       const a=history[j-1],b=history[j];trailData.set([a.x,a.y+.13,a.pz,b.x,b.y+.13,b.pz],6*count++);
     }
   }
   trailGeometry.attributes.position.needsUpdate=true;trailGeometry.setDrawRange(0,2*count);trails.visible=true;
   displayCamera.aspect=w/h;displayCamera.updateProjectionMatrix();
   displayCamera.position.set(p.x-12*dx,p.h+8.6,p.z-12*dz);
   displayCamera.lookAt(p.x+10*dx,p.h+.3,p.z+10*dz);
   r.setScissor(x,0,w,h);r.setViewport(x,0,w,h);r.render(scene,displayCamera);
   detections(s,displayCamera,w,h);overlay.style.left=x+'px';ribbon.visible=false;trails.visible=false;
 }
 let orbit=.32,drag;canvas.onpointerdown=e=>{drag=[e.clientX,orbit];canvas.setPointerCapture(e.pointerId)};canvas.onpointerup=canvas.onpointercancel=()=>drag=null;canvas.onpointermove=e=>{if(drag){orbit=drag[1]+(e.clientX-drag[0])*.011;canvas.dispatchEvent(new Event('orbit'))}};
 const flat=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const cameraImage=new T.ShaderMaterial({uniforms:{tex:{value:left.texture},glare:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tex;uniform float glare;void main(){vec3 col=texture2D(tex,v).rgb;col=mix(col,vec3(1.,.88,.65),glare*.8*exp(-3.*distance(v,vec2(.62,.64))));gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`});flat.add(new T.Mesh(new T.PlaneGeometry(2,2),cameraImage));
 const mirrors=[-1,0,1].map(side=>({side,rt:new T.WebGLRenderTarget(128,72),eye:new T.PerspectiveCamera(62,128/72,.12,120)}));
 const mirrorScene=new T.Scene(),mirrorMat=new T.MeshBasicMaterial();
 const mirrorScreen=new T.Mesh(new T.PlaneGeometry(2,2),mirrorMat);mirrorScreen.geometry.attributes.uv.array.set([1,1,0,1,1,0,0,0]);mirrorScene.add(mirrorScreen);
 let mirrorTime=-Infinity,mirrorIndex=0;
 function draw(s,view,perception,share=null,dualShare=.58){
  // Crop the incoming camera until there is room for its intended field of view.
  // Both cameras still read the same simulation frame, even mid-gesture.
  if(share!==null)view=share>=1?'driver':share<=0?'display':'dual';
  const dual=view==='dual';if(dual)view='driver';overlay.style.left='0px';
  const width=canvas.clientWidth,height=canvas.clientHeight;const size=r.getSize(new T.Vector2());if(size.x!==width||size.y!==height)r.setSize(width,height,false);
  const p=s.p,an=p.ang,dx=Math.cos(an),dz=Math.sin(an),wet=['storm','drizzle'].includes(s.cfg.weather),night=s.cfg.weather==='night'||s.cfg.period==='late',fog=s.cfg.weather==='fog';
  const bg=night?0x354553:fog?0xc7c9bf:wet?0x9db0b5:s.cfg.weather==='glare'?0xf3dbb5:0xadcddd;
  if(skyColor!==bg){
    skyColor=bg;const gradient=skyContext.createLinearGradient(0,0,0,256);
    gradient.addColorStop(0,night?'#182533':wet||fog?'#8d9fa4':'#548cc2');
    gradient.addColorStop(.50,'#'+bg.toString(16).padStart(6,'0'));
    gradient.addColorStop(1,night?'#2a3436':'#c3c9c1');
    skyContext.fillStyle=gradient;skyContext.fillRect(0,0,512,256);skyMap.needsUpdate=true;scene.background=skyMap;
  }
  if(!scene.fog)scene.fog=new T.Fog(bg,58,230);scene.fog.color.setHex(bg);scene.fog.near=fog?6:wet?21:58;scene.fog.far=fog?49:wet?105:230;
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
  const seam=Math.floor(width*(share??dualShare));
  const split=dual?Math.max(seam,Math.floor(width*dualShare)):perception?Math.floor(width*.63):width;
  r.setScissorTest(false);ego.visible=false;cue.visible=false;
  for(const [cam,target,lat] of [[L,left,-.25],[R,right,.25]]){
   if(!perception&&(view!=='camera'||target===right))continue;
   cam.position.set(p.x+dx*.8-dz*lat,p.h+1.6,p.z+dz*.8+dx*lat);cam.lookAt(cam.position.x+dx*24,p.h+.95,cam.position.z+dz*24);cam.updateMatrixWorld();r.setRenderTarget(target);r.render(scene,cam)
  }
  r.setRenderTarget(null);r.setScissorTest(true);r.setViewport(0,0,split,height);r.setScissor(0,0,split,height);
  ego.visible=['chase','detail','inside','driver'].includes(view);vehicle.update(s,view==='inside'||view==='driver',view==='driver');hood.visible=view==='driver';cam.aspect=split/height;cam.fov=view==='driver'?67:52;cam.updateProjectionMatrix();
  if(view==='display'){display(s,0,width,height)}else if(view==='camera'){cameraImage.uniforms.glare.value=s.cfg.weather==='glare'?1:0;r.render(flat,ortho)}
  else{focusCue(s);if(view==='driver')cam.position.set(p.x+dx*.2+dz*.33,p.h+1.34,p.z+dz*.2-dx*.33);else {const close=view==='detail'||view==='inside',dist=close?5.4:11.5,angle=an+orbit+(close?.73:0);cam.position.set(p.x-dist*Math.cos(angle),p.h+(view==='inside'?3.8:close?2.1:5.1),p.z-dist*Math.sin(angle))}const aim=view==='driver'?32:view==='chase'?4.2:0;const yaw=view==='driver'&&canvas.dataset.look==='right'?1.38:0;cam.lookAt(p.x+Math.cos(an+yaw)*aim,p.h+(aim?1.05:.88)+(view==='driver'?aim*Math.sin(s.pitch||0):0),p.z+Math.sin(an+yaw)*aim);r.render(scene,cam)}
  annotate(s,view,split,height);if(view!=='display'&&!dual)detections(s,view==='camera'?L:cam,split,height);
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
    const q=N.drivingPoint(e,d);pathXYZ.set([q.x,q.h+.12,q.z],i*3);
   }
   pathGeo.attributes.position.needsUpdate=true;
   u.inv.value.copy(L.projectionMatrixInverse);u.cw.value.copy(L.matrixWorld);u.fusion.value=s.cfg.sensor==='fusion'?1:0;u.quality.value=s.viewRange<35?.45:1;
   cc.aspect=w/height;cc.updateProjectionMatrix();cc.position.set(p.x-dx*9+dz*4,p.h+5,p.z-dz*9-dx*4);cc.lookAt(p.x+dx*16,p.h,p.z+dz*16);grid.position.set(p.x,p.h-.1,p.z);r.render(cloud,cc)}
  cue.visible=false;
  if(view==='driver'){
   // On a new display frame update one mirror. Seeks, pauses and arrival refresh all.
   const now=s.t,refresh=now!==mirrorTime,initial=mirrorTime===-Infinity||s.done;ego.visible=false;
   hood.visible=false;
   for(const {side,rt,eye} of mirrors){
    if(initial||refresh&&side===mirrorIndex-1){
     r.setScissorTest(false);r.setRenderTarget(rt);
     eye.position.set(p.x-dz*side*1.03,p.h+1.19,p.z+dx*side*1.03);
     eye.lookAt(eye.position.x-20*dx-side*dz*3,p.h+.9,eye.position.z-20*dz+side*dx*3);
     r.render(scene,eye);r.setRenderTarget(null);r.setScissorTest(true);
    }
    const w=Math.round(split*(side===0?.17:.14)),h=Math.round(w*(side===0?.32:.52)),x=side===0?split*.52:side<0?3:split-w-3,y=side===0?Math.min(height-h-69,Math.round(height*.77)):Math.round(height*.33);
    r.setScissor(x,y,w,h);r.setViewport(x,y,w,h);mirrorMat.map=rt.texture;r.render(mirrorScene,ortho);
   }
   if(refresh){mirrorTime=now;mirrorIndex=(mirrorIndex+1)%3}
  }
  if(dual)display(s,seam,Math.max(width-seam,width-Math.floor(width*dualShare)),height);
  r.setScissorTest(false);
 }
 return {draw,renderer:r,invalidateMirrors(){mirrorTime=-Infinity;mirrorIndex=0},dispose(){
  imagery?.close();skyMap.dispose();labels.remove();overlay.remove();focusMaterial.dispose();outlineMat.dispose();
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
