function createNetwork(route, stage=0, sector) {
  let stages,project,geo;
  const roads=[],nodes={},byId={};
  function install(nextRoute,at=0){
   if(!stages||route!==nextRoute)stages=Routes.stages(nextRoute);route=nextRoute;
   stage=Math.max(0,Math.min(stages.length-1,at));roads.length=0;
   for(const obj of [nodes,byId])for(const key of Object.keys(obj))delete obj[key];
   const [lon,lat]=stages[stage][0].coords[0],scale=111320*Math.cos(lat*Math.PI/180);
   const near=Math.abs(lon-121.4665)<.06&&Math.abs(lat-31.227)<.05;
   project=near?Routes.project:([x,y])=>[8000+(x-lon)*scale,8000+(lat-y)*111320];
   geo=near?Routes.geo:([x,z])=>[lon+(x-8000)/scale,lat-(z-8000)/111320];
   for(const step of stages[stage]){
    // Install the active local map into the persistent world frame.
    // Adjacent sectors supply overlap for corner tangents and long-range traffic.
    const local=sector?.map.roads[roads.length-sector.start];
    const pts=local?local.pts.map(q=>sector.map.surveyFrame&&near?[...q]:project(sector.map.geo(q))):step.coords.map(project);
    if(local&&(pts.length!==step.coords.length||pts.some((q,i)=>{
      const [x,z]=project(step.coords[i]);
      return Math.hypot(q[0]-x,q[1]-z)>.05;
    })))throw Error('Sector geometry mismatch');
    const marks=[0];
    for(let i=1;i<pts.length;i++)marks.push(marks.at(-1)+Math.hypot(pts[i][0]-pts[i-1][0],pts[i][1]-pts[i-1][1]));
    const i=roads.length,a='osm'+i,b='osm'+(i+1),id='net'+i;
    nodes[a]=[...pts[0],i?'导航节点':'起点'];nodes[b]=[...pts.at(-1),'终点'];
    const edge={id,a,b,pts,marks,len:marks.at(-1),name:step.name||'未命名道路',type:'network',speed:10,delay:0,ids:step.ids};
    edge.sections=pts.slice(1).map((b,k)=>Routes.sectionFor(step.ids?.[k],pts[k],b,step.name));
    edge.index=i;roads.push(edge);byId[id]=edge;
  }
  }
  install(route,stage);
  function segmentIndex(e,d){
    let l=1,r=e.marks.length-1;while(l<r){const m=(l+r)>>1;if(e.marks[m]<d)l=m+1;else r=m}
    return l;
  }
  function section(e,d){return e.sections[segmentIndex(e,d)-1]}
  function sample(e,d,lat=0){
    d=Math.max(0,Math.min(e.len,d));const l=segmentIndex(e,d);
    const a=e.pts[l-1],b=e.pts[l],f=(d-e.marks[l-1])/(e.marks[l]-e.marks[l-1]||1),ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
    return {x:a[0]+(b[0]-a[0])*f-Math.sin(ang)*lat,z:a[1]+(b[1]-a[1])*f+Math.cos(ang)*lat,h:0,ang};
  }
  // Round each polyline vertex in lane coordinates, including joins between named roads.
  function laneSample(edge,d,lat=0,trim=false){
    d=Math.max(0,Math.min(edge.len,d));
    const i=segmentIndex(edge,d),a=edge.pts[i-1],b=edge.pts[i],len=edge.marks[i]-edge.marks[i-1];
    const along=d-edge.marks[i-1],atStart=along<len/2;
    const prev=roads[edge.index-1],next=edge===roads[edge.index]?roads[edge.index+1]:undefined;
    const other=atStart?(edge.pts[i-2]||prev?.pts.at(-2)):(edge.pts[i+1]||next?.pts[1]);
    const centered=typeof lat==='function',current=edge.sections[i-1];
    const offset=centered?lat(current):lat;
    if(!other)return sample(edge,d,offset);
    const v=atStart?a:b, before=atStart?other:a, after=atStart?b:other;
    const incoming=Math.atan2(v[1]-before[1],v[0]-before[0]), outgoing=Math.atan2(after[1]-v[1],after[0]-v[0]);
    const neighbor=atStart?(edge.sections[i-2]||prev?.sections.at(-1)):(edge.sections[i]||next?.sections[0]);
    // Keep sharp connectors inside the junction of narrow streets.
    const turnWidth=Math.min(current.width,neighbor.width);
    const reach=Math.cos(outgoing-incoming)<.75?Math.min(8,turnWidth*1.25):8;
    const radius=Math.min(trim&&offset*Math.sin(outgoing-incoming)>.5?5:reach,.49*Math.hypot(v[0]-before[0],v[1]-before[1]),.49*Math.hypot(after[0]-v[0],after[1]-v[1]));
    const delta=atStart?along:along-len;
    if(Math.abs(delta)>=radius)return sample(edge,d,offset);
    const u=(1+delta/radius)/2,w=1-u;
    const ax=Math.cos(incoming),az=Math.sin(incoming),bx=Math.cos(outgoing),bz=Math.sin(outgoing);
    const adjacent=centered?lat(neighbor):offset;
    const startOffset=atStart?adjacent:offset,endOffset=atStart?offset:adjacent;
    const x0=v[0]-radius*ax-startOffset*az,z0=v[1]-radius*az+startOffset*ax;
    const x3=v[0]+radius*bx-endOffset*bz,z3=v[1]+radius*bz+endOffset*bx;
    // Cubic endpoint tangents match the two straight lane segments.
    const handle=radius*2/3, x1=x0+handle*ax,z1=z0+handle*az,x2=x3-handle*bx,z2=z3-handle*bz;
    const blend=(a,b,c,d)=>w*w*w*a+3*w*w*u*b+3*w*u*u*c+u*u*u*d;
    const tangent=(a,b,c,d)=>w*w*(b-a)+2*w*u*(c-b)+u*u*(d-c);
    return {x:blend(x0,x1,x2,x3),z:blend(z0,z1,z2,z3),h:0,ang:Math.atan2(tangent(z0,z1,z2,z3),tangent(x0,x1,x2,x3))};
  }
  const forwardLane=q=>q.center,reverseLane=q=>-q.center;
  function drivingPoint(edge,d,reverse=false){return laneSample(edge,d,reverse?reverseLane:forwardLane)}
  function plan(from,to){const i=roads.findIndex(e=>e.a===from),j=roads.findIndex(e=>e.b===to);
    const path=i<0||j<i?[]:roads.slice(i,j+1);return {route:path.map(e=>e.id),cost:path.reduce((v,e)=>v+e.len/e.speed,0)}}
  return {get surveyFrame(){return project===Routes.project},get project(){return project},get route(){return route},get stage(){return stage},get stages(){return stages},get geo(){return geo},install,nodes,roads,byId,sample,section,drivingPoint,laneSample,plan};
}
