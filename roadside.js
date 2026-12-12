// All distances use the same east/south metre frame as the driving mesh.
function createRoadside(Network) {
  const cell = 48;
  const survey = new Map(), junctions = new Map();
  let stage, corridor;
  function insert(grid, x0, z0, x1, z1, feature) {
    for (let x=Math.floor(x0/cell); x<=Math.floor(x1/cell); x++)
      for (let z=Math.floor(z0/cell); z<=Math.floor(z1/cell); z++) {
        const key=x+','+z;
        if (!grid.has(key)) grid.set(key,[]);
        grid.get(key).push(feature);
      }
  }
  function distance(x,z,a,b) {
    const dx=b[0]-a[0], dz=b[1]-a[1];
    const f=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
    return Math.hypot(x-a[0]-f*dx,z-a[1]-f*dz);
  }
  function addSegment(grid,a,b,half) {
    const pad=half+4;
    insert(grid,Math.min(a[0],b[0])-pad,Math.min(a[1],b[1])-pad,
      Math.max(a[0],b[0])+pad,Math.max(a[1],b[1])+pad,{a,b,half});
  }
  function polygonBlocks(rings,x,z,r) {
    let inside=false;
    for (const ring of rings) for(let i=0,j=ring.length-1;i<ring.length;j=i++) {
      const a=ring[i],b=ring[j];
      if(distance(x,z,a,b)<=r)return true;
      if((a[1]>z)!==(b[1]>z) && x<a[0]+(z-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside;
    }
    return inside;
  }
  for(const rings of [...ShanghaiData.asphalt,...ShanghaiData.water,...ShanghaiData.buildings.map(b=>b[2])]){
    const xs=rings[0].map(p=>p[0]),zs=rings[0].map(p=>p[1]);
    insert(survey,Math.min(...xs)-4,Math.min(...zs)-4,Math.max(...xs)+4,Math.max(...zs)+4,{rings});
  }
  const nodes=new Map(), foot=new Set(['footway','pedestrian','cycleway','path']);
  for(const [type,,width,,pts] of ShanghaiData.roads)for(let i=1;i<pts.length;i++){
    const a=pts[i-1],b=pts[i];
    addSegment(survey,a,b,width/2);
    if(foot.has(type))continue;
    for(const [p,q] of [[a,b],[b,a]]){
      const key=p.join(',');
      if(!nodes.has(key))nodes.set(key,{p,arms:new Map()});
      nodes.get(key).arms.set(q.join(','),{width,ang:Math.atan2(q[1]-p[1],q[0]-p[0])});
    }
  }
  // OSM signal nodes usually mark the intersection, rather than the physical mast.
  for(const p of ShanghaiData.signals){
    let best=6,match;
    for(const node of nodes.values()){
      if(node.arms.size<3)continue;
      const gap=Math.hypot(p[0]-node.p[0],p[1]-node.p[1]);
      if(gap<best){best=gap;match=node}
    }
    if(match)junctions.set(match.p.join(','),match);
  }
  function clear(x,z,r) {
    if(stage!==Network.roads[0]){
      stage=Network.roads[0];corridor=new Map();
      for(const edge of Network.roads)edge.sections.forEach((section,i)=>
        addSegment(corridor,edge.pts[i],edge.pts[i+1],section.width/2));
    }
    const key=Math.floor(x/cell)+','+Math.floor(z/cell);
    for(const grid of Network.surveyFrame?[corridor,survey]:[corridor]){
      for(const f of grid.get(key)||[]){
        if(f.rings?polygonBlocks(f.rings,x,z,r):distance(x,z,f.a,f.b)<=f.half+r)return false;
      }
    }
    return true;
  }
  function planSignals(skipped){
    const signals=[];
    if(!Network.surveyFrame)return signals;
    let start=0,lastStation=-Infinity;
    for(const edge of Network.roads){
      for(let i=1;i<edge.pts.length;i++){
        const a=edge.pts[i-1],b=edge.pts[i],len=edge.marks[i]-edge.marks[i-1];
        const ax=(b[0]-a[0])/len,az=(b[1]-a[1])/len,ang=Math.atan2(az,ax);
        // OSRM may simplify a straight segment or round coordinates differently.
        const hits=[];
        for(const node of junctions.values()){
          const dx=node.p[0]-a[0],dz=node.p[1]-a[1];
          const along=dx*ax+dz*az;
          if(along<=0 || along>len+.15 || Math.abs(dx*az-dz*ax)>2)continue;
          hits.push({node,along:Math.min(along,len)});
        }
        hits.sort((a,b)=>a.along-b.along);
        for(const {node,along} of hits){
          const [x,z]=node.p,station=edge.marks[i-1]+along;
          const skip=reason=>skipped?.push({node:x+','+z,station:start+station,reason});
          if(start+station-lastStation<15){skip('信号间距不足 15 米');continue}
          const arms=[...node.arms.values()];
          if(!arms.some(a=>Math.cos(a.ang-ang)<-.9)){skip('进口朝向不符');continue}
          const cross=arms.filter(a=>Math.abs(Math.sin(a.ang-ang))>.4);
          if(!cross.length){skip('没有符合角度的横向道路');continue}
          const depth=Math.max(...cross.map(a=>a.width/(2*Math.abs(Math.sin(a.ang-ang)))));
          const d=station-depth-4;
          if(d<3){skip('停止线距本路段起点不足 3 米');continue}
          const half=edge.sections[i-1].width/2;
          const p=farPole(x,z,ang,depth,half);
          if(!p){skip('灯杆净空不足');continue}
          signals.push({edge,d,reverse:station+depth+4,p,x,z,offset:Math.floor(x+z)%38});
          lastStation=start+station;
        }
      }
      start+=edge.len;
    }
    return signals;
  }
  function farPole(x,z,ang,depth,half){
    const ax=Math.cos(ang),az=Math.sin(ang);
    for(const side of [1,-1]){
      for(let forward=depth+1;forward<=depth+12;forward++){
        for(let lateral=half+1;lateral<=half+6;lateral++){
          const px=x+forward*ax-side*lateral*az,pz=z+forward*az+side*lateral*ax;
          if(clear(px,pz,.35))return {x:px,z:pz,ang};
        }
      }
    }
    return null;
  }
  return {clear,planSignals};
}
