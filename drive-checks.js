function createDriveChecks(Network) {
 const sizes={cone:[.5,.5],fire:[6.3,2.2],ambulance:[6.3,2.2],car:[4.4,1.92],truck:[6.25,2.2],bike:[1.7,.66],ebike:[1.7,.66],ped:[.48,.48],child:[.36,.36],officer:[.5,.5],dog:[.9,.42],cow:[1.9,.76],crate:[1,1.5]};
 function contact(p,actor,width){
   const size=sizes[actor.type];if(!size||Math.abs(p.h-actor.y)>1.8)return false;
   const dx=actor.x-p.x,dz=actor.pz-p.z;if(Math.hypot(dx,dz)>6.5)return false;
   return [p.ang,p.ang+Math.PI/2,actor.ang,actor.ang+Math.PI/2].every(a=>{
     const ego=2.25*Math.abs(Math.cos(a-p.ang))+width*.5*Math.abs(Math.sin(a-p.ang));
     const other=.5*(size[0]*Math.abs(Math.cos(a-actor.ang))+size[1]*Math.abs(Math.sin(a-actor.ang)));
     return Math.abs(dx*Math.cos(a)+dz*Math.sin(a))<ego+other-.035;
   });
 }
 // Project all four corners onto the current straight road cross-section.
 function laneEnvelope(e,d,p,body){
   const q=Network.section(e,d),ref=Network.sample(e,d,q.center);
   const sn=Math.sin(ref.ang),cs=Math.cos(ref.ang),angle=p.ang-ref.ang;
   const lateral=-(p.x-ref.x)*sn+(p.z-ref.z)*cs;
   const width=body==='suv'?2.05:1.92;
   const extent=2.25*Math.abs(Math.sin(angle))+width/2*Math.abs(Math.cos(angle));
   const straight=[-3,0,3].every(n=>{
     const section=Network.section(e,d+n),tangent=Network.drivingPoint(e,d+n);
     return section===q&&Math.cos(tangent.ang-ref.ang)>.9999&&Math.abs(-(tangent.x-ref.x)*sn+(tangent.z-ref.z)*cs)<.03;
   })&&d>=3&&d<=e.len-3;
   return {width,lateral,angle,left:q.laneWidth/2+lateral-extent,right:q.laneWidth/2-lateral-extent,straight,section:q};
 }
 return {contact,laneEnvelope,sizes};
}
