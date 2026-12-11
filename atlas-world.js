function makeAtlasWorld(canvas){
 const T=THREE,N=Network,k=streetKit(T),r=new T.WebGLRenderer({canvas,antialias:!matchMedia('(pointer:coarse)').matches,powerPreference:'high-performance'});
 r.setPixelRatio(Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1:1.35));const scene=new T.Scene(),fixed=new T.Group();scene.add(fixed);
 const hemi=new T.HemisphereLight(0xffffef,0x9caa95,1.9),sun=new T.DirectionalLight(0xffeac9,2);scene.add(hemi,sun,sun.target);
 sun.castShadow=true;r.shadowMap.enabled=false;r.shadowMap.type=T.PCFShadowMap;Object.assign(sun.shadow.camera,{left:-52,right:52,top:47,bottom:-47,far:160});sun.shadow.mapSize.set(1024,1024);sun.shadow.bias=-.0005;
 function box(x,h,z,l,b,w,col,ang=0){const m=k.box(fixed,x,h,z,l,b,w,col);m.rotation.y=-ang;return m}
 function at(e,d,z,h,l,b,w,col){const p=N.sample(e,d,z);return box(p.x,p.h+h,p.z,l,b,w,col,p.ang)}
 const half=CityLayout.width;
 function textSign(str,x,y,z,angle,wide=5){
  const cv=document.createElement('canvas');cv.width=512;cv.height=96;const g=cv.getContext('2d');g.fillStyle='#335a4e';g.fillRect(0,0,512,96);g.fillStyle='#fff6de';g.font='bold 54px sans-serif';g.textAlign='center';g.fillText(str,256,69,490);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;const m=new T.Mesh(new T.PlaneGeometry(wide,.9),new T.MeshBasicMaterial({map:tex,side:T.DoubleSide}));m.position.set(x,y,z);m.rotation.y=-angle-Math.PI/2;fixed.add(m);
 }
 const labels=document.createElement('div');labels.className='partLabels';canvas.parentElement.append(labels);
 const parts=Array.from({length:3},()=>{const el=document.createElement('span');labels.append(el);return el});
 const overlay=document.createElement('div');overlay.className='vehicleBoxes';canvas.parentElement.append(overlay);
 const boxes=Array.from({length:8},()=>{const el=document.createElement('span');el.append(document.createElement('b'));overlay.append(el);return el});
 const projected=new T.Vector3();
 function detections(s,eye,w,h){
  overlay.hidden=canvas.dataset.detect!=='on';if(overlay.hidden)return;
  let n=0;for(const a of s.tracks){
   if(n===boxes.length)break;projected.set(a.x,a.y+.85,a.pz).project(eye);
   if(projected.z<0||projected.z>=1||Math.abs(projected.x)>.93||Math.abs(projected.y)>.82)continue;
   const range=Math.hypot(a.x-s.p.x,a.pz-s.p.z),pixels=h/(2*Math.tan(eye.fov*Math.PI/360)*Math.max(3,eye.position.distanceTo(new T.Vector3(a.x,a.y+.85,a.pz))));
   const motor=['car','truck','fire','ambulance'].includes(a.type),bw=Math.max(6,pixels*(motor?2.3:.68)),bh=Math.max(7,pixels*(a.type==='truck'?2.9:1.65)),el=boxes[n++];
   el.hidden=false;el.style.cssText='left:'+((projected.x+1)*w/2-bw/2)+'px;top:'+((1-projected.y)*h/2-bh/2)+'px;width:'+bw+'px;height:'+bh+'px';
   el.firstChild.textContent=a.id+' '+Math.round(range)+' m';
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
 box(643,-.45,-30,1174,.6,630,0xb8c4aa);box(-30,-3.61,-20,172,.2,570,0xadb9a5);
 box(6,-.41,-108,100,.5,162,0xb8c4aa);
 if(N.nodes.osm0)box(1900,-.4,400,1600,.6,1250,0xb9c5ad);
 District.geometry(T,fixed);
 for(const e of N.roads){
  if(e.type==='network')continue;
  const w=half(e),steps=Math.ceil(e.len/2.5);
  function strip(a,b,height,color){if(a>b)[a,b]=[b,a];const verts=[],ind=[];
   const margin=height>.015?Math.min(8,e.len*.2):0;
   for(let i=0;i<=steps;i++){for(const z of [a,b]){const p=N.sample(e,margin+(e.len-2*margin)*i/steps,z);verts.push(p.x,p.h+height,p.z)}if(i){let n=i*2;ind.push(n-2,n-1,n,n,n-1,n+1)}}
   const geom=new T.BufferGeometry();geom.setAttribute('position',new T.Float32BufferAttribute(verts,3));geom.setIndex(ind);geom.computeVertexNormals();fixed.add(new T.Mesh(geom,k.mat(color)));
  }
  if(['garage','ramp','express','off'].includes(e.type))strip(-w-.2,w+.2,.01,0x4d595a);strip(-.09,.09,.042,0xd4b779);
  for(const sign of [-1,1]){strip(sign*w-.06,sign*w+.06,.037,0xe6e3c9);
   if(['school','alley','farm'].includes(e.type))strip(sign*w+.3*sign,sign*w+2*sign,.09,0xc7c6b1)}
  if(e.type==='cross'){strip(-w-2,-w-.2,.07,0xc7c6b1);const curb=e.id==='cross'||e.id==='busSt'?5.45:w;strip(curb+.15,curb+1.8,.07,0xc7c6b1)}
  if(e.id==='cross'||e.id==='busSt'){strip(3.63,5.45,.024,0x7c9186);strip(5.38,5.44,.049,0xcecebd)}
  if(e.id==='off'){strip(3.6,6.45,.024,0x787d71);strip(6.34,6.44,.05,0xebead9)}
  for(let d=3;d<e.len;d+=6){
   if(w===7&&d>8&&d<e.len-8){const solid=d/e.len<.16||d/e.len>.64;for(const z of [-3.5,3.5])at(e,d,z,.06,solid?6.05:2.7,.028,.13,0xece9cf)}
   if(e.type==='express'&&d/e.len>.66&&d/e.len<.93){
     at(e,d,0,5.3,6.3,.45,15.3,0x878f87);at(e,d,-7.45,2.55,6.1,5.1,.3,0x8f9792);at(e,d,7.45,2.55,6.1,5.1,.3,0x8f9792);at(e,d,0,5.04,2.6,.06,.32,0xffead0)
   }
   if(e.type==='garage'&&d<e.len*.55){at(e,d,-3.7,3.1,6.5,.28,2.6,0x777e78);at(e,d,-4.7,1.45,.45,2.9,.45,0xcaa45d);at(e,d,-3.5,2.91,2,.08,.32,0xffefbc)}
   if((e.type==='ramp'||e.type==='express')&&N.sample(e,d).h>.8){at(e,d,-w-.15,.48,6.2,.85,.32,0xb3bdb8);at(e,d,w+.15,.48,6.2,.85,.32,0xb3bdb8);if(Math.floor(d/6)%4===0){const p=N.sample(e,d);box(p.x,p.h/2,p.z,1.6,p.h,3.1,0xa2afa9)}}
  }
  const p=N.sample(e,Math.min(11,e.len*.3),-w-1);textSign(e.name,p.x,p.h+2.6,p.z,p.ang);
 }
 for(const park of CityLayout.parks){
  box(park.x,-.016,park.z,park.l,.12,park.w,0x8caa87);
  box(park.x,.058,park.z,park.l,.025,1.4,0xcdbd9f);
  for(const side of [-1,1])for(let x=-park.l/2+4;x<park.l/2-1;x+=7){
   const z=park.z+side*(park.w/2-4);
   box(park.x+x,1.35,z,.28,2.7,.28,0x806e59);const m=k.mesh(fixed,treeGeo,side>0?0x71977c:0x819f76,park.x+x,3.05,z);m.scale.set(2,2.45,2);
  }
 }
 for(const lot of CityLayout.sites){
  const {x,z,l,w,h,ang,side,rural,shop}=lot;
  const place=(dx,y,dz,L,H,W,c)=>box(x+dx*Math.cos(ang)-dz*Math.sin(ang),y,z+dx*Math.sin(ang)+dz*Math.cos(ang),L,H,W,c,ang);
  place(0,.02,0,l+.9,.12,w+.9,0xc9c7ba);
  place(0,h/2,0,l,h,w,rural?0xbfa991:side>0?0xbabebc:0xc4b8a8);
  place(0,h+.12,0,l+.35,.25,w+.35,0xe1dfd1);
  place(-2,h+.53,0,2,.8,1.5,0x929b99);
  for(let y=1.8;y<h-.3;y+=2.8)for(let dx=-4;dx<=4;dx+=2.7)place(dx,y,-side*(w/2+.04),1.85,1.35,.1,0x586e76);
  if(shop){place(0,2.75,-side*(w/2+.5),8,.2,1.1,side>0?0xb47854:0x547e74);place(0,1,-side*(w/2+.06),2,2,.12,0x3f585b)}
 }
 for(const e of N.roads)if(!['garage','express','ramp','ring','park','network'].includes(e.type)){
  for(let d=10,i=0;d<e.len-7;d+=15,i++)for(const side of [-1,1]){
   const lat=side*(half(e)+4.6),p=N.sample(e,d,lat);
   if((e.id!=='cross'&&e.id!=='busSt'||side<0)&&CityLayout.free(p.x,p.z,1.7))tree(e,d,lat,i);
  }
 }
 // Shared forecourt connects the shop frontage to the village road.
 at(N.byId.farm,85,6,.025,33,.04,8,0xb6b8ab);
 at(N.byId.farm,87,12,1.9,13,3.8,4.3,0xc7b297);
 at(N.byId.farm,87,9.6,2.8,13,.24,1.6,0x568176);
 // Cross streets, crossings, island, river and parking bay outlines.

 const se=N.byId.school;
 for(let z=-3.4;z<4;z+=.85)at(se,se.len-10,z,.075,2.7,.045,.47,0xf2eed8);
 at(se,se.len-14,1.8,.08,.3,.025,3.6,0xeee8d1);
 k.cyl(fixed,229,.18,-82,12.6,.38,0x92a982);

 box(582,-.09,-161,30,.12,114,0x719ea2);
 const lamps=['red','amber','green'].map((_,i)=>{const p=N.sample(se,se.len-10,3.85);const m=new T.Mesh(new T.SphereGeometry(.22,10,8),new T.MeshBasicMaterial());m.position.set(p.x,4.5-i*.53,p.z);scene.add(m);return m});
 at(se,se.len-9.75,3.85,2.1,.24,4.2,.22,0x5f7067);at(se,se.len-9.75,3.85,3.99,.39,1.6,.61,0x36433f);
 const barrier=new T.Group(),pivot=N.sample(N.byId.ramp,17,6.9);barrier.position.set(pivot.x,pivot.h+1,pivot.z);barrier.rotation.y=-pivot.ang;scene.add(barrier);
 const arm=new T.Group();barrier.add(arm);k.box(arm,0,0,-3,.15,.17,6,0xf6e4bc);for(let z=-.5;z>-6;z-=1)k.box(arm,-.08,0,z,.03,.18,.4,0xc46443);
 at(N.byId.ramp,17,7.4,1.35,3,2.7,1.9,0x9cae9c);
 for(const dest of ['lot','market']){const edge=N.byId[dest==='lot'?'park':'market'];const p=N.sample(edge,edge.len);
  function pad(u,v,h,l,b,w,color){return box(p.x+u*Math.cos(p.ang)-v*Math.sin(p.ang),h,p.z+u*Math.sin(p.ang)+v*Math.cos(p.ang),l,b,w,color,p.ang)}
  pad(-8,4,.008,22,.035,13,0x737e77);
  for(const b of Trip.bays){const slot=Trip.parkingPose(b.id);
   for(const side of [-1,1])pad(slot.x+side*b.width/2,slot.z,.065,.1,.025,5.15,0xf0ead8);
   pad(slot.x,slot.z+2.58,.065,b.width,.025,.1,0xf0ead8);
   const sign=pad(slot.x,slot.z+2.95,.65,.08,1.3,.08,0x67766e);textSign(b.id,sign.position.x,1.45,sign.position.z,p.ang+Math.PI/2,.9);
  }
 }
 // Open-sided garage cutaway, marked departure stall, service forecourt and a roadside lay-by.
 box(9,-3.15,0,36,.18,23,0x727b78);box(10,-1.55,-10.9,35,3.1,.35,0x84918a);
 box(9,-1.7,-10.67,35,.35,.07,0xc4a258);
 for(let x=-5;x<25;x+=3.4){
   for(const z of [-6.7,6.7])box(x,-3.04,z,.11,.03,4.8,0xe9dfc1);
   if(x>0&&x<15&&Math.round(x*10)%3){const parked=k.car(0x929e97);parked.position.set(x+1.6,-3.01,-6.7);parked.rotation.y=Math.PI/2;fixed.add(parked)}
 }
 for(const z of [-1.23,1.23])box(-.5,-2.96,z,5.5,.035,.11,0xe9dfc1);
 for(const [x,z] of [[-8,-9],[10,-9],[25,-9],[24,9]]){box(x,-1.43,z,.58,3.3,.58,0xa1aaa1);box(x,-2.32,z,.59,.43,.6,0xc89848)}
 for(const [x,z,label,col] of [[330,-140,'充电 / 加油',0x739086],[335,-25,'邻里餐厅',0xb88e6e]]){
   box(x,.08,z+5,16,.16,12,0xadb0a4);box(x+3,1.8,z+10,10,3.6,4,col);box(x+2,3.8,z+8,12,.25,8,0xd5ceba);
   for(const dx of [-3,0]){box(x+dx,1,z+4,.7,2,.6,0xdad8c4);box(x+dx,1.33,z+3.67,.48,.58,.05,0x34504a)}
   textSign(label,x,3.2,z+7,0,5);
 }
 for(let j=0;j<5;j++){const pp=N.sample(N.byId.farm,61+j*2.1,1.4+Math.sin(j)*.8);const m=k.cyl(fixed,pp.x,.079,pp.z,.6+j*.05,.04,0x3c4643);m.scale.z*=.62}
 for(const [i,[x,z]] of MitteData.trees.entries()){
  box(x,1.9,z,.29,3.8,.29,0x806b55);const m=k.mesh(fixed,treeGeo,i%3?0x809d76:0x73926e,x,4.7,z);
  m.scale.set(2.25+(i%3)*.33,3.2,2.6);
 }
 for(const [type,x,z] of MitteData.furniture){
  const stop=type==='stop';box(x,stop?1.55:3.4,z,.13,stop?3.1:6.8,.13,0x788382);
  if(stop){box(x,2.85,z,.53,.56,.12,0xe9ca74);box(x,2.12,z,.35,.65,.11,0xf1ecdb)}
  else {box(x+.46,6.78,z,1.04,.12,.13,0x6b797a);box(x+.91,6.68,z,.56,.12,.3,0xdfdec9)}
 }
 const heads=StreetLife.signals.map(({p})=>{
   box(p.x,1.7,p.z,.13,3.4,.13,0x626d70);box(p.x,3.8,p.z,.32,1.2,.4,0x253237,p.ang);
   const lights=[0,1,2].map(i=>{const m=new T.Mesh(new T.SphereGeometry(.12,8,6),new T.MeshBasicMaterial());m.position.set(p.x-.19*Math.cos(p.ang),4.16-i*.32,p.z-.19*Math.sin(p.ang));scene.add(m);return m});
   return lights;
 });
 for(const q of StreetLife.signals){at(q.edge,q.d-1,1.65,.067,.28,.02,3.1,0xe9e4d7)}
 k.batchCity(fixed);fixed.traverse(m=>{if(m.isMesh){m.castShadow=true;m.receiveShadow=true}});
 const cones=new T.Group();scene.add(cones);for(let d=69;d<=87;d+=3){const v=N.sample(N.byId.off,d,1.7);k.mesh(cones,new T.ConeGeometry(.24,.68,8),0xd88042,v.x,v.h+.34,v.z)}
 const signPos=N.sample(N.byId.off,48,6.8);textSign('施工 · 临时通道',signPos.x,signPos.h+1.8,signPos.z,signPos.ang,3);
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
 const mirrors=[-1,1].map(side=>({side,rt:new T.WebGLRenderTarget(128,72),eye:new T.PerspectiveCamera(62,128/72,.12,120)}));
 const mirrorScene=new T.Scene(),mirrorMat=new T.MeshBasicMaterial();
 const mirrorScreen=new T.Mesh(new T.PlaneGeometry(2,2),mirrorMat);mirrorScreen.geometry.attributes.uv.array.set([1,1,0,1,1,0,0,0]);mirrorScene.add(mirrorScreen);
 let mirrorTime=-Infinity;
 function draw(s,view,perception){
  const width=canvas.clientWidth,height=canvas.clientHeight;const size=r.getSize(new T.Vector2());if(size.x!==width||size.y!==height)r.setSize(width,height,false);
  const p=s.p,an=p.ang,dx=Math.cos(an),dz=Math.sin(an),wet=['storm','drizzle'].includes(s.cfg.weather),night=s.cfg.weather==='night'||s.cfg.period==='late',fog=s.cfg.weather==='fog';
  const bg=night?0x354553:fog?0xc7c9bf:wet?0x9db0b5:s.cfg.weather==='glare'?0xf3dbb5:0xcdddd8;
  if(!scene.background){scene.background=new T.Color();scene.fog=new T.Fog(bg,58,230)}scene.background.setHex(bg);scene.fog.color.setHex(bg);scene.fog.near=fog?6:wet?21:58;scene.fog.far=fog?49:wet?105:230;
  sun.intensity=night?.35:wet?.8:s.cfg.weather==='glare'?3.7:2;hemi.intensity=night?.64:1.65;
  sun.position.set(p.x+24,p.h+48,p.z+30);sun.target.position.set(p.x,p.h,p.z);
  cones.visible=s.id==='off'&&(s.slope||s.cfg.trip==='slope');
  vehicle.update(s,view==='inside');ego.position.set(p.x,p.h,p.z);ego.rotation.order='YXZ';ego.rotation.y=-an;ego.rotation.z=s.pitch||0;ego.scale.set(1,s.cfg.body==='suv'?1.24:1,s.cfg.body==='suv'?1.08:1);
  shadeRig.position.set(p.x,p.h+.065,p.z);shadeRig.rotation.order='YXZ';shadeRig.rotation.y=-an;shadeRig.rotation.z=s.pitch||0;
  tail.forEach(m=>m.material.color.setHex(s.brake||s.gear==='P'?0xff4530:0x963e31));
  blink.forEach((m,i)=>m.material.color.setHex((s.lamp==='危险警示灯'||s.lamp===(i?'右转向灯':'左转向灯'))&&Math.floor(s.t*2)%2===0?0xffbb34:0x86592e));
  beam.visible=!!s.light;beam.position.set(p.x+dx*1.9,p.h+.8,p.z+dz*1.9);beam.target.position.set(p.x+dx*17,p.h,p.z+dz*17);
  streaks.visible=wet;
  if(wet){for(let i=0;i<150;i++){const x=p.x+(i*43)%37-18,z=p.z+(i*29)%39-19,y=p.h+14-(s.t*11+i*.71)%14;rainXYZ.set([x,y,z,x+.07,y-(s.cfg.weather==='storm'?.68:.29),z+.06],i*6)}rainGeo.attributes.position.needsUpdate=true}
  hood.position.copy(ego.position);hood.rotation.order='YXZ';hood.rotation.y=-an;hood.rotation.z=s.pitch||0;hood.visible=false;
  for(const m of fleet.values())m.visible=false;
  for(const a of s.actors){if(!fleet.has(a.id))fleet.set(a.id,actor(a));const m=fleet.get(a.id);m.visible=true;m.position.set(a.x,a.y,a.pz);m.rotation.y=-a.ang;if(m.userData.flash)m.userData.flash.visible=Math.floor(s.t*6)%2===0;if(m.userData.legs)m.userData.legs.forEach((leg,i)=>leg.rotation.z=(i?1:-1)*.25*Math.sin(s.t*(4+Math.abs(a.speed||0)*.5)+a.id.charCodeAt(a.id.length-1)))}
  heads.forEach((head,i)=>{const q=StreetLife.signals[i],color=StreetLife.phase(s.t,q.offset).color;head.forEach((lamp,j)=>lamp.material.color.setHex(color===['红','黄','绿'][j]?[0xff4940,0xffbb32,0x42ed99][j]:0x384548))});
  lamps.forEach((l,i)=>l.material.color.setHex(s.actual.startsWith(['红','黄','绿'][i])?[0xff4537,0xffce48,0x48f3a2][i]:0x39443d));arm.rotation.x=s.gate*Math.PI/2;
  puddle.visible=s.surface.includes('积水');if(puddle.visible){const spot=N.sample(N.byId[s.id],N.byId[s.id].len*(s.id==='tidal'?.51:.61));puddle.position.set(spot.x,spot.h+.08,spot.z);puddle.rotation.y=-spot.ang}
  const split=perception?Math.floor(width*.63):width;
  r.setScissorTest(false);ego.visible=false;
  for(const [cam,target,lat] of [[L,left,-.25],[R,right,.25]]){
   if(!perception&&(view!=='camera'||target===right))continue;
   cam.position.set(p.x+dx*.8-dz*lat,p.h+1.6,p.z+dz*.8+dx*lat);cam.lookAt(cam.position.x+dx*24,p.h+.95,cam.position.z+dz*24);cam.updateMatrixWorld();r.setRenderTarget(target);r.render(scene,cam)
  }
  r.setRenderTarget(null);r.setScissorTest(true);r.setViewport(0,0,split,height);r.setScissor(0,0,split,height);
  ego.visible=['chase','detail','inside'].includes(view);hood.visible=view==='driver';cam.aspect=split/height;cam.fov=view==='driver'?67:52;cam.updateProjectionMatrix();
  if(view==='camera'){cameraImage.uniforms.glare.value=s.cfg.weather==='glare'?1:0;r.render(flat,ortho)}
  else{if(view==='driver')cam.position.set(p.x+dx*.2+dz*.33,p.h+1.34,p.z+dz*.2-dx*.33);else {const close=view==='detail'||view==='inside',dist=close?5.4:11.5,angle=an+orbit+(close?.73:0);cam.position.set(p.x-dist*Math.cos(angle),p.h+(view==='inside'?3.8:close?2.1:5.1),p.z-dist*Math.sin(angle))}const aim=view==='driver'?32:view==='chase'?4.2:0;cam.lookAt(p.x+dx*aim,p.h+(aim?1.05:.88)+(view==='driver'?aim*Math.sin(s.pitch||0):0),p.z+dz*aim);r.render(scene,cam)}
  annotate(s,view,split,height);detections(s,view==='camera'?L:cam,split,height);
  if(perception){const w=width-split;r.setScissor(split,0,w,height);r.setViewport(split,0,w,height);
   u.inv.value.copy(L.projectionMatrixInverse);u.cw.value.copy(L.matrixWorld);u.fusion.value=s.cfg.sensor==='fusion'?1:0;u.quality.value=s.viewRange<35?.45:1;
   cc.aspect=w/height;cc.updateProjectionMatrix();cc.position.set(p.x-dx*9+dz*4,p.h+5,p.z-dz*9-dx*4);cc.lookAt(p.x+dx*16,p.h,p.z+dz*16);grid.position.set(p.x,p.h-.1,p.z);r.render(cloud,cc)}
  if(view==='driver'){
   const refresh=Math.abs(s.t-mirrorTime)>.16;
   hood.visible=false;
   for(const {side,rt,eye} of mirrors){
    if(refresh){
     r.setScissorTest(false);r.setRenderTarget(rt);
     eye.position.set(p.x-dz*side*1.03,p.h+1.19,p.z+dx*side*1.03);
     eye.lookAt(eye.position.x-20*dx-side*dz*3,p.h+.9,eye.position.z-20*dz+side*dx*3);
     r.render(scene,eye);r.setRenderTarget(null);r.setScissorTest(true);
    }
    const w=Math.round(split*.15),h=Math.round(w*.52),x=side<0?3:split-w-3,y=Math.round(height*.33);
    r.setScissor(x,y,w,h);r.setViewport(x,y,w,h);mirrorMat.map=rt.texture;r.render(mirrorScene,ortho);
   }
   if(refresh)mirrorTime=s.t;
  }
  r.setScissorTest(false);
 }
 return {draw,quality(ratio){r.setPixelRatio(ratio)}};
}
