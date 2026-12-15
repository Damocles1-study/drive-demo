// This estimator receives visible detections only. Keep a separate instance per replay.
export function pedestrianMemory(steps) {
  const tracks=new Map()
  return (visible,tick)=>{
    for(const {type,id,x,pz} of visible){
      if(type!=='ped')continue
      const last=tracks.get(id)
      const consecutive=last?.tick===tick-1
      tracks.set(id,{id,type,x,pz,tick,vx:consecutive?x-last.x:0,vz:consecutive?pz-last.pz:0})
    }
    const predicted=[]
    for(const [id,a] of tracks){
      const age=tick-a.tick
      if(age>steps)tracks.delete(id)
      else if(age>0)predicted.push({type:a.type,id,x:a.x+a.vx*age,pz:a.pz+a.vz*age})
    }
    return predicted
  }
}
