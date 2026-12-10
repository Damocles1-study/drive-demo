function makeJourneyWorld(canvas){
  const T=THREE,kit=streetKit(T),{box,cyl,mesh,car,human,batch}=kit,J=Journey;
  const r=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});r.setPixelRatio(Math.min(devicePixelRatio||1,1.55));
  const world=new T.Scene(),hemi=new T.HemisphereLight(0xf2f7ff,0xb4ab96,1.9),sun=new T.DirectionalLight(0xffe7bd,2.4);
  world.add(hemi,sun,sun.target);world.fog=new T.Fog(0xd8e4e1,75,265);
  r.shadowMap.enabled=true;r.shadowMap.type=T.PCFShadowMap;sun.castShadow=true;
  sun.shadow.mapSize.set(1024,1024);Object.assign(sun.shadow.camera,{left:-62,right:62,top:60,bottom:-60,near:1,far:160});sun.shadow.bias=-.0005;sun.shadow.normalBias=.07;
  const camera=new T.PerspectiveCamera(49,1,.12,410),ground=new T.Mesh(new T.PlaneGeometry(10500,1450),kit.mat(0xb1bda4));
  ground.rotation.x=-Math.PI/2;ground.position.set(2410,-.25,0);ground.receiveShadow=true;world.add(ground);
  const sph=new T.IcosahedronGeometry(1,1),chunks=new Map(),actorMeshes=new Map(),chunkLength=88;
  const pos=(x,z,y=0)=>new T.Vector3(x,J.height(x)+y,J.bend(x)+z);
  const angle=x=>Math.atan2(J.bend(x+1)-J.bend(x-1),2);
  function put(obj,x,z,y=0,turn=0){obj.position.copy(pos(x,z,y));obj.rotation.y=-angle(x)+turn}
  const roofs=[0xcabda8,0xaebdb8,0xdacbb5,0xb4c3c1,0xd4b9a4];
  function chunk(num){
    const start=num*chunkLength,group=new T.Group(),dynamicGeo=[];
    function item(x,z,y,l,h,w,c){const m=box(group,0,0,0,l,h,w,c);put(m,x,z,y);return m}
    function ribbon(a,b,left,right,col,dy=.02){
      const pts=[],idx=[],n=Math.max(1,Math.ceil((b-a)/7));
      for(let i=0;i<=n;i++){
        const x=a+(b-a)*i/n,half=J.width(x);
        for(const fn of [left,right])pts.push(...pos(x,fn(half),dy).toArray());
        if(i){const k=i*2;idx.push(k-2,k-1,k,k,k-1,k+1)}
      }
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.setIndex(idx);geo.computeVertexNormals();dynamicGeo.push(geo);
      const m=new T.Mesh(geo,kit.mat(col));m.receiveShadow=true;group.add(m);
    }
    ribbon(start,start+chunkLength,h=>-h-.55,h=>h+.55,0x4d5959);
    for(const sign of [-1,1]){
      ribbon(start,start+chunkLength,h=>sign*h-.06,h=>sign*h+.06,0xe8e5cd,.045);
      ribbon(start,start+chunkLength,h=>sign*.12-.045,h=>sign*.12+.045,0xdac384,.05);
    }
    const kind=J.leg(start+40).kind;
    if(kind==='city'||kind==='suburb'||kind==='alley'){
      for(const sign of [-1,1]){
        const l=h=>sign*(h+.6),rr=h=>sign*(h+(kind==='alley'?1.8:3.9));
        ribbon(start,start+chunkLength,sign>0?l:rr,sign>0?rr:l,0xd3cbb8,.14);
      }
    }
    for(let n=0;n<11;n++){
      const x=start+n*8+2,w=J.width(x);
      for(let off=3.5;off<w-.5;off+=3.5)for(const side of [-1,1])item(x,side*off,.053,3.2,.028,.13,0xf0efdb);
      if(J.height(x)>1){for(const side of [-1,1])item(x+1,side*(w+.6),.51,8.2,.86,.32,0xb5bfba);
        if(n%4===0){const h=J.height(x);item(x,0,-h/2,1.8,h,3.6,0x9ba69f);item(x,0,-.35,2,.65,w*1.75,0xa7b4ad)}}
      if(kind==='motorway'&&n%2===0)for(const side of [-1,1]){item(x,side*(w+1.2),.47,.22,.94,.18,0xaebbb4);item(x+7,side*(w+1.2),.81,16.35,.25,.16,0xa0b1ac)}
    }
    function tree(x,z,i){
      item(x,z,1.4,.32,2.8,.3,0x79684f);
      const m=mesh(group,sph,i%2?0x819a74:0x719184,0,0,0);put(m,x,z,3.5);m.scale.set(1.9,2.15,1.75);
      const m2=mesh(group,sph,0x99ac82,0,0,0);put(m2,x+.6,z+.3,4.35);m2.scale.set(1.3,1.6,1.25);
    }
    for(let i=0;i<4;i++)for(const side of [-1,1]){
      const x=start+11+i*22+(side>0?4:0),hash=Math.abs(num*23+i*17+(side+1)*11),w=J.width(x);
      if((x>69&&x<96)||(x>3490&&x<3565))continue;
      const offset=side*(w+8+(hash%3));
      if(['city','alley','suburb'].includes(kind)||(kind==='rural'&&hash%4===0)){
        const levels=kind==='city'?3+hash%7:kind==='alley'?2+hash%2:1+hash%3;
        const h=levels*2.9,l=12+hash%5;
        item(x,offset,h/2,l,h,8,roofs[hash%5]);item(x,offset,h+.16,l+.5,.34,8.6,0xe8e2cd);
        const front=offset-side*4.05;
        for(let f=0;f<levels;f++){
          for(let wx=-l/2+1.8;wx<l/2-.6;wx+=3.15)item(x+wx,front,1.5+f*2.9,1.9,1.55,.14,f%3===1?0x667e82:0x55767b);
          item(x,front,2.55+f*2.9,l+.1,.17,.32,0xd8d8c8);
        }
        if(kind==='city'||kind==='alley')item(x,front-side*.67,2.35,l-.7,.24,1.5,hash%2?0xa56548:0x597c75);
      }else if(kind==='rural'||kind==='suburb'){
        item(x,side*(w+15),.015,19,.14,17,hash%2?0x9fae67:0xb9b57d);
        for(let q=-7;q<=7;q+=2)item(x+q,side*(w+15),.11,.21,.08,16.8,0x8e9d64);
      }
      if(kind!=='bridge'){
        tree(x+6,side*(w+(kind==='alley'?2.6:2.8)),hash);
        if(i%2===0&&kind!=='rural'){item(x-3,side*(w+1.1),3.1,.14,6.2,.14,0x798b80);item(x-3,side*w,6.16,.43,.16,2.4,0xc0c3aa)}
      }
    }
    if(kind==='bridge'&&J.height(start+40)>7.5){
      const x=start+42;box(group,x,-.13,J.bend(x),12,.12,125,0x727d77);
      for(let z=-55;z<55;z+=6)box(group,x,-.052,J.bend(x)+z,.15,.02,3,0xe2dcc1);
    }
    if(kind==='motorway'&&num%5===0){
      const x=start+52;item(x,11.5,3.3,.3,6.6,.3,0x849992);
      item(x,6.9,6.5,.32,.27,9.4,0x879b93);item(x,6.6,6.05,.25,1.65,6.4,0x396f60);
      for(const z of [5.1,7.5]){item(x-.16,z,6.05,.06,.78,.12,0xf2f0d5);item(x-.16,z,6.39,.06,.14,.52,0xf2f0d5)}
    }
    if(start<=82&&82<start+chunkLength){
      item(85,0,.009,12,.025,65,0x546262);
      for(let z=-7;z<7;z+=.95)item(82,z,.075,3.4,.04,.57,0xece9d6);
      item(77,3.5,.073,.32,.035,6.8,0xf1e8ce);
    }
    if(start<=3520&&3520<start+chunkLength){
      for(let x=3500;x<3560;x+=3.7){
        item(x,-2,.3,2.8,.6,1.9,0xc18852);item(x,-2,.64,1.1,.08,1.92,0xf1d2a1);
      }
    }
    if(start>=4136&&start<4560)ribbon(start,start+chunkLength,()=>3.7,()=>5.6,0x969781,.01);
    if(start<=4818&&4818<start+chunkLength){item(4817,3,.04,18,.03,4.2,0x667970);item(4821.9,2.8,.08,.22,.06,2.8,0xe7dcad)}
    batch(group);group.traverse(m=>{if(m.isMesh){m.receiveShadow=true;m.castShadow=true}});world.add(group);return {group,dynamicGeo};
  }
  const ego=car(0xc76336);world.add(ego);
  const rear=[],arrows=[];
  const cabin=new T.Group();world.add(cabin);
  box(cabin,1.48,.9,0,1.35,.15,1.84,0xc76336);
  box(cabin,1,.98,0,.72,.18,1.91,0x30403a);
  const wheel=mesh(cabin,new T.TorusGeometry(.21,.029,8,28),0x283830,.87,1.13,-.32);
  wheel.rotation.y=Math.PI/2;box(cabin,.87,1.10,-.32,.05,.06,.35,0x49564d);
  function bulb(g,x,y,z,l,h,w,base){
    const light=new T.Mesh(new T.BoxGeometry(l,h,w),new T.MeshBasicMaterial({color:base}));light.position.set(x,y,z);g.add(light);return light;
  }
  for(const sign of [-1,1]){
    rear.push(bulb(ego,-2.245,.8,sign*.64,.05,.17,.42,0xa43b32));
    arrows.push(bulb(ego,-2.25,.78,sign*.88,.055,.18,.13,0xa77339));
  }
  const lamp=new T.Group();world.add(lamp);put(lamp,84,7.7);box(lamp,0,2.8,0,.17,5.6,.17,0x566861);box(lamp,0,5.5,-3.8,.17,.2,7.8,0x566861);
  box(lamp,0,5.1,-7,.4,1.4,.55,0x34413d);
  const lenses=[0,1,2].map(i=>bulb(lamp,-.24,5.54-i*.44,-7,.08,.29,.32,0x343d35));
  const bgCars=[0x719198,0xcab896,0x7f9e89,0x90a5ae];
  function model(a){
    let g;
    if(['ped','officer','bike'].includes(a.kind)){
      g=human(a.kind==='bike');
      if(a.kind==='officer'){
        const arm=new T.Group();arm.position.set(0,1.32,.2);g.add(arm);box(arm,0,.32,0,.13,.67,.14,0xf6dd79);g.userData.arm=arm;
        box(g,0,1.26,0,.39,.22,.48,0xe5d36a);
      }
    }else if(a.kind==='post'){g=new T.Group();cyl(g,0,.35,0,.21,.7,0xc87645);cyl(g,0,.48,0,.22,.12,0xffe3a7)}
    else{g=car(a.id==='A2'?0x629aa5:a.id==='A3'?0xc4a863:bgCars[a.id.charCodeAt(0)%4],a.kind==='truck');
      g.userData.brakeLights=[-.63,.63].map(z=>bulb(g,a.kind==='truck'?-3.15:-2.25,.82,z,.04,.15,.34,0x994434));
      g.userData.ind=bulb(g,-2.24,.82,-.85,.1,.18,.22,0xac834e)}
    g.traverse(m=>{if(m.isMesh)m.castShadow=true});world.add(g);return g;
  }
  const rainGeo=new T.BufferGeometry(),rainPos=new Float32Array(900);
  rainGeo.setAttribute('position',new T.BufferAttribute(rainPos,3));const rain=new T.LineSegments(rainGeo,new T.LineBasicMaterial({color:0xc9e4eb,transparent:true,opacity:.65}));rain.frustumCulled=false;world.add(rain);
  const target=new T.Vector3();let orbit=.24,drag;
  canvas.onpointerdown=e=>{drag={x:e.clientX,angle:orbit};canvas.setPointerCapture(e.pointerId)};
  canvas.onpointermove=e=>{if(drag){orbit=drag.angle+.008*(e.clientX-drag.x);canvas.dispatchEvent(new Event('orbit'))}};
  canvas.onpointerup=canvas.onpointercancel=()=>drag=null;
  const feeds=Array.from({length:4},()=>({cam:new T.PerspectiveCamera(126,1,.13,70),rt:new T.WebGLRenderTarget(256,256)}));
  const stitch=new T.Scene(),flat=new T.OrthographicCamera(-1,1,1,-1,0,1);
  const uniforms={aspect:{value:1},origin:{value:new T.Vector3()},yaw:{value:0}};
  feeds.forEach(({rt},i)=>{uniforms['tex'+i]={value:rt.texture};uniforms['vp'+i]={value:new T.Matrix4()}});
  const samples=feeds.map((_,i)=>`{vec4 q=vp${i}*vec4(w,1.);vec2 f=q.xy/q.w;float weight=q.w>0.?max(0.,1.-max(abs(f.x),abs(f.y))):0.;col+=texture2D(tex${i},f*.5+.5).rgb*weight;total+=weight;}`).join('');
  const shader=new T.ShaderMaterial({uniforms,vertexShader:'varying vec2 v; void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',fragmentShader:`
    varying vec2 v;uniform float aspect,yaw;uniform vec3 origin;
    ${feeds.map((_,i)=>'uniform sampler2D tex'+i+';uniform mat4 vp'+i+';').join('')}
    void main(){vec2 loc=(v-.5)*vec2(16.*aspect,16.);vec3 w=origin+vec3(loc.y*cos(yaw)-loc.x*sin(yaw),0.,loc.y*sin(yaw)+loc.x*cos(yaw));
    vec3 col=vec3(0.);float total=0.;${samples}col=total>.001?col/total:vec3(.10,.14,.13);
    if(abs(loc.x)<.94&&abs(loc.y)<2.2){col=vec3(.80,.39,.18);if(abs(loc.x)<.73&&abs(loc.y-.05)<.83)col=vec3(.20,.29,.29);}
    gl_FragColor=vec4(col,1.);
    #include <colorspace_fragment>
    }`});stitch.add(new T.Mesh(new T.PlaneGeometry(2,2),shader));
  function draw(s,view){
    const w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;
    const size=r.getSize(target);if(size.x!==w||size.y!==h)r.setSize(w,h,false);
    const n=Math.floor(s.x/chunkLength);
    for(const [k,c] of chunks)if(k<n-2||k>n+3){world.remove(c.group);c.group.traverse(m=>{if(m.isInstancedMesh)m.dispose()});c.dynamicGeo.forEach(g=>g.dispose());chunks.delete(k)}
    for(let k=n-2;k<=n+3;k++)if(!chunks.has(k))chunks.set(k,chunk(k));
    const night=s.cfg.time==='night',dusk=s.cfg.time==='evening',wet=s.cfg.weather==='rain',fog=s.cfg.weather==='fog';
    const bg=night?0x455968:dusk?0xe5cbb6:wet?0xaac1c7:0xcadcd9;
    world.background=new T.Color(bg);world.fog.color.setHex(bg);world.fog.near=fog?8:wet?35:75;world.fog.far=fog?80:wet?150:280;
    hemi.intensity=night?.58:dusk?1.3:1.9;sun.intensity=night?.46:wet?1.1:2.05;sun.position.copy(pos(s.x-27,-28,54));sun.target.position.copy(pos(s.x,0));
    put(ego,s.x,s.z,0);ego.rotation.z=Math.atan((J.height(s.x+1)-J.height(s.x-1))/2);
    rear.forEach(m=>m.material.color.setHex(s.a<-.8||s.contact?0xff3328:0xa44032));
    arrows.forEach((m,i)=>m.material.color.setHex((s.turn==='双闪'||s.turn===(i?'右':'左'))&&Math.floor(s.t*2)%2===0?0xffbd46:0x845735));
    for(const g of actorMeshes.values())g.visible=false;
    for(const a of s.actors){
      if(!actorMeshes.has(a.id))actorMeshes.set(a.id,model(a));const g=actorMeshes.get(a.id);g.visible=true;
      put(g,a.x,a.z,0,a.kind==='ped'||a.kind==='officer'?Math.PI/2:a.v<0?Math.PI:0);
      g.userData.brakeLights?.forEach(light=>light.material.color.setHex(a.brake?0xff3228:0x994434));
      if(g.userData.ind)g.userData.ind.material.color.setHex(a.turn&&Math.floor(s.t*2)%2===0?0xffc446:0xab7650);
      if(g.userData.arm)g.userData.arm.rotation.x=s.pose==='hold'?0:1.4+.3*Math.sin(s.t*4);
      g.userData.legs?.forEach((l,i)=>l.rotation.z=Math.abs(a.vz)+Math.abs(a.v)>.15?Math.sin(s.t*6+i*Math.PI)*.45:0);
    }
    lamp.visible=Math.abs(s.x-82)<235;lenses.forEach((m,i)=>m.material.color.setHex(s.light===['红','黄','绿'][i]?[0xff3d34,0xffbd32,0x36ed8a][i]:0x35483d));
    rain.visible=wet;if(wet){for(let i=0;i<150;i++){const x=s.x-23+(i*37)%53,z=J.bend(s.x)-18+(i*19)%39,y=J.height(s.x)+16-(s.t*11+i*.83)%16;rainPos.set([x,y,z,x+.16,y-.72,z+.06],i*6)}rainGeo.attributes.position.needsUpdate=true}
    ego.visible=view==='chase';cabin.visible=view==='driver';put(cabin,s.x,s.z);const yaw=angle(s.x),p=pos(s.x,s.z);
    if(view==='surround'){
      for(const [i,{cam,rt}] of feeds.entries()){
        const a=yaw+i*Math.PI/2,dx=Math.cos(a),dz=Math.sin(a);
        cam.position.copy(p).add(new T.Vector3(dx*(i%2?.68:1.45),1.4,dz*(i%2?.68:1.45)));
        cam.lookAt(cam.position.x+dx*3,cam.position.y-2.65,cam.position.z+dz*3);cam.updateMatrixWorld();
        uniforms['vp'+i].value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
        r.setRenderTarget(rt);r.render(world,cam);
      }
      r.setRenderTarget(null);uniforms.origin.value.copy(p);uniforms.yaw.value=yaw;uniforms.aspect.value=w/h;r.render(stitch,flat);
    }else{
      camera.aspect=w/h;camera.fov=view==='driver'?66:49;camera.updateProjectionMatrix();
      if(view==='driver'){camera.position.copy(pos(s.x+.46,s.z-.32,1.48));target.copy(pos(s.x+24,s.z-.32,1.24))}
      else{camera.position.copy(pos(s.x-Math.cos(orbit)*15,s.z+Math.sin(orbit)*15,6.8));target.copy(pos(s.x+7,s.z,1))}
      camera.lookAt(target);r.render(world,camera);
    }
    ego.visible=true;
  }
  return {draw};
}
