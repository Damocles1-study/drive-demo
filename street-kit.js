function streetKit(T){
  const cube=new T.BoxGeometry(1,1,1), cache=new Map();
  function mat(color){if(!cache.has(color))cache.set(color,new T.MeshLambertMaterial({color}));return cache.get(color)}
  function mesh(group,geo,color,x,y,z){const m=new T.Mesh(geo,mat(color));m.position.set(x,y,z);group.add(m);return m}
  function box(g,x,y,z,l,h,w,c){const m=mesh(g,cube,c,x,y,z);m.scale.set(l,h,w);return m}
  const wheelGeo=new T.CylinderGeometry(1,1,1,14);
  function cyl(g,x,y,z,r,h,c){const m=mesh(g,wheelGeo,c,x,y,z);m.scale.set(r,h,r);return m}
  function car(color,large=false){
    const g=new T.Group();
    box(g,0,.64,0,large?6.2:4.4,.78,large?2.18:1.86,color);
    if(large){
      box(g,-.58,1.78,0,4.95,1.85,2.12,0xa6babb);
      box(g,2.05,1.42,0,1.55,1.02,2.0,color);
      box(g,2.84,1.57,0,.03,.49,1.68,0x486267);
    }else{
      // Tapered cabin with sloping front and rear glass.
      const verts=[[-1.36,1,-.85],[1.37,1,-.85],[.74,1.6,-.68],[-.87,1.6,-.68],
        [-1.36,1,.85],[1.37,1,.85],[.74,1.6,.68],[-.87,1.6,.68]];
      const shape=new T.BufferGeometry();shape.setAttribute('position',new T.Float32BufferAttribute(verts.flat(),3));
      shape.setIndex([0,3,2,0,2,1,4,5,6,4,6,7,1,2,6,1,6,5,0,4,7,0,7,3,3,7,6,3,6,2]);
      shape.computeVertexNormals();const glass=new T.Mesh(shape,new T.MeshLambertMaterial({color:0x354e56,side:T.DoubleSide}));g.add(glass);
      box(g,-.065,1.60,0,1.62,.06,1.37,color);
      for(const z of [-.8,.8])box(g,-.17,1.27,z,.1,.54,.055,color);
    }
    for(const z of [-.96,.96])for(const x of (large?[-2.1,2.1]:[-1.36,1.38])){
      const wheel=cyl(g,x,.4,z,.4,.19,0x253132);wheel.rotation.x=Math.PI/2;
      const hub=cyl(g,x,.4,z*1.08,.19,.13,0x9ca5a0);hub.rotation.x=Math.PI/2;
    }
    for(const z of [-.65,.65]){
      box(g,large?3.12:2.21,.77,z,.045,.16,.39,0xfff0bf);
      box(g,large?-3.12:-2.21,.77,z,.045,.18,.43,0xb74535);
    }
    return g;
  }
  function limb(g,a,b,r,c){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),mid=start.clone().lerp(end,.5);
    const m=cyl(g,mid.x,mid.y,mid.z,r,start.distanceTo(end),c);
    m.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),end.sub(start).normalize());return m;
  }
  function human(bike){
    const g=new T.Group(),base=bike?.45:0;
    const head=mesh(g,new T.SphereGeometry(.2,12,10),0xcd997a,0,1.60+base,0);
    box(g,0,1.11+base,0,.35,.62,.46,bike?0xc2a041:0xac5747);
    if(bike){
      const ring=new T.TorusGeometry(.33,.05,8,20);
      for(const x of [-.57,.57])mesh(g,ring,0x303d3c,x,.36,0);
      for(const [a,b] of [[[-.57,.36,0],[0,.7,0]],[[0,.7,0],[.57,.36,0]],[[0,.7,0],[-.1,1,0]],[[-.1,1,0],[-.57,.36,0]],[[.57,.36,0],[.38,1.2,0]]])limb(g,a,b,.045,0x526f65);
      head.scale.set(1.17,.94,1.05);
    }
    const legs=[];
    for(const k of [-1,1]){
      const leg=new T.Group();leg.position.set(0,.86+base,k*.13);g.add(leg);
      limb(leg,[0,0,0],[bike?.23:0,-.39,0],.095,0x344346);
      limb(leg,[bike?.23:0,-.39,0],[.025,bike?-.7:-.79,0],.08,0x435052);legs.push(leg);
      limb(g,[0,1.31+base,k*.26],[bike?.4:.1,.9+base,k*.23],.075,0xbf8c71);
    }
    g.userData.legs=legs;return g;
  }
  function batch(group){
    group.updateMatrixWorld(true);
    const batches=new Map();
    for(const m of [...group.children]){
      if(!(m.isMesh&&m.geometry&&m.material))continue;
      const key=m.geometry.uuid+m.material.uuid;
      if(!batches.has(key))batches.set(key,[]);
      batches.get(key).push(m);
    }
    for(const list of batches.values()){
      if(list.length<2)continue;
      const ins=new T.InstancedMesh(list[0].geometry,list[0].material,list.length);
      list.forEach((m,i)=>{m.updateMatrix();ins.setMatrixAt(i,m.matrix);group.remove(m)});group.add(ins);
    }
  }
  // Group static city furniture by spatial tile so distant instances can be culled together.
  function batchCity(group){
    group.updateMatrixWorld(true);
    const tiles=new Map(),neutral=new T.MeshLambertMaterial({color:0xffffff});
    for(const m of [...group.children]){
      if(!m.isMesh||!m.material.isMeshLambertMaterial||m.material.transparent||m.material.map)continue;
      const key=Math.floor(m.position.x/84)+','+Math.floor(m.position.z/84)+','+m.geometry.uuid;
      if(!tiles.has(key))tiles.set(key,[]);
      tiles.get(key).push(m);
    }
    for(const list of tiles.values()){
      if(list.length<2)continue;
      const instances=new T.InstancedMesh(list[0].geometry,neutral,list.length);
      list.forEach((m,i)=>{m.updateMatrix();instances.setMatrixAt(i,m.matrix);instances.setColorAt(i,m.material.color);group.remove(m)});
      instances.computeBoundingSphere();group.add(instances);
    }
  }
  return {box,cyl,mesh,mat,car,human,batch,batchCity};
}
