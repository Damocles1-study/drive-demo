// Exercise real view entry points on paused ticks. No interpolated or pixel checks.
async function checkConsumers(report) {
  const {runId,stage,count}=report
  const at=i=>runId+'/'+stage+'/'+i
  const visits={}
  const check=(ok,name,i)=>{
    if(!ok)throw Error(at(i)+' '+name)
    visits[name]=(visits[name]||0)+1
  }
  const panel=name=>{
    if($(name).hidden)document.querySelector('[data-panel="'+name+'"]').click()
    if($(name).hidden)throw Error('cannot open '+name)
  }
  const render=scene.draw,paintMap=map,cab=drawCabPreview,algorithm=AlgorithmView.draw,book=BookLab.draw
  let observed={}
  // Record actual arguments. The dual display adds actorTrails to a shallow copy.
  scene.draw=(frame,layout,...rest)=>{
    if(layout==='dual')observed.display=frame
    return render(frame,layout,...rest)
  }
  map=s=>{observed.navigation=s;return paintMap(s)}
  drawCabPreview=s=>{observed.driver=s;return cab(s)}
  AlgorithmView.draw=s=>{observed.algorithm=s;return algorithm(s)}
  BookLab.draw=s=>{observed.book=s;return book(s)}
  try{
    document.querySelector('[data-view="dual"]').click()
    for(const name of ['navigation','algorithm','systems','bookLab']){
      panel(name)
      for(let i=0;i<count;i++){
        playback.seek(i)
        observed={}
        draw(name==='navigation')
        const f=frames[i],ms=Math.round(((f.cfg.elapsed||0)+f.t)*1000),stamp=(ms/1000).toFixed(1)+' s'
        if(playback.cursor.simMs!==ms||playback.cursor.localMs!==Math.round(f.t*1000))
          throw Error(at(i)+' playback time')
        if(name==='navigation'){
          check(observed.driver===f&&$('cabSpeed').textContent===String(Math.round(f.v*3.6))&&
            $('cabGear').textContent===f.gear,'driver',i)
          const display=observed.display
          check(display&&Object.keys(f).every(k=>Object.hasOwn(display,k)&&Object.is(f[k],display[k])),'display',i)
          check(observed.navigation===f&&$('cabRoad').textContent===N.byId[f.id].name,'navigation',i)
        }else if(name==='algorithm'){
          check(observed.algorithm===f&&$('algoTime').textContent===stamp&&
            $('algoAction').textContent.startsWith(f.mode+'。'),'algorithm',i)
        }else if(name==='systems'){
          const hardware=$('hardware').textContent
          check(hardware.includes('估算电池功率'+f.kw.toFixed(2)+' kW')&&
            hardware.includes('纵向加速度'+f.accel.toFixed(2)+' m/s²')&&
            hardware.includes('动力系统电池 '+f.energy.toFixed(1)+'%'),'systems',i)
        }else check(observed.book===f&&$('bookTime').textContent===stamp&&$('bookResult').textContent,'teaching',i)
      }
    }
  }finally{
    scene.draw=render;map=paintMap;drawCabPreview=cab;AlgorithmView.draw=algorithm;BookLab.draw=book
  }
  // Collect the same Blob that would be downloaded, without writing to Downloads.
  const before=replayWindow?.stats.steps
  const click=HTMLAnchorElement.prototype.click
  let download
  try{
    HTMLAnchorElement.prototype.click=function(){download=fetch(this.href).then(r=>r.json())}
    $('export').click()
  }finally{HTMLAnchorElement.prototype.click=click}
  const file=await download
  if(replayWindow?.stats.steps!==before)throw Error('export rebuilt the trip')
  const {trajectory}=file
  if(trajectory.length!==count)throw Error(at(0)+' export length')
  for(const [i,f] of frames.entries()){
    const row={t:f.t,x:f.p.x,z:f.p.z,heading:f.p.ang,gear:f.gear,v:f.v,energy:f.energy,
      road:f.id,mode:f.mode,cloud:f.cloud,signal:f.actual,rules:f.rules}
    check(JSON.stringify(row)===JSON.stringify(trajectory[i]),'export',i)
  }
  return {visits,file}
}
