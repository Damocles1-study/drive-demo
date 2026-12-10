// An orthographic drawing of the test strip. All geometry uses metres.
function drawWorld(canvas,s,topView) {
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(devicePixelRatio||1,2);
  if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  }
  const g=canvas.getContext('2d');
  g.setTransform(dpr,0,0,dpr,0,0);
  g.fillStyle='#dce3d7';g.fillRect(0,0,w,h);
  const scale=Math.min(w/100,h/(topView?45:40));
  const center=-24;
  function project(x,y,z=0){
    x-=center;
    return topView?[w*.5+x*scale,h*.51+y*scale]:
      [w*.5+(x*.92-y*.46)*scale,h*.53+(x*.23+y*.53-z*.89)*scale];
  }
  function poly(points,fill,stroke) {
    g.beginPath();
    points.forEach(([x,y,z],i)=>{const [a,b]=project(x,y,z);if(i)g.lineTo(a,b);else g.moveTo(a,b)});
    g.closePath();g.fillStyle=fill;g.fill();
    if(stroke){g.strokeStyle=stroke;g.lineWidth=.65;g.stroke()}
  }
  function rect(x,y,l,b,color,z=0){poly([[x,y,z],[x+l,y,z],[x+l,y+b,z],[x,y+b,z]],color)}
  function box(x,y,z,l,b,t,roof,front,side){
    poly([[x+l,y,z],[x+l,y+b,z],[x+l,y+b,z+t],[x+l,y,z+t]],side);
    poly([[x,y+b,z],[x+l,y+b,z],[x+l,y+b,z+t],[x,y+b,z+t]],front);
    rect(x,y,l,b,roof,z+t);
  }
  // Survey grid, access aprons, verges and two asphalt lanes.
  for(let i=-140;i<100;i+=5){rect(i,-66,.045,150,'#c2cbbb');rect(-160,i,290,.045,'#c2cbbb')}
  rect(-100,-19,160,11,'#cbd2c5');rect(-100,-6,160,12,'#a6afa0');
  rect(-100,-5,160,10,'#53625c');rect(-100,-4.6,160,.12,'#ede9c9');rect(-100,4.5,160,.12,'#ede9c9');
  for(let i=-100;i<66;i+=6)rect(i,-.08,3,.16,'#e1d9b0');
  const reach=Math.min(-s.x,s.scene==='open'?42:12);
  poly([[s.x,2.15],[s.x+reach,0.55],[s.x+reach,3.8]],'#779f90');
  for(let i=0;i<5;i++)rect(.15+i*1.7,.25,.85,4.1,'#d6ab7a');
  rect(0,.15,.22,4.4,'#fcda98');
  // Low industrial buildings along the far service road.
  for(const [x,l,height] of [[-69,17,5],[-48,13,7],[-24,15,4.6],[6,19,6.2]]){
    rect(x+1,-19,l+1,8,'#b5bdae');
    box(x,-23,0,l,9,height,'#e8e6d6','#b0b6a9','#8d9a8c');
    box(x-.25,-23.25,height,l+.5,9.5,.32,'#f1eee1','#bac1b1','#9ba899');
    for(let j=1;j<l-2;j+=3)poly([[x+j,-13.98,2],[x+j+2,-13.98,2],[x+j+2,-13.98,3.4],[x+j,-13.98,3.4]],'#607b73');
    for(let j=1;j<l-3;j+=4)box(x+j,-21,height+.32,3,2,.35,'#879b91','#72887c','#657a70');
  }
  function tree(x,y){
    const [a,b]=project(x,y,3.3);
    box(x-.13,y-.13,0,.26,.26,3.5,'#807d65','#81795e','#635e4d');
    g.beginPath();g.ellipse(a,b,scale*1.5,scale*(topView?1.5:2.1),-.18,0,Math.PI*2);g.fillStyle='#839b80';g.fill();
    g.beginPath();g.ellipse(a-scale*.35,b-scale*.32,scale*.96,scale*1.37,-.18,0,Math.PI*2);g.fillStyle='#9caf91';g.fill();
  }
  for(let i=-80;i<40;i+=9)tree(i,-8.5);
  if(s.scene==='blind'){
    box(-11,-4.15,0,8,2.7,3.4,'#9caeb6','#607d88','#485e68');
    box(-3,-4.05,0,2.3,2.5,2.45,'#afc0c2','#798e94','#63777a');
    for(let i=-10.6;i<-3;i+=.8)box(i,-1.42,.55,.06,.04,2.45,'#b0bdbe','#91a5a8','#708389');
  }
  for(let i=0;i<3;i++){
    const y=.5+i*1.55;
    box(.2,y,0,.35,.35,1.1,'#c37347','#86482d','#613f30');
  }
  box(.18,.45,.68,.35,3.6,.55,'#f8cc92','#ae603b','#dc7745');
  // The car body ends at s.x, matching the measured bumper position.
  const x=s.x-4.4;
  rect(x-.12,1.16,4.8,2.18,'#44564f');
  box(x,1.2,.22,4.4,1.85,.75,'#e99a5d','#b95b31','#924b2e');
  box(x+.85,1.36,.97,2.14,1.53,.57,'#eebb83','#536966','#566e69');
  rect(x+1.1,1.45,1.34,1.32,'#dd874b',1.55);
  function tag(x,y,z,label,color){
    const [a,b]=project(x,y,z);g.font='bold 11px Menlo, monospace';
    const tw=g.measureText(label).width+12;
    g.fillStyle=color;g.fillRect(a-tw/2,b-19,tw,17);g.fillRect(a,b-3,1,5);
    g.fillStyle='#fff9ed';g.textAlign='center';g.fillText(label,a,b-7);
  }
  tag(.3,-.3,2,'施工线','#86522e');tag(x+1.8,2,2.2,'EGO','#9e4d28');
  for(let i=-75;i<40;i+=10){rect(i,6.3,.13,1,'#829282');const [a,b]=project(i,9);g.fillStyle='#66766c';g.font='10px Menlo, monospace';g.textAlign='center';g.fillText(i+' m',a,b)}
}
