// Offline graph and online itineraries share WGS84 longitude/latitude coordinates.
const Routes = (() => {
  const origin=[121.4665,31.227], metres=111320, east=metres*Math.cos(origin[1]*Math.PI/180);
  const project=([lon,lat])=>[(lon-origin[0])*east,(origin[1]-lat)*metres];
  const geographic=([x,z])=>[origin[0]+x/east,origin[1]-z/metres];
  const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
  const segments=[], graph=new Map(), foot=new Set(['footway','path','cycleway','pedestrian']);
  function link(a,b,id,name,length){
    if(!graph.has(a))graph.set(a,[]);
    graph.get(a).push({a,b,id,name,length});
  }
  function addRoad(name,one,pts,width=9,way){
    for(let i=1;i<pts.length;i++){
      const a=pts[i-1],b=pts[i],length=distance(a,b);if(length<.2)continue;
      const id=segments.length,from=a.join(','),to=b.join(',');
      segments.push({a,b,from,to,length,one,width,way,part:i,name:name||'街区支路',id});
      link(from,to,id,name,length);if(!one)link(to,from,id,name,length);
    }
  }
  for(const [way,[type,name,width,one,pts]] of ShanghaiData.roads.entries())if(!foot.has(type))addRoad(name,one,pts,width,way);
  const localCount=segments.length;
  const inSurvey=p=>Math.abs(p[0]-origin[0])<.0127&&Math.abs(p[1]-origin[1])<.0092;
  function snap(ll,regional){
    const p=project(ll);let best=null;
    for(let i=regional?localCount:0;i<(regional?segments.length:localCount);i++){
      const s=segments[i];
      const dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1];
      const f=Math.min(1,Math.max(0,((p[0]-s.a[0])*dx+(p[1]-s.a[1])*dz)/s.length**2));
      const at=[s.a[0]+dx*f,s.a[1]+dz*f],gap=distance(at,p);
      if(!best||gap<best.gap)best={...s,at,gap,f};
    }
    if(!regional&&best.gap>180)throw Error('此点超出上海离线路网，请切换联网地图或在覆盖区内选点。');
    return best;
  }
  function offline(start,end,memory={}){
    const regional=!inSurvey(start)||!inSurvey(end);
    if(regional&&segments.length===localCount)for(const [name,pts] of MainlandRoads)addRoad(name,0,pts.map(project));
    const a=snap(start,regional),b=snap(end,regional),pending=new Set(['start']),cost={start:0},prev={};
    const extra=new Map();
    function add(from,to,id,name,length){if(!extra.has(from))extra.set(from,[]);extra.get(from).push({a:from,b:to,id,name,length})}
    add('start',a.to,a.id,a.name,(1-a.f)*a.length);
    if(!a.one)add('start',a.from,a.id,a.name,a.f*a.length);
    add(b.from,'end',b.id,b.name,b.length*b.f);
    if(!b.one)add(b.to,'end',b.id,b.name,b.length*(1-b.f));
    if(a.id===b.id&&(!a.one||b.f>=a.f))add('start','end',a.id,a.name,distance(a.at,b.at));
    while(pending.size){
      let u=null;for(const v of pending)if(u===null||cost[v]<cost[u])u=v;
      pending.delete(u);if(u==='end')break;
      for(const e of [...(graph.get(u)||[]),...(extra.get(u)||[])]){
        const weight=e.length*(1+(Number(memory[e.id])||0)),c=cost[u]+weight;
        if(c>=(cost[e.b]??Infinity))continue;cost[e.b]=c;prev[e.b]=e;pending.add(e.b);
      }
    }
    if(!prev.end||cost.end<6)throw Error('两点过近或单行道不连通，请移动一个端点。');
    const edges=[];for(let n='end';n!=='start';n=prev[n].a)edges.unshift(prev[n]);
    const pt=k=>geographic(k==='start'?a.at:k==='end'?b.at:k.split(',').map(Number));
    const steps=[];
    for(const e of edges){
      if(e.length<.02)continue;const name=e.name||'街区支路';
      if(steps.at(-1)?.name!==name)steps.push({name,coords:[pt(e.a)],ids:[]});
      steps.at(-1).coords.push(pt(e.b));steps.at(-1).ids.push(e.id);
    }
    return {source:regional?'大陆离线干线概图':'上海离线街图',steps,start,end,snaps:[a.gap,b.gap]};
  }
  function random(){
    const seed=new Uint32Array(2);
    for(let i=0;i<100;i++){
      crypto.getRandomValues(seed);
      const [a,b]=Array.from(seed,n=>geographic(segments[n%localCount].a));
      try{const route=offline(a,b);if(route.steps.length>=3&&route.steps.length<=9)return route}catch{}
    }
    return offline([121.46,31.23],[121.478,31.22]);
  }
  // Each stage fits in memory for scrubbing. Coordinates at stage boundaries are shared.
  function stages(route){
    const result=[[]];let length=0,part;
    for(const step of route.steps){
      part=null;
      for(let i=1;i<step.coords.length;i++){
        let a=step.coords[i-1];const b=step.coords[i],total=distance(project(a),project(b));
        const pieces=Math.max(1,Math.ceil(total/450));
        for(let j=1;j<=pieces;j++){
          const f=j/pieces,q=step.coords[i-1].map((v,k)=>v+(b[k]-v)*f);
          const d=distance(project(a),project(q));if(d<.03)continue;
          if(length>1400){result.push([]);length=0;part=null}
          if(!part){part={name:step.name,coords:[a],ids:[]};result.at(-1).push(part)}
          part.coords.push(q);if(step.ids)part.ids.push(step.ids[i-1]);length+=d;a=q;
        }
      }
    }
    if(route.continuous&&(canJoin(route)||route.relay===true&&!route.trackingLesson))return [result.flat()];
    return result;
  }
  function canJoin(route){
    return route.source==='上海离线街图'&&!route.trackingLesson&&route.steps.every(s=>
      s.ids?.length===s.coords.length-1&&s.ids.every(id=>Number.isInteger(id)&&id>=0&&id<localCount)&&
      s.coords.every(([x,y])=>Math.abs(x-origin[0])<.06&&Math.abs(y-origin[1])<.05));
  }
  function crossSection(width,one){
    const count=width<5.9?1:one?Math.max(1,Math.round(width/3.2)):2*Math.max(1,Math.round(width/7));
    const laneWidth=width/count,center=(Math.floor(count/2)+.5)*laneWidth-width/2;
    return {width,one:!!one,count,laneWidth,center};
  }
  function sectionFor(id,a,b,name){
    let segment=segments[id];
    if(!segment&&Math.abs(a[0])<1250&&Math.abs(a[1])<1050){
      // Older lessons and online routes can lack OSM IDs. Match position and tangent once.
      const x=(a[0]+b[0])/2,z=(a[1]+b[1])/2,ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
      let best=4;
      for(let i=0;i<localCount;i++){
        const s=segments[i],dx=s.b[0]-s.a[0],dz=s.b[1]-s.a[1];
        const alignment=(dx*Math.cos(ang)+dz*Math.sin(ang))/s.length;
        if((s.one?alignment:Math.abs(alignment))<.90)continue;
        const f=Math.max(0,Math.min(1,((x-s.a[0])*dx+(z-s.a[1])*dz)/s.length**2));
        const score=Math.hypot(x-s.a[0]-f*dx,z-s.a[1]-f*dz)+(s.name===name?0:1);
        if(score<best){best=score;segment=s}
      }
    }
    return crossSection(segment?.width||9,segment?.one||false);
  }
  function roadWidth(edge,d){return Network.section(edge,d).width}
  function surveySegments(){
    return segments.slice(0,localCount).map(({id,a,b,width,one,way,part})=>({
      id,way,part,a:[...a],b:[...b],...crossSection(width,one)
    }));
  }
  return {surveySegments,canJoin,roadWidth,crossSection,sectionFor,geo:geographic,project,offline,random,stages};
})();
