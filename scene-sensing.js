// Quantities are in the same east/south metre frame as Network and the 3D meshes.
// A ray returns its first intersected vertical surface at sensor height.
function createSceneSensing(Network) {
  const tiles = new Map(), cell = 40, count = 33;
  let stageEdge, additions = [];
  const catalog = new Map();
  function register(id,name,height,rings,index) {
    const building={id,name:name||'街旁建筑',height,rings};
    catalog.set(id,building);
    if(height<1.5)return;
    for(const ring of rings)for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i],[xx,zz]=ring[(i+1)%ring.length];
      const side={x,z,dx:xx-x,dz:zz-z,building};
      for(let col=Math.floor(Math.min(x,xx)/cell);col<=Math.floor(Math.max(x,xx)/cell);col++)
        for(let row=Math.floor(Math.min(z,zz)/cell);row<=Math.floor(Math.max(z,zz)/cell);row++){
          const key=col+','+row;if(!index.has(key))index.set(key,[]);index.get(key).push(side);
        }
    }
  }
  ShanghaiData.buildings.forEach(([h,n,r],i)=>register('B'+(i+1),n,h,r,tiles));
  const generated = new Map();
  function prepare(){
    if(stageEdge===Network.roads[0])return;
    stageEdge=Network.roads[0];generated.clear();
    for(const b of additions)catalog.delete(b.id);additions=[];
    if(Network.route.imagery)return;
    // Low-detail corridors have illustrative buildings, spaced clear of all drivable segments.
    const segments=Network.roads.flatMap(e=>e.pts.slice(1).map((b,i)=>[e.pts[i],b]));
    for(const e of Network.roads)for(let d=28;d<e.len-14;d+=55){
      const p=Network.sample(e,d,Math.floor(d/55)%2?-22:22);
      if(Math.abs(p.x)<1220&&Math.abs(p.z)<1040)continue;
      if(additions.some(b=>Math.hypot(p.x-b.x,p.z-b.z)<20))continue;
      if(segments.some(([a,b])=>{
        const dx=b[0]-a[0],dz=b[1]-a[1],t=Math.max(0,Math.min(1,((p.x-a[0])*dx+(p.z-a[1])*dz)/(dx*dx+dz*dz||1)));
        return Math.hypot(p.x-a[0]-t*dx,p.z-a[1]-t*dz)<17;
      }))continue;
      const id='S'+(additions.length+1),h=7+3*(additions.length%4);
      const ring=[[-7,-5],[7,-5],[7,5],[-7,5]].map(([u,v])=>[p.x+u*Math.cos(p.ang)-v*Math.sin(p.ang),p.z+u*Math.sin(p.ang)+v*Math.cos(p.ang)]);
      register(id,'示意街楼',h,[ring],generated);additions.push({...p,id,h});
    }
  }
  function nearby(p,r){
    const sides=new Set();
    for(let x=Math.floor((p.x-r)/cell);x<=Math.floor((p.x+r)/cell);x++)
      for(let z=Math.floor((p.z-r)/cell);z<=Math.floor((p.z+r)/cell);z++){
        const key=x+','+z;
        for(const edge of tiles.get(key)||[])sides.add(edge);
        for(const edge of generated.get(key)||[])sides.add(edge);
      }
    return sides;
  }
  function cast(p,dx,dz,r,sides){
    let distance=r,building=null;
    for(const e of sides){
      const det=dx*e.dz-dz*e.dx;if(Math.abs(det)<1e-8)continue;
      const x=e.x-p.x,z=e.z-p.z,t=(x*e.dz-z*e.dx)/det,u=(x*dz-z*dx)/det;
      if(t>.03&&t<distance&&u>=0&&u<=1){building=e.building;distance=t}
    }
    return {distance,building};
  }
  function motorRange(p,dx,dz,a){
    const cs=Math.cos(a.ang),sn=Math.sin(a.ang),x=p.x-a.x,z=p.z-a.pz;
    const big=a.type!=='car';
    let lo=0,hi=Infinity;
    for(const [origin,dir,size] of [[x*cs+z*sn,dx*cs+dz*sn,big?3.15:2.2],[-x*sn+z*cs,-dx*sn+dz*cs,big?1.1:.96]]){
      if(Math.abs(dir)<1e-8){if(Math.abs(origin)>size)return Infinity;continue}
      const a=(-size-origin)/dir,b=(size-origin)/dir;
      lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));if(hi<lo)return Infinity;
    }
    return lo;
  }
  function scan(s,p,r,sides){
    const rays=[],faces=new Map(),motors=s.actors.filter(a=>['car','truck','ambulance','fire'].includes(a.type));
    let corner=null;
    for(let i=0;i<count;i++){
      const angle=(i/(count-1)-.5)*2.16,dx=Math.cos(p.ang+angle),dz=Math.sin(p.ang+angle);
      let {distance,building}=cast(p,dx,dz,r,sides),actor=null;
      for(const a of motors){const t=motorRange(p,dx,dz,a);if(t<distance){distance=t;actor=a.id;building=null}}
      const ray={x:p.x+dx*distance,z:p.z+dz*distance,distance,id:building?.id||actor};
      rays.push(ray);
      if(building){
        if(!faces.has(building.id)||faces.get(building.id).distance>distance)faces.set(building.id,ray);
        if(Math.abs(angle)<.72&&distance<18&&(!corner||distance<corner.distance))corner=ray;
      }
    }
    return {origin:p,rays,faces:[...faces.values()].sort((a,b)=>a.distance-b.distance),corner};
  }
  return {prepare,nearby,cast,motorRange,scan,catalog,get additions(){prepare();return additions}};
}
