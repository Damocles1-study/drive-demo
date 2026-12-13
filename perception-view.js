// Independent teaching replay. The scorer and truth overlay run after simulation.
;(()=>{
  const el=id=>document.getElementById(id)
  const lab=el('loopLab'),choice=el('loopCase'),cursor=el('loopTick'),ctx=el('loopPlot').getContext('2d')
  const blue='#285e85',green='#127460',brown='#93512b'
  let frames
  for(const {name,id} of PerceptionLab.cases)choice.add(new Option(name,id))
  choice.value='25'
  function draw(){
    const tick=+cursor.value,{packet,world,action,before}=frames[tick]
    const {scan}=packet
    const X=x=>96+(x-before.x)*12,Y=z=>86+z*12
    function rect(x,y,w,h,color){
      ctx.fillStyle=color
      ctx.fillRect(x,y,w,h)
    }
    function curve(points,color,width,dash=[]){
      ctx.beginPath()
      ctx.strokeStyle=color
      ctx.lineWidth=width
      ctx.setLineDash(dash)
      points.forEach(([x,y],i)=>i?ctx.lineTo(x,y):ctx.moveTo(x,y))
      ctx.stroke()
      ctx.setLineDash([])
    }
    rect(0,0,680,268,'#f3eddf')
    rect(0,20,680,88,'#ded8cc')
    curve([[0,64],[680,64]],'#fff',3,[18,10])
    rect(69,74,54,24,blue)
    if(world.line!==null){
      rect(X(world.line),64,4,44,'#fff')
      rect(X(world.line)-6,113,16,16,{red:'#b13923',yellow:'#b68210',green}[action.light]||'#999')
    }
    if(world.actors.some(a=>a.type==='person'))rect(X(18),Y(2.5),36,5,'#746c60')
    for(const a of world.actors){
      const car=a.type==='car',w=car?54:12,h=car?24:12
      rect(X(a.x)-w/2,Y(a.pz)-h/2,w,h,brown)
    }
    for(const t of action.estimates)t.modes.forEach((m,i)=>{
      curve([t.mean,...m.path].map(p=>[X(p.x),Y(p.z)]),i===t.top?green:'#755684',4,i===t.top?[]:[6,5])
    })
    for(const p of scan?.points||[]){
      ctx.beginPath()
      ctx.arc(X(p.x),Y(p.z),6,0,2*Math.PI)
      ctx.fillStyle=green
      ctx.fill()
      ctx.strokeStyle='#fff'
      ctx.lineWidth=2
      ctx.stroke()
    }
    ctx.font='22px sans-serif'
    ctx.fillStyle=blue
    ctx.fillText('速度  0–10 m/s',16,190)
    ctx.fillText('24 s',608,190)
    curve([[16,250],[664,250]],'#cbbda4',2)
    curve(frames.map((f,i)=>[16+i*648/119,250-f.before.v*5]),blue,4)
    rect(14+tick*648/119,196,4,60,brown)
    el('loopTime').value=(tick*.2).toFixed(1)+' s　'+before.v.toFixed(1)+' m/s'
    const signal=world.line===null?'':(' · 灯态 '+({red:'红',yellow:'黄',green:'绿'}[action.light]||'待测'))
    el('loopState').textContent=(scan?'量测延迟 '+(tick-scan.capture)*200+' ms · '+scan.points.length+' 个检测':'等待首帧')+
      ' · '+action.estimates.length+' 条轨迹'+signal+'。'+action.constraint+'，目标速度 '+action.target+' m/s。下列为候选速度与代价，蓝底为本步选择。'
    el('loopChoices').replaceChildren(...action.choices.map(c=>{
      const box=document.createElement('span'),v=document.createElement('strong')
      v.textContent=c.target
      box.append(v,Math.abs(c.cost)<10?c.cost.toFixed(1):c.cost.toFixed(0))
      if(c.target===action.target)box.setAttribute('aria-current','true')
      box.title='进度 '+c.progress.toFixed(1)+' m，风险 '+c.risk.toFixed(2)+'，速度变化代价 '+(.18*c.effort).toFixed(2)
      return box
    }))
  }
  function run(){
    const result=PerceptionLab.simulate(+choice.value,DrivePerception.controller())
    frames=result.frames
    const s=PerceptionLab.score(frames)
    el('loopScore').textContent='全程复核 · 接触 '+result.audit.findings.length+' · 闯红 '+result.red.length+' · 保护代停 '+result.guards.length+
      (s.windows?'。'+s.windows+' 个两秒窗口，首选终点误差 '+(s.topFDE/s.windows).toFixed(2)+' m，匀速 '+(s.cvFDE/s.windows).toFixed(2)+' m。':'。本场仅测信号灯，无目标预测窗口。')
    draw()
  }
  lab.ontoggle=()=>{if(lab.open&&!frames)run()}
  choice.onchange=run
  cursor.oninput=draw
  el('loopBrake').onclick=()=>{
    cursor.value=frames.findIndex(f=>f.after.v<f.before.v)
    draw()
  }
})()
