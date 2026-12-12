// Meshes and the navigation canvas share the same exterior and interior rings.
const District = (() => {
  const footTypes=new Set(['footway','pedestrian','path','cycleway']);
  const paths=new WeakMap();
  function path(rings){
    if(paths.has(rings))return paths.get(rings);
    const p=new Path2D();
    for(const ring of rings){ring.forEach(([x,z],i)=>i?p.lineTo(x,z):p.moveTo(x,z));p.closePath()}
    paths.set(rings,p);return p;
  }
  function paint(g,scale,mx,mz,w,h){
    g.save();g.translate(w/2,h/2);g.scale(scale,scale);g.translate(-mx,-mz);
    const fill=(rings,color)=>{g.fillStyle=color;g.fill(path(rings),'evenodd')};
    for(const [items,col] of [[ShanghaiData.water,'#9bbdc9'],[ShanghaiData.grass,'#b6c7a9'],[ShanghaiData.walk,'#e8e4d9'],[ShanghaiData.asphalt,'#fbfaf7']])for(const r of items)fill(r,col);
    for(const [,name,r] of ShanghaiData.buildings){fill(r,name?'#c3bab0':'#cfcac1');if(scale>.65){g.strokeStyle='#b5b1aa';g.lineWidth=.65/scale;g.stroke(path(r))}}
    g.restore();
  }
  function labels(g,pt,w,h,scale){
    const used=[];
    function label(x,z,name,angle=0,landmark=false){
      if(!name)return;const [a,b]=pt(x,z),width=g.measureText(name).width;
      if(a<width/2||a>w-width/2||b<24||b>h-18||used.some(q=>Math.abs(q[0]-a)<(width+q[2])/2+10&&Math.abs(q[1]-b)<23))return;
      used.push([a,b,width]);g.save();g.translate(a,b);g.rotate(Math.cos(angle)<0?angle+Math.PI:angle);
      g.lineWidth=3;g.strokeStyle='#eceae2';g.strokeText(name,0,0);g.fillStyle=landmark?'#536c55':'#515b65';g.fillText(name,0,0);g.restore();
    }
    g.font='11px system-ui';g.textAlign='center';
    for(const [type,name,, ,pts] of ShanghaiData.roads){if(!name||footTypes.has(type))continue;const a=pts[0],b=pts.at(-1);if(Math.hypot(a[0]-b[0],a[1]-b[1])*scale>65)label((a[0]+b[0])/2,(a[1]+b[1])/2,name,Math.atan2(b[1]-a[1],b[0]-a[0]))}
    for(const [,name,r] of ShanghaiData.buildings){const p=r[0];if(name&&scale>.35)label(p.reduce((v,q)=>v+q[0],0)/p.length,p.reduce((v,q)=>v+q[1],0)/p.length,name.slice(0,32),0,true)}
  }
  function geometry(T,group){
    function surface(polys,y,color){
      const vertices=[];
      for(const rings of polys){
        const loops=rings.map(r=>r.map(([x,z])=>new T.Vector2(x,z)));
        const list=loops.flat();
        for(const triangle of T.ShapeUtils.triangulateShape(loops[0],loops.slice(1)))for(const i of triangle)vertices.push(list[i].x,y,list[i].y);
      }
      if(!vertices.length)return;
      const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
      const mat=new T.MeshBasicMaterial({color,side:T.DoubleSide});
      if(polys===ShanghaiData.asphalt){
        const cv=document.createElement('canvas');cv.width=cv.height=128;
        const ctx=cv.getContext('2d'),grain=ctx.createImageData(128,128);let seed=21;
        for(let i=0;i<grain.data.length;i+=4){
          seed=(Math.imul(seed,1664525)+1013904223)>>>0;
          const v=207+(seed>>>27);grain.data.set([v,v,v,255],i);
        }
        ctx.putImageData(grain,0,0);const texture=new T.CanvasTexture(cv);
        texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.colorSpace=T.SRGBColorSpace;
        const uv=[];for(let i=0;i<vertices.length;i+=3)uv.push(vertices[i]/3,vertices[i+2]/3);
        geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));mat.map=texture;
      }
      group.add(new T.Mesh(geo,mat));
    }

    surface(ShanghaiData.asphalt,.02,0x576269);surface(ShanghaiData.walk,.032,0xcac7bc);surface(ShanghaiData.water,.004,0x76a5b5);surface(ShanghaiData.grass,.008,0x9db494);
    // Dashed lane dividers stop before each street junction.
    const markings=[],centrelines=[],junctions=new Map();
    for(const [type,,width,,pts] of ShanghaiData.roads){
      if(footTypes.has(type))continue;
      for(let i=0;i<pts.length;i++){
        const key=pts[i].join(','),entry=junctions.get(key)||{degree:0,width:0};
        entry.degree+=(i>0)+(i<pts.length-1);entry.width=Math.max(width,entry.width);junctions.set(key,entry);
      }
    }
    function inset(p,endpoint){
      const node=junctions.get(p.join(','));
      return node.degree>2?node.width/2+1.5:endpoint?4:0;
    }
    for(const [type,,width,one,pts] of ShanghaiData.roads){
      if(footTypes.has(type)||width<5.9)continue;
      const lanes=Routes.crossSection(width,one).count;
      for(let n=1;n<pts.length;n++){
       const a=pts[n-1],b=pts[n],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
       const start=inset(a,n===1),end=len-inset(b,n===pts.length-1);
       if(end<=start)continue;
       if(!one){
         for(const offset of [-.13,.13])for(const [along,side] of [[start,-.055],[end,-.055],[end,.055],[start,-.055],[end,.055],[start,.055]]){
           centrelines.push(a[0]+along*dx/len-(offset+side)*dz/len,.055,a[1]+along*dz/len+(offset+side)*dx/len);
         }
       }
       for(let lane=1;lane<lanes;lane++)for(let d=start;d<end-.2;d+=8){
        const offset=lane*width/lanes-width/2;if(!one&&Math.abs(offset)<.2)continue;
        for(const [along,side] of [[0,-.07],[2.8,-.07],[2.8,.07],[0,-.07],[2.8,.07],[0,.07]]){
         markings.push(a[0]+Math.min(end,d+along)*dx/len-(offset+side)*dz/len,.052,a[1]+Math.min(end,d+along)*dz/len+(offset+side)*dx/len);
        }
       }
      }
    }
    const centre=new T.BufferGeometry();centre.setAttribute('position',new T.Float32BufferAttribute(centrelines,3));
    group.add(new T.Mesh(centre,new T.MeshBasicMaterial({color:0xe6bd65,side:T.DoubleSide})));
    const stripes=new T.BufferGeometry();stripes.setAttribute('position',new T.Float32BufferAttribute(markings,3));
    group.add(new T.Mesh(stripes,new T.MeshBasicMaterial({color:0xe7e3d3,side:T.DoubleSide})));
    const facade=document.createElement('canvas');facade.width=96;facade.height=96;const g=facade.getContext('2d');
    g.fillStyle='#ded6c9';g.fillRect(0,0,96,96);g.fillStyle='#bab4a8';g.fillRect(0,88,96,8);
    for(const x of [15,55]){g.fillStyle='#ece6d9';g.fillRect(x-3,12,31,62);g.fillStyle='#617984';g.fillRect(x,15,25,54);g.fillStyle='#94a5a7';g.fillRect(x,16,9,50);g.fillStyle='#d2cec2';g.fillRect(x+11,15,2,54);g.fillRect(x,34,25,3);g.fillRect(x-4,70,33,4)}
    const tex=new T.CanvasTexture(facade);tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.colorSpace=T.SRGBColorSpace;
    const tiles=new Map(),wallMat=new T.MeshLambertMaterial({map:tex,vertexColors:true,side:T.DoubleSide});
    for(const building of ShanghaiData.buildings){
      const [x,z]=building[2][0][0],key=Math.floor(x/130)+','+Math.floor(z/130);
      if(!tiles.has(key))tiles.set(key,[]);tiles.get(key).push(building);
    }
    for(const buildings of tiles.values()){
    const vert=[],uv=[],colors=[],roofVerts=[];

    for(const [h,,rings] of buildings){
      const tint=new T.Color([0xd4c6b5,0xd7d6cd,0xeae2d2,0xcfb8a3][Math.abs(Math.round(rings[0][0][0]))%4]);
      const loops=rings.map(r=>r.map(([x,z])=>new T.Vector2(x,z))),list=loops.flat();
      for(const tri of T.ShapeUtils.triangulateShape(loops[0],loops.slice(1)))for(const i of tri)roofVerts.push(list[i].x,h,list[i].y);
      for(const loop of rings)for(let i=0;i<loop.length;i++){
        const a=loop[i],b=loop[(i+1)%loop.length],u=Math.max(1,Math.round(Math.hypot(b[0]-a[0],b[1]-a[1])/4.8)),v=Math.max(1,Math.round(h/3.5));
        for(const [pt,y,s,t] of [[a,0,0,0],[b,0,u,0],[b,h,u,v],[a,0,0,0],[b,h,u,v],[a,h,0,v]]){
          vert.push(pt[0],y,pt[1]);uv.push(s,t);colors.push(tint.r,tint.g,tint.b);
        }
      }
    }
    const walls=new T.BufferGeometry();for(const [name,arr,size] of [['position',vert,3],['uv',uv,2],['color',colors,3]])walls.setAttribute(name,new T.Float32BufferAttribute(arr,size));walls.computeVertexNormals();
    group.add(new T.Mesh(walls,wallMat));
    const roof=new T.BufferGeometry();roof.setAttribute('position',new T.Float32BufferAttribute(roofVerts,3));
    group.add(new T.Mesh(roof,new T.MeshBasicMaterial({color:0xa09d97,side:T.DoubleSide})));
    }
  }
  return {geometry,paint,labels,footTypes};
})();
