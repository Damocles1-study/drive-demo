// Draw the online base map in the same east/south coordinates as the route overlay.
const NavigationTiles=(()=>{
 const cache=new Map(),size=256;
 function paint(g,w,h,x,z,scale){
   const [lon,lat]=Network.geo([x,z]);
   const level=Math.max(3,Math.min(19,Math.round(Math.log2(156543*Math.cos(lat*Math.PI/180)*scale))));
   const n=2**level,rad=lat*Math.PI/180;
   const cx=(lon+180)/360*n,cy=(1-Math.asinh(Math.tan(rad))/Math.PI)/2*n;
   const width=40075016.7*Math.cos(rad)/n*scale;
   for(let i=Math.floor(cx-w/width/2);i<=Math.floor(cx+w/width/2);i++)
    for(let j=Math.floor(cy-h/width/2);j<=Math.floor(cy+h/width/2);j++){
      const key=[level,i,j].join('/');let tile=cache.get(key);
      if(!tile){tile=new Image(size,size);tile.src='https://tile.openstreetmap.org/'+key+'.png';cache.set(key,tile);
        if(cache.size>100)cache.delete(cache.keys().next().value)}
      if(tile.complete&&tile.naturalWidth)g.drawImage(tile,w/2+(i-cx)*width,h/2+(j-cy)*width,width+.4,width+.4);
    }
 }
 return {paint};
})();
