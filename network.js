// Road centre lines use metres in a common east/south coordinate system.
const Network=(()=>{
 const nodes={garage:[0,0,'小区车库'],gate:[55,0,'小区出口'],school:[145,0,'实验小学'],west:[145,-83,'西街路口'],round:[255,-83,'青禾环岛'],service:[330,-140,'服务区'],toll:[420,-83,'收费站'],merge:[490,-150,'匝道合流'],exit:[800,-150,'隧道出口'],village:[855,0,'溪口村'],square:[972,0,'村口广场'],lot:[1010,62,'东侧停车场'],market:[860,100,'集市停车场'],alley:[255,0,'榆巷'],south:[385,57,'南堤路'],cafe:[335,-25,'餐厅']};
 const roads=[];
 function add(id,a,b,name,type,via=[],speed=9,delay=0){
   const coords=[nodes[a],...via,nodes[b]].map(p=>p.slice(0,2));
   const pts=[coords[0]];
   // Round vertices with quadratic arcs; retain exact junction endpoints.
   for(let i=1;i<coords.length-1;i++){
     const prev=coords[i-1],mid=coords[i],next=coords[i+1],r=Math.min(13,dist(prev,mid)*.4,dist(mid,next)*.4);
     const lerp=(p,k)=>p.map((x,j)=>mid[j]+(x-mid[j])*k);
     const l=lerp(prev,r/dist(prev,mid)),u=lerp(next,r/dist(mid,next));
     pts.push(l);for(let j=1;j<=9;j++){const t=j/9;pts.push(l.map((x,k)=>x*(1-t)**2+2*mid[k]*t*(1-t)+u[k]*t*t))}
   }
   pts.push(coords.at(-1));let len=0;const marks=[0];
   for(let i=1;i<pts.length;i++){len+=dist(pts[i],pts[i-1]);marks.push(len)}
   roads.push({id,a,b,name,type,speed,delay,pts,marks,len});
 }
 function dist(a,b){return Math.hypot(a[0]-b[0],a[1]-b[1])}
 add('bay','garage','gate','地下车库出口','garage',[[9,0],[20,0],[26,-8],[44,-8]],3);
 add('school','gate','school','学府路','school',[],7);
 add('cross','school','west','松荫路','cross',[],9);
 add('ring','west','round','环岛西入口','ring',[[210,-83],[216,-69],[229,-65],[242,-71]],7);
 add('direct','school','alley','榆巷会车区','alley',[],5);
 add('tidal','alley','south','南堤潮汐车道','tidal',[[331,0],[345,55]],14);
 add('levee','south','village','沿河便道','levee',[[553,57],[693,36],[752,0]],12,19);
 add('join','alley','round','北巷','alley',[],5);
 add('fast','round','toll','环城大道','avenue',[],13);
 add('station','round','service','补能站入口','station',[[281,-112],[315,-140]],7);
 add('stationOut','service','toll','服务区出口','cross',[[384,-140],[403,-100]],10);
 add('meal','round','cafe','餐厅支路','cross',[[280,-25]],7);
 add('mealOut','cafe','toll','东街','cross',[[397,-25]],9);
 add('ramp','toll','merge','收费匝道','ramp',[[445,-83],[458,-123],[471,-150]],10);
 add('express','merge','exit','跨河桥 · 山岭隧道','express',[[560,-162],[624,-162],[676,-150]],21);
 add('off','exit','village','出口连接线','off',[[826,-149],[855,-97]],12);
 add('farm','village','square','溪口村道','farm',[],7);
 add('park','square','lot','目的地泊位','park',[[1009,0],[1010,49]],4);
 add('market','village','market','集市入口','park',[[853,62],[860,85]],4);
 // Local streets form connected blocks around the school and the western bus terminus.
 Object.assign(nodes,{library:[55,-83,'区图书馆'],clinic:[55,-167,'社区门诊'],north:[145,-167,'公交首末站'],garden:[226,-167,'北苑公园']});
 add('librarySt','gate','library','书院南街','cross',[],5,18);
 add('campusSt','library','west','校园北街','cross',[],6,8);
 add('clinicSt','library','clinic','健康路','cross',[],6);
 add('northSt','clinic','north','公交场站路','cross',[],7);
 add('busSt','west','north','松荫北路','cross',[],6);
 add('parkSt','north','garden','北苑路','cross',[],7);
 add('gardenSt','garden','round','公园东路','cross',[[254,-158],[255,-108]],6,15);
 let remote=typeof referenceRoad==='undefined'?null:referenceRoad;
 try{const cached=JSON.parse(sessionStorage.getItem('atlasRemote'));if(cached?.steps?.length)remote=cached}catch{}
 if(remote){
   const origin=[13.38882,52.517034],project=([lon,lat])=>[1450+(lon-origin[0])*111320*Math.cos(origin[1]*Math.PI/180),500-(lat-origin[1])*111320];
   for(const [i,st] of remote.steps.entries()){
     const coords=st.coords.map(project).filter((p,i,a)=>!i||dist(p,a[i-1])>.05);if(coords.length<2)continue;
     const a='osm'+i,b='osm'+(i+1);nodes[a]=[...coords[0],i?'网络路口 '+i:'网络示例起点'];nodes[b]=[...coords.at(-1),'网络示例终点'];
     add('net'+i,a,b,st.name||'网络路段','network',coords.slice(1,-1),8);
   }
 }
 const byId=Object.fromEntries(roads.map(e=>[e.id,e]));
 function sample(e,d,lat=0){
   d=Math.max(0,Math.min(e.len,d));let i=e.marks.findIndex((x,i)=>i>0&&x>=d);if(i<1)i=e.pts.length-1;
   const a=e.pts[i-1],b=e.pts[i],ang=Math.atan2(b[1]-a[1],b[0]-a[0]),frac=(d-e.marks[i-1])/(e.marks[i]-e.marks[i-1]);
   const f=d/e.len;
   let h=0;if(e.type==='garage')h=-3*(1-(1-Math.cos(Math.PI*Math.max(0,Math.min(1,(f-.22)/.7))))/2);if(e.type==='ramp')h=4*(1-Math.cos(Math.PI*f));if(e.type==='express')h=8*(1-Math.min(1,Math.max(0,(f-.45)/.23)));
   if(e.id==='off')h=3.8*Math.sin(Math.PI*f)**2;
   return {x:a[0]+frac*(b[0]-a[0])-Math.sin(ang)*lat,z:a[1]+frac*(b[1]-a[1])+Math.cos(ang)*lat,h,ang};
 }
 function plan(from,to,blocked,costs){
   const cost={[from]:0},prev={},open=[from],seen=new Set();
   while(open.length){open.sort((a,b)=>cost[a]-cost[b]);const node=open.shift();if(seen.has(node))continue;seen.add(node);if(node===to)break;
     for(const e of roads.filter(r=>r.a===node&&!blocked.includes(r.id))){
       const v=cost[node]+e.len/e.speed+e.delay+(costs[e.id]||0);
       if(v<(cost[e.b]??Infinity)){cost[e.b]=v;prev[e.b]=e;open.push(e.b)}
     }
   }
   const route=[];let n=to;while(prev[n]){route.unshift(prev[n].id);n=prev[n].a}return {route,cost:cost[to]??Infinity};
 }
 return {nodes,roads,byId,sample,plan};
})();
