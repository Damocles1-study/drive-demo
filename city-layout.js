// Site footprints and road envelopes share the navigation coordinate system (metres).
const CityLayout = (() => {
  const width = e => ['express','avenue','ramp'].includes(e.type) ? 7 : e.type === 'alley' ? 3.3 : 3.65;
  const parks=[{x:191,z:-136,l:41,w:28,name:'北苑公园'},{x:95,z:-46,l:27,w:20,name:'校园绿地'}];
  const sites = [], reserved = [[9,0,22],[330,-138,12],[335,-24,12],[229,-82,22],[145,0,15],[55,0,14],[855,0,14],[972,0,12],[942,12,11],[330,-130,12],[335,-15,12]];
  for(const park of parks)reserved.push([park.x,park.z,Math.hypot(park.l,park.w)/2]);
  const segments = Network.roads.flatMap(e => e.pts.slice(1).map((b,i) => ({a:e.pts[i], b, margin:width(e)+2.2})));
  function clearance(x,z,{a,b,margin}) {
    const dx=b[0]-a[0], dz=b[1]-a[1];
    const u=Math.min(1,Math.max(0,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz || 1)));
    return Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz)-margin;
  }
  function free(x,z,r) {
    return segments.every(s=>clearance(x,z,s)>r) && reserved.every(([a,b,t])=>Math.hypot(x-a,z-b)>r+t);
  }
  for(const e of Network.roads) {
    if(['garage','ring','ramp','express','park','network'].includes(e.type))continue;
    const rural=['off','farm','levee'].includes(e.type);
    for(let d=14,i=0;d<e.len-8;d+=rural?33:19,i++)for(const side of [-1,1]){
      const l=rural?10:12,w=rural?7:8,r=Math.hypot(l,w)/2+.6;
      const p=Network.sample(e,d,side*(width(e)+13));
      if(!free(p.x,p.z,r))continue;
      const h=rural?4:6+((i*17+e.id.length*5)%5)*2.7;
      sites.push({...p,l,w,h,side,rural,shop:e.type==='farm'||e.type==='school'||e.type==='alley'});
      reserved.push([p.x,p.z,r]);
    }
  }
  return {sites,parks,width,free};
})();
