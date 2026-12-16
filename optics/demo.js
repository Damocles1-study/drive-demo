;(()=>{
  const find=id=>document.getElementById(id)
  const source=find('art'),lens=find('lens'),field=source.parentElement
  const inputs=[...document.querySelectorAll('input')]
  const glass=LiquidGlass.mount(lens,{source})
  let mode=0,x=.52,y=.52,drag=null
  const config=()=>Object.fromEntries(inputs.map(input=>[input.id,input.valueAsNumber]))
  function change(){
    for(const input of inputs){
      const unit=input.id==='light'?'°':input.id==='ior'?'':' px'
      input.previousElementSibling.querySelector('output').value=(input.id==='ior'?Number(input.value).toFixed(2):input.value)+unit
    }
    glass.update(config())
    find('params').value=JSON.stringify(config(),null,2)
    find('copy').textContent='复制当前参数'
  }
  function move(px,py){
    const u=lens.offsetWidth/2/field.clientWidth,v=lens.offsetHeight/2/field.clientHeight
    x=Math.max(u,Math.min(1-u,px));y=Math.max(v,Math.min(1-v,py))
    lens.style.left=x*100+'%';lens.style.top=y*100+'%'
    glass.update()
  }
  function draw(){
    const w=field.clientWidth,h=field.clientHeight,s=Math.min(2,devicePixelRatio||1)
    source.width=Math.round(w*s);source.height=Math.round(h*s)
    const g=source.getContext('2d'),night=mode===1
    g.scale(s,s)
    const palette=night?['#10151e','#243d66','#182537']:['#f0e6d8','#f7e4ca','#f3ba94']
    const bg=g.createLinearGradient(0,0,w*.4,h)
    palette.forEach((c,i)=>bg.addColorStop(i/2,c))
    g.fillStyle=mode===2?'#f8f9fa':bg;g.fillRect(0,0,w,h)
    const ink=night?'#faf2dc':'#181d22'
    if(mode===2){
      for(let n=0;n<Math.max(w,h);n+=16){
        g.fillStyle=n%80?'#acb8c5':'#496077'
        g.fillRect(n,0,1,h);g.fillRect(0,n,w,1)
      }
      g.fillStyle='#fe4d1e';g.fillRect(w*.5-5,0,10,h)
      g.fillRect(0,h*.5-5,w,10)
    }else{
      const r=Math.min(w*.22,h*.32),cx=w*.63,cy=h*.413
      const orb=g.createLinearGradient(cx,cy-r,cx,cy+r)
      orb.addColorStop(0,night?'#caefff':'#ff7839');orb.addColorStop(1,night?'#2475ee':'#d7240a')
      g.fillStyle=orb;g.beginPath();g.arc(cx,cy,r,0,Math.PI*2);g.fill()
      g.strokeStyle=night?'#9cccff8a':'#8732146b'
      for(let i=0;i<62;i++){
        const t=i/61
        g.beginPath();g.moveTo(0,h*(.62+t*.38))
        g.bezierCurveTo(w*.29,h*(.35+t*.68),w*.41,h*(1.25-t*.61),w,h*(.55+t*.52))
        g.stroke()
      }
      g.fillStyle=ink;g.textAlign='center';g.textBaseline='middle'
      g.font='900 '+Math.round(Math.min(w*.285,h*.41))+'px "PingFang SC",system-ui,sans-serif'
      g.fillText(night?'夜光':'折射',w*.5,h*.483)
    }
    g.fillStyle=ink;g.textAlign='left';g.textBaseline='middle'
    g.font='600 '+Math.max(11,Math.min(14,w*.018))+'px ui-monospace,monospace'
    g.fillText(['01   /   SUNSET','02   /   NIGHT','03   /   GRID'][mode],w*.055,h*.09)
    g.textAlign='right';g.fillText('＋',w*.945,h*.09)
    move(x,y);glass.refresh()
  }
  new ResizeObserver(draw).observe(field)
  inputs.forEach(input=>input.oninput=change)
  GlassSegments(document.querySelector('.modes'),{onChange:i=>{mode=i;draw()}})
  lens.onpointerdown=e=>{
    if(!e.isPrimary||e.button||drag)return
    drag={id:e.pointerId,x,y,px:e.clientX,py:e.clientY}
    lens.setPointerCapture(e.pointerId)
  }
  lens.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    move(drag.x+(e.clientX-drag.px)/field.clientWidth,drag.y+(e.clientY-drag.py)/field.clientHeight)
  }
  function stop(cancel){
    if(!drag)return
    const start=drag;drag=null
    if(cancel)move(start.x,start.y)
    if(lens.hasPointerCapture(start.id))lens.releasePointerCapture(start.id)
  }
  lens.onpointerup=e=>{if(e.pointerId===drag?.id)stop(false)}
  lens.onpointercancel=lens.onlostpointercapture=e=>{if(e.pointerId===drag?.id)stop(true)}
  addEventListener('blur',()=>stop(true))
  addEventListener('keydown',e=>{if(drag&&e.key==='Escape')stop(true)})
  lens.onkeydown=e=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
    if(e.key==='Enter'||e.key==='Home')move(.5,.5)
    if(!delta)return
    e.preventDefault()
    const step=e.shiftKey?30:6
    move(x+delta[0]*step/field.clientWidth,y+delta[1]*step/field.clientHeight)
  }
  find('reset').onclick=()=>{
    inputs.forEach(el=>el.value=el.defaultValue)
    move(.52,.52);change()
  }
  find('copy').onclick=async()=>{
    const params=find('params')
    try{
      await navigator.clipboard.writeText(params.value)
      find('copy').textContent='参数已复制'
    }catch{
      params.hidden=false;params.focus();params.select()
      find('copy').textContent='已选中下方参数，请手动复制'
    }
  }
  change();draw()
})()
