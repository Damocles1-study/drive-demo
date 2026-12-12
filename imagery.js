// World Imagery XYZ tiles and route geometry both use WGS84 geographic coordinates.
const RouteImagery = (() => {
  const url='https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
  const credit='Esri, Vantor, Earthstar Geographics, and the GIS User Community';
  function ground(T,scene,onLoad){
    const zoom=17,n=2**zoom,tiles=new Set(),loader=new T.TextureLoader();
    let closed=false,loaded=0,failed=0,redraw=0;
    const status=document.getElementById('imageryCredit');
    status.hidden=false;
    function update(){
      if(!closed)status.textContent=(loaded?'影像地表':failed===tiles.size?'影像不可用 · 简化地表':'影像加载中')+' · '+credit;
    }
    const corner=(x,y)=>Network.project([x/n*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/n)))*180/Math.PI]);
    for(const edge of Network.roads){
      for(let d=0;d<edge.len+80;d+=80){
        const p=Network.sample(edge,d),[lon,lat]=Network.geo([p.x,p.z]);
        const x=Math.floor((lon+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n);
        for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)tiles.add(i+','+j);
      }
    }
    update();
    for(const key of tiles){
      const [x,y]=key.split(',').map(Number),a=corner(x,y),b=corner(x+1,y+1);
      loader.load(url.replace('{z}',zoom).replace('{x}',x).replace('{y}',y),texture=>{
        if(closed){texture.dispose();return}
        texture.colorSpace=T.SRGBColorSpace;
        const mesh=new T.Mesh(new T.PlaneGeometry(b[0]-a[0],b[1]-a[1]),new T.MeshBasicMaterial({map:texture}));
        mesh.rotation.x=-Math.PI/2;mesh.position.set((a[0]+b[0])/2,-.035,(a[1]+b[1])/2);
        scene.add(mesh);loaded++;update();
        if(!redraw)redraw=requestAnimationFrame(()=>{redraw=0;onLoad()});
      },undefined,()=>{failed++;update()});
    }
    return {close(){closed=true;cancelAnimationFrame(redraw);status.hidden=true}};
  }
  return {url,credit,ground};
})();
