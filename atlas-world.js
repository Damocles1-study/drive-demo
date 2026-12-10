function makeAtlasWorld(canvas){
 const T=THREE,N=Network,k=streetKit(T),r=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 r.setPixelRatio(Math.min(devicePixelRatio||1,1.5));const scene=new T.Scene(),fixed=new T.Group();scene.add(fixed);
 const hemi=new T.HemisphereLight(0xffffef,0x9caa95,1.9),sun=new T.DirectionalLight(0xffeac9,2);scene.add(hemi,sun,sun.target);
 sun.castShadow=true;r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;Object.assign(sun.shadow.camera,{left:-52,right:52,top:47,bottom:-47,far:160});sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0005;
 function box(x,h,z,l,b,w,col,ang=0){const m=k.box(fixed,x,h,z,l,b,w,col);m.rotation.y=-ang;return m}
 function at(e,d,z,h,l,b,w,col){const p=N.sample(e,d,z);return box(p.x,p.h+h,p.z,l,b,w,col,p.ang)}
 function half(e){return ['express','avenue','ramp'].includes(e.type)?7:e.type==='alley'?2.6:3.65}
 function textSign(str,x,y,z,angle,wide=5){
  const cv=document.createElement('canvas');cv.width=512;cv.height=96;const g=cv.getContext('2d');g.fillStyle='#335a4e';g.fillRect(0,0,512,96);g.fillStyle='#fff6de';g.font='bold 54px sans-serif';g.textAlign='center';g.fillText(str,256,69,490);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(wide,.9),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=-angle-Math.PI/2;fixed.add(m);
 }
 const treeGeo=new T.IcosahedronGeometry(1,1);
 function tree(e,d,z,i){const p=N.sample(e,d,z);box(p.x,1.5,p.z,.25,3,.25,0x7f715e);const m=k.mesh(fixed,treeGeo,i%2?0x79977f:0x91a57c,p.x,3.5,p.z);m.scale.set(1.65,2,1.55)}
 box(643,-.45,-30,1174,.6,630,0xb8c4aa);box(-30,-3.61,-20,172,.2,570,0xadb9a5);
 if(N.nodes.osm0)box(1900,-.4,400,1600,.6,1250,0xb9c5ad);
 for(const e of N.roads){
  const w=half(e),steps=Math.ceil(e.len/2.5);
  function strip(a,b,height,color){const verts=[],ind=[];
   for(let i=0;i<=steps;i++){for(const z of [a,b]){const p=N.sample(e,e.len*i/steps,z);verts.push(p.x,p.h+height,p.z)}if(i){let n=i*2;ind.push(n-2,n-1,n,n,n-1,n+1)}}
   const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));geom.setIndex(ind);geom.computeVertexNormals();fixed.add(new T.Mesh(geom,k.mat(color)));
  }
  strip(-w-.2,w+.2,.01,0x4d595a);strip(-.09,.09,.042,0xd4b779);
  for(const sign of [-1,1]){strip(sign*w-.06,sign*w+.06,.037,0xe6e3c9);
   if(['school','cross','alley','farm'].includes(e.type))strip(sign*w+.3*sign,sign*w+2*sign,.09,0xc7c6b1)}
  for(let d=3;d<e.len;d+=6){
   if(w===7){const solid=d/e.len<.16||d/e.len>.64;for(const z of [-3.5,3.5])at(e,d,z,.06,solid?6.05:2.7,.028,.13,0xece9cf)}
   if(e.type==='express'&&d/e.len>.66&&d/e.len<.93){
     at(e,d,0,5.3,6.3,.45,15.3,0x878f87);at(e,d,-7.45,2.55,6.1,5.1,.3,0x8f9792);at(e,d,7.45,2.55,6.1,5.1,.3,0x8f9792);at(e,d,0,5.04,2.6,.06,.32,0xffead0)
   }
   if(e.type==='garage'&&d<e.len*.55){at(e,d,0,3.1,6.5,.28,10,0x777e78);at(e,d,-4.7,1.45,.45,2.9,.45,0xcaa45d);at(e,d,1,2.91,2,.08,.32,0xffefbc)}
   if((e.type==='ramp'||e.type==='express')&&N.sample(e,d).h>.8){at(e,d,-w-.15,.48,6.2,.85,.32,0xb3bdb8);at(e,d,w+.15,.48,6.2,.85,.32,0xb3bdb8);if(Math.floor(d/6)%4===0){const p=N.sample(e,d);box(p.x,p.h/2,p.z,1.6,p.h,3.1,0xa2afa9)}}
  }
  if(!['garage','ring','ramp','express','park'].includes(e.type))for(let d=12,i=0;d<e.len-9;d+=21,i++){
   for(const sign of [-1,1]){
    tree(e,d+4,sign*(w+3),i);const country=['levee','farm','off'].includes(e.type);
    if(country&&i%3!==0){at(e,d,sign*(w+16),.02,18,.11,22,i%2?0xacae6f:0xb6a473);continue}
    const h=country?3.5:5.2+(i*7)%9,offset=sign*(w+11);
    at(e,d,offset,h/2,12,h,8,sign<0?0xc4b19a:0xc0c9bb);at(e,d,offset,h+.12,12.3,.28,8.3,0xe5dfcd);
    for(let y=1.5;y<h-.35;y+=2.8)for(let dx=-4;dx<5;dx+=3)at(e,d+dx,offset-sign*4.07,y,1.65,1.3,.16,0x577376);
    if(i%2===0){at(e,d,sign*(w+1),2.5,.13,5,.13,0x7a877e);at(e,d,sign*w,5, .45,.13,2.2,0xecdebd)}
   }
  }
  const p=N.sample(e,Math.min(11,e.len*.3),-w-1);textSign(e.name,p.x,p.h+2.6,p.z,p.ang);
 }
 // Cross streets, crossings, island, river and parking bay outlines.
 for(const key of ['gate','school','west','village']){const [x,z]=N.nodes[key];box(x,-.01,z,12,.065,52,0x525d5c)}
 const se=N.byId.school;
 for(let z=-3.4;z<4;z+=.85)at(se,se.len-10,z,.075,2.7,.045,.47,0xf2eed8);
 at(se,se.len-14,1.8,.08,.3,.025,3.6,0xeee8d1);
 const ring=new T.Mesh(new T.RingGeometry(13,20,66),k.mat(0x525e5b));ring.rotation.x=-Math.PI/2;ring.position.set(229,.025,-82);fixed.add(ring);k.cyl(fixed,229,.18,-82,12.6,.38,0x92a982);
 box(582,-.09,-161,30,.12,114,0x719ea2);
 const lamps=['red','amber','green'].map((_,i)=>{const p=N.sample(se,se.len-10,3.85);const m=new T.Mesh(new T.SphereGeometry(.22,10,8),new T.MeshBasicMaterial());m.position.set(p.x,4.5-i*.53,p.z);scene.add(m);return m});
 at(se,se.len-9.75,3.85,2.1,.24,4.2,.22,0x5f7067);at(se,se.len-9.75,3.85,3.99,.39,1.6,.61,0x36433f);
 const barrier=new T.Group(),pivot=N.sample(N.byId.ramp,17,6.9);barrier.position.set(pivot.x,pivot.h+1,pivot.z);barrier.rotation.y=-pivot.ang;scene.add(barrier);
 const arm=new T.Group();barrier.add(arm);k.box(arm,0,0,-3,.15,.17,6,0xf6e4bc);for(let z=-.5;z>-6;z-=1)k.box(arm,-.08,0,z,.03,.18,.4,0xc46443);
 at(N.byId.ramp,17,7.4,1.35,3,2.7,1.9,0x9cae9c);
 for(const dest of ['lot','market']){const edge=N.byId[dest==='lot'?'park':'market'];const p=N.sample(edge,edge.len);
  at(edge,edge.len,4,.035,16,.035,13,0x737e77);
  for(const [i,b] of Trip.bays.entries()){const f=3.2+i*3;const x=p.x-5*Math.cos(p.ang)-f*Math.sin(p.ang),z=p.z-5*Math.sin(p.ang)+f*Math.cos(p.ang);
    for(const side of [-1,1])box(x+side*1.3*Math.cos(p.ang),.09,z+side*1.3*Math.sin(p.ang),.11,.025,3,0xf3e9cf,p.ang);textSign(b.id,x,1.2,z+1,p.ang,1)}
 }
 // Open-sided garage cutaway, marked departure stall, service forecourt and a roadside lay-by.
 box(9,-3.15,0,36,.18,23,0x727b78);box(10,-1.55,-10.9,35,3.1,.35,0x84918a);
 box(9,-1.7,-10.67,35,.35,.07,0xc4a258);
 for(let x=-5;x<25;x+=3.4){
   for(const z of [-6.7,6.7])box(x,-3.04,z,.11,.03,4.8,0xe9dfc1);
   if(x>0&&Math.round(x*10)%3){const parked=k.car(0x929e97);parked.position.set(x+1.6,-3.01,-6.7);parked.rotation.y=Math.PI/2;fixed.add(parked)}
 }
 for(const z of [-1.23,1.23])box(-.5,-2.96,z,5.5,.035,.11,0xe9dfc1);
 for(const [x,z] of [[-8,-9],[10,-9],[25,-9],[24,9]]){box(x,-1.43,z,.58,3.3,.58,0xa1aaa1);box(x,-2.32,z,.59,.43,.6,0xc89848)}
 for(const [x,z] of [[-7,-21],[20,-24],[40,22]]){box(x,5,z,15,10,8,0xb9c1b4);for(let level=0;level<3;level++)for(let j=-5;j<=5;j+=3.2)box(x+j,2+level*3,z+(z<0?4.07:-4.07),2,1.35,.14,0x5c7579)}
 for(const [x,z,label,col] of [[330,-140,'充电 / 加油',0x739086],[335,-25,'邻里餐厅',0xb88e6e]]){
   box(x,.08,z+5,16,.16,12,0xadb0a4);box(x+3,1.8,z+10,10,3.6,4,col);box(x+2,3.8,z+8,12,.25,8,0xd5ceba);
   for(const dx of [-3,0]){box(x+dx,1,z+4,.7,2,.6,0xdad8c4);box(x+dx,1.33,z+3.67,.48,.58,.05,0x34504a)}
   textSign(label,x,3.2,z+7,0,5);
 }
 for(let j=0;j<5;j++){const pp=N.sample(N.byId.farm,61+j*2.1,1.4+Math.sin(j)*.8);const m=k.cyl(fixed,pp.x,.079,pp.z,.6+j*.05,.04,0x3c4643);m.scale.z*=.62}
 k.batch(fixed);fixed.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}});
 const tail=[],blink=[];
 function emitter(parent,x,y,z,color){const m=new T.Mesh(new T.BoxGeometry(.065,.16,.34),new T.MeshBasicMaterial({color}));m.position.set(x,y,z);parent.add(m);return m}
 
 const beam=new T.SpotLight(0xffedc6,90,32,.51,.5,1);scene.add(beam,beam.target);
 const rainGeo=new T.BufferGeometry(),rainXYZ=new Float32Array(900);
 rainGeo.setAttribute('position',new T.BufferAttribute(rainXYZ,3));const streaks=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xc3dce3,transparent:true,opacity:.58}));streaks.frustumCulled=false;scene.add(streaks);
 const hood=new T.Group();k.box(hood,1.45,.94,0,1.25,.12,1.77,0xba6039);k.box(hood,.76,.88,0,.65,.24,1.8,0x33443a);scene.add(hood);
 const ego=k.car(0xba6039),fleet=new Map();scene.add(ego);for(const sign of [-1,1]){tail.push(emitter(ego,-2.24,.77,sign*.60,0x913c2c));blink.push(emitter(ego,-2.25,.76,sign*.84,0x785933))}
 function actor(a){let g;if(['child','officer','bike','ebike'].includes(a.type)){g=k.human(['bike','ebike'].includes(a.type));if(a.type==='child')g.scale.setScalar(.65)}
  else if(['car','truck'].includes(a.type))g=k.car(a.type==='truck'?0x8ca4aa:0xb3b8a1,a.type==='truck');
  else {g=new T.Group();if(['dog','cow'].includes(a.type)){const m=a.type==='cow'?1:.42;k.box(g,0,.98*m,0,1.8*m,.84*m,.62*m,0x93775e);k.box(g,.92*m,1.32*m,0,.55*m,.58*m,.52*m,0x82674e);
   for(const x of [-.64,.63])for(const z of [-.21,.21])k.box(g,x*m,.38*m,z*m,.15*m,.75*m,.16*m,0x655846)}
   else k.box(g,0,a.type==='crop'?.05:.4,0,a.type==='crop'?5:1,.1+(a.type==='crate'?.7:0),1.5,a.type==='crop'?0xcba962:0x91826c)}
  scene.add(g);return g}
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
 const grid=new T.GridHelper(140,35,0x587365,0x314a40);cloud.add(grid);
 let orbit=.32,drag;canvas.onpointerdown=e=>{drag=[e.clientX,orbit];canvas.setPointerCapture(e.pointerId)};canvas.onpointerup=canvas.onpointercancel=()=>drag=null;canvas.onpointermove=e=>{if(drag){orbit=drag[1]+(e.clientX-drag[0])*.011;canvas.dispatchEvent(new Event('orbit'))}};
 const flat=new T.Scene(),ortho=new T.OrthographicCamera(-1,1,1,-1,0,1);
 const cameraImage=new T.ShaderMaterial({uniforms:{tex:{value:left.texture},glare:{value:0}},vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`varying vec2 v;uniform sampler2D tex;uniform float glare;void main(){vec3 col=texture2D(tex,v).rgb;col=mix(col,vec3(1.,.88,.65),glare*.8*exp(-3.*distance(v,vec2(.62,.64))));gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
 }`});flat.add(new T.Mesh(new T.PlaneGeometry(2,2),cameraImage));
 function draw(s,view,perception){
  const width=canvas.clientWidth,height=canvas.clientHeight;const size=r.getSize(new T.Vector2());if(size.x!==width||size.y!==height)r.setSize(width,height,false);
  const p=s.p,an=p.ang,dx=Math.cos(an),dz=Math.sin(an),wet=['storm','drizzle'].includes(s.cfg.weather),night=s.cfg.weather==='night'||s.cfg.period==='late',fog=s.cfg.weather==='fog';
  const bg=night?0x354553:fog?0xc7c9bf:wet?0x9db0b5:s.cfg.weather==='glare'?0xf3dbb5:0xcdddd8;
  scene.background=new T.Color(bg);scene.fog=new T.Fog(bg,fog?6:wet?21:58,fog?49:wet?105:230);
  sun.intensity=night?.35:wet?.8:s.cfg.weather==='glare'?3.7:2;hemi.intensity=night?.64:1.65;
  sun.position.set(p.x+24,p.h+48,p.z+30);sun.target.position.set(p.x,p.h,p.z);
  ego.position.set(p.x,p.h,p.z);ego.rotation.y=-an;ego.scale.set(1,s.cfg.body==='suv'?1.24:1,s.cfg.body==='suv'?1.08:1);
  tail.forEach(m=>m.material.color.setHex(s.brake||s.gear==='P'?0xff4530:0x963e31));
  blink.forEach((m,i)=>m.material.color.setHex((s.lamp==='危险警示灯'||s.lamp===(i?'右转向灯':'左转向灯'))&&Math.floor(s.t*2)%2===0?0xffbb34:0x86592e));
  beam.visible=!!s.light;beam.position.set(p.x+dx*1.9,p.h+.8,p.z+dz*1.9);beam.target.position.set(p.x+dx*17,p.h,p.z+dz*17);
  streaks.visible=wet;
  if(wet){for(let i=0;i<150;i++){const x=p.x+(i*43)%37-18,z=p.z+(i*29)%39-19,y=p.h+14-(s.t*11+i*.71)%14;rainXYZ.set([x,y,z,x+.07,y-(s.cfg.weather==='storm'?.68:.29),z+.06],i*6)}rainGeo.attributes.position.needsUpdate=true}
  hood.position.copy(ego.position);hood.rotation.y=-an;hood.visible=false;
  for(const m of fleet.values())m.visible=false;
  for(const a of s.actors){if(!fleet.has(a.id))fleet.set(a.id,actor(a));const m=fleet.get(a.id);m.visible=true;m.position.set(a.x,a.y,a.pz);m.rotation.y=-a.ang}
  lamps.forEach((l,i)=>l.material.color.setHex(s.actual.startsWith(['红','黄','绿'][i])?[0xff4537,0xffce48,0x48f3a2][i]:0x39443d));arm.rotation.x=s.gate*Math.PI/2;
  puddle.visible=s.surface.includes('积水');if(puddle.visible){const spot=N.sample(N.byId[s.id],N.byId[s.id].len*(s.id==='tidal'?.51:.61));puddle.position.set(spot.x,spot.h+.08,spot.z);puddle.rotation.y=-spot.ang}
  const split=perception?Math.floor(width*.63):width;
  r.setScissorTest(false);ego.visible=false;
  for(const [cam,target,lat] of [[L,left,-.25],[R,right,.25]]){
   cam.position.set(p.x+dx*.8-dz*lat,p.h+1.6,p.z+dz*.8+dx*lat);cam.lookAt(cam.position.x+dx*24,p.h+.95,cam.position.z+dz*24);cam.updateMatrixWorld();r.setRenderTarget(target);r.render(scene,cam)
  }
  r.setRenderTarget(null);r.setScissorTest(true);r.setViewport(0,0,split,height);r.setScissor(0,0,split,height);
  ego.visible=view==='chase';hood.visible=view==='driver';cam.aspect=split/height;cam.fov=view==='driver'?67:52;cam.updateProjectionMatrix();
  if(view==='camera'){cameraImage.uniforms.glare.value=s.cfg.weather==='glare'?1:0;r.render(flat,ortho)}
  else{if(view==='driver')cam.position.set(p.x+dx*.2+dz*.33,p.h+1.34,p.z+dz*.2-dx*.33);else cam.position.set(p.x-16*Math.cos(an+orbit),p.h+8,p.z-16*Math.sin(an+orbit));cam.lookAt(p.x+dx*(view==='driver'?32:7),p.h+1.05,p.z+dz*(view==='driver'?32:7));r.render(scene,cam)}
  if(perception){const w=width-split;r.setScissor(split,0,w,height);r.setViewport(split,0,w,height);
   u.inv.value.copy(L.projectionMatrixInverse);u.cw.value.copy(L.matrixWorld);u.fusion.value=s.cfg.sensor==='fusion'?1:0;u.quality.value=s.viewRange<35?.45:1;
   cc.aspect=w/height;cc.updateProjectionMatrix();cc.position.set(p.x-dx*9+dz*4,p.h+5,p.z-dz*9-dx*4);cc.lookAt(p.x+dx*16,p.h,p.z+dz*16);grid.position.set(p.x,p.h-.1,p.z);r.render(cloud,cc)}
  r.setScissorTest(false);
 }
 return {draw};
}
