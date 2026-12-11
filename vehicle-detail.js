// Vehicle coordinates: +X forward, +Y up, +Z towards the passenger side.
function buildVehicle(T,k) {
  const root=new T.Group(),shell=new T.Group(),cabin=new T.Group(),wheels=[];
  root.add(shell,cabin);
  const B=(g,x,y,z,l,h,w,c)=>k.box(g,x,y,z,l,h,w,c);
  function profile(g,points,width,color,opacity=1) {
    const shape=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)));
    const geo=new T.ExtrudeGeometry(shape,{depth:width,bevelEnabled:true,bevelSize:.042,bevelThickness:.04,bevelSegments:2});
    geo.translate(0,0,-width/2);
    const m=new T.Mesh(geo,new T.MeshPhongMaterial({color,shininess:68,transparent:opacity<1,opacity,depthWrite:opacity===1}));
    g.add(m);return m;
  }
  profile(shell,[[-2.28,.48],[-2.23,.88],[-1.75,1.01],[.84,1.04],[2.1,.88],[2.27,.69],[2.23,.43],[-1.94,.4]],1.71,0xcf603f);
  profile(shell,[[-1.65,1.02],[-.93,1.58],[-.61,1.67],[.33,1.64],[1.13,1.02]],1.51,0x558692,.47);
  B(shell,-.28,1.68,0,1.29,.065,1.51,0xd97754);
  for(const z of [-.79,.79]){
    B(shell,-.22,1.32,z,.09,.61,.055,0x29343a);
    B(shell,.0,1.01,z*1.11,2.72,.037,.045,0xc6ccc6);
    for(const x of [-1.0,.34])B(shell,x,.9,z*1.14,.23,.045,.045,0x3f5353);
    B(shell,.78,1.16,z*1.27,.32,.15,.19,0xd66c48);
    B(root,2.22,.77,z*.82,.07,.085,.41,0xfff3d3);
    B(root,-2.25,.77,z*.82,.06,.08,.41,0xdb4333);
  }
  // Split fascia, light signatures and sill lines stay legible from the chase camera.
  for(const sign of [-1,1]){
    B(shell,sign*2.26,.58,0,.075,.19,1.47,0x384748);
    B(shell,sign*2.31,.61,0,.024,.135,.42,0x93b4a8);
    B(shell,sign*2.31,.76,0,.03,.045,1.47,sign>0?0xe0ece5:0x983e34);
    B(shell,0,.48,sign*.896,2.18,.08,.095,0x394749);
    // Pillars follow the rake of the glass.
    B(shell,.76,1.34,sign*.765,.065,.98,.05,0x434f50).rotation.z=.9;
    B(shell,-1.27,1.31,sign*.765,.09,.92,.05,0x61615a).rotation.z=-.91;
    for(const x of [-1.59,-.24,.98])B(shell,x,.76,sign*.901,.012,.39,.016,0x874f40);
  }
  const lidar=k.cyl(shell,-.23,1.81,0,.17,.16,0x314047);
  const cap=k.cyl(shell,-.23,1.91,0,.16,.04,0xd5dbce);
  B(shell,.49,1.53,0,.13,.12,.25,0x203034);
  B(cabin,0,.45,0,4,.13,1.69,0x29383b);
  for(const x of [-.94,.13])for(const z of [-.44,.44]){
    B(cabin,x,.64,z,.72,.22,.60,0xb6a893);
    B(cabin,x-.33,.93,z,.16,.64,.58,0xb8ab99).rotation.z=-.13;
    B(cabin,x-.38,1.31,z,.15,.22,.31,0xb8ab99);
  }
  B(cabin,.81,.99,0,.46,.17,1.57,0x364647);
  const display=B(cabin,.65,1.15,.03,.065,.25,.44,0x55b6ab);
  const cluster=B(cabin,.72,1.13,-.43,.07,.18,.45,0x263537);
  const wheel=new T.Mesh(new T.TorusGeometry(.175,.023,8,24),k.mat(0x263337));
  wheel.rotation.y=Math.PI/2;wheel.position.set(.47,1.04,-.43);cabin.add(wheel);B(wheel,0,0,0,.33,.026,.04,0xacb9b9);
  const compute=B(cabin,-1.67,.68,0,.5,.28,.88,0x457a75);const battery=B(cabin,.05,.34,0,2.6,.12,1.38,0x536a72);const engine=B(cabin,1.46,.69,0,.74,.46,.9,0x616d70);
  for(const x of [-1.42,1.42])for(const z of [-.92,.92]){
    const group=new T.Group();group.position.set(x,.37,z);root.add(group);wheels.push(group);
    const tire=k.cyl(group,0,0,0,.37,.21,0x202b2d);tire.rotation.x=Math.PI/2;
    const hub=k.cyl(group,0,0,Math.sign(z)*.11,.248,.035,0x718382);hub.rotation.x=Math.PI/2;
    for(let n=0;n<5;n++)B(group,0,0,Math.sign(z)*.14,.065,.035,.39,0xdde1da).rotation.set(Math.PI/2,n*Math.PI/5,0);
    k.batch(group);
  }

  return {root,update(s,open,driver=false){display.visible=cluster.visible=wheel.visible=!driver;shell.visible=!open;battery.visible=s.cfg.power==='ev';engine.visible=s.cfg.power==='fuel';lidar.visible=s.cfg.sensor==='fusion';cap.visible=lidar.visible;
    wheel.rotation.order='YXZ';wheel.rotation.z=-(s.steer||0)*8;
    compute.material=k.mat(s.siren?.identified?0xdf9251:s.tracks.length?0x4fa998:0x45625d);
    for(const w of wheels){w.rotation.order='YXZ';w.rotation.y=w.position.x>0?-(s.steer||0):0;w.rotation.z=-s.km*1000/.37}
  }};
}
