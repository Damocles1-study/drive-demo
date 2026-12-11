const DriveChecks=(()=>{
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
 return {contact};
})();
