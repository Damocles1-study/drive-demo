// The floating control is a window onto the same labels. Only its rim bends
// and scatters light. Use a small fixed displacement texture, never a WebGL readback.
;(() => {
  const rail=document.querySelector('.viewModes')
  const buttons=[...rail.querySelectorAll('button')]
  const views=buttons.map(b=>b.dataset.view)
  const shares=[1,0,dualShare]
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
  const lerp=(a,b,t)=>a+(b-a)*t
  const lens=document.createElement('div')
  lens.className='lens'
  lens.setAttribute('aria-hidden','true')
  lens.innerHTML='<div class="optical"><div class="ink"></div></div>'
  const ink=lens.querySelector('.ink')
  for(const b of buttons){
    const label=document.createElement('span')
    label.innerHTML=b.innerHTML
    ink.append(label)
  }
  rail.append(lens)
  const glass=glassSurface(rail,buttons,lens)

  function rimMap(){
    const map=document.createElement('canvas')
    map.width=240;map.height=100
    const g=map.getContext('2d')
    if(!g)return
    const field=g.createImageData(240,100)
    for(let y=0;y<100;y++)for(let x=0;x<240;x++){
      // Signed distance to a capsule. R,G are the inward normal, B is scatter.
      const dx=x-clamp(x,50,190),dy=y-50,d=Math.hypot(dx,dy)||1
      const edge=clamp((d-26)/24,0,1)
      const bend=98*edge*edge*(3-2*edge)
      const i=4*(y*240+x)
      field.data[i]=128-dx/d*bend
      field.data[i+1]=128-dy/d*bend
      field.data[i+2]=255*edge**1.2
      field.data[i+3]=255
    }
    g.putImageData(field,0,0)
    const defs=document.createElementNS('http://www.w3.org/2000/svg','svg')
    defs.setAttribute('width','0');defs.setAttribute('height','0')
    defs.style.position='absolute'
    defs.setAttribute('aria-hidden','true')
    defs.innerHTML=`<defs><filter id="rimOptics" x="0%" y="0%" width="100%" height="100%" color-interpolation-filters="sRGB">
      <feImage href="${map.toDataURL()}" preserveAspectRatio="none" width="100%" height="100%" result="field"/>
      <feDisplacementMap in="SourceGraphic" in2="field" xChannelSelector="R" yChannelSelector="G" scale="12" result="bent"/>
      <feGaussianBlur in="bent" stdDeviation="2.25" result="soft"/>
      <feColorMatrix in="field" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="edge"/>
      <feComposite in="soft" in2="edge" operator="in" result="scatter"/>
      <feComposite in="bent" in2="edge" operator="out" result="core"/>
      <feComposite in="core" in2="scatter" operator="arithmetic" k2="1" k3="1"/>
    </filter></defs>`
    document.body.append(defs)
  }
  rimMap()

  // Distances in CSS pixels. The spring preserves velocity on interruption.
  let cells=[],drag=null,frame=0,last=0,committing=false
  let selected=views.indexOf(view),x=0,v=0,lift=0,liftSpeed=0
  let split=shares[selected],splitSpeed=0,light=.5
  function geometry(){
    // Layout pixels stay stable while an ancestor moves or scales.
    cells=buttons.map((b,i)=>{
      const left=b.offsetLeft,width=b.offsetWidth
      const label=ink.children[i]
      label.style.left=left+'px'
      label.style.width=width+'px'
      return {center:left+width/2,width}
    })
    ink.style.width=rail.offsetWidth+'px'
    glass.prepare()
    if(!drag)x=cells[Math.max(0,selected)].center
    paint()
  }
  function coordinate(e){
    const r=rail.getBoundingClientRect()
    return (e.clientX-r.left)*rail.offsetWidth/r.width
  }
  const nearest=pos=>cells.reduce((best,c,i)=>Math.abs(c.center-pos)<Math.abs(cells[best].center-pos)?i:best,0)
  function interpolate(pos,values){
    const i=pos<=cells[1].center?0:1
    return lerp(values[i],values[i+1],clamp((pos-cells[i].center)/(cells[i+1].center-cells[i].center),0,1))
  }
  function paint(){
    const active=selected>=0||!!drag
    lens.hidden=!active
    // Some WebKit backends do not blur nested backdrop layers. Explicitly
    // hide the glyphs under the lens instead of depending on the blur radius.
    if(!active){
      for(const b of buttons)b.style.removeProperty('mask-image')
      return
    }
    const speed=clamp(v/1350,-1,1)
    const flex=reduced.matches?0:clamp(lift,0,1.12)
    const w=interpolate(x,cells.map(c=>c.width))+flex*(18+Math.abs(speed)*13)
    const h=36+flex*(24-Math.abs(speed)*6)
    const left=x-w/2
    for(const [i,b] of buttons.entries()){
      const start=left-cells[i].center+cells[i].width/2
      b.style.maskImage='linear-gradient(to right,black '+start+'px,transparent '+(start+2)+'px,transparent '+(start+w-2)+'px,black '+(start+w)+'px)'
    }
    lens.style.width=w+'px'
    lens.style.height=h+'px'
    lens.style.transform='translate3d('+left+'px,-50%,0)'
    ink.style.transformOrigin=x+'px 50%'
    ink.style.transform='translate3d('+(-left)+'px,-50%,0) scale('+(1+.045*flex)+')'
    lens.style.setProperty('--lift',flex)
    lens.style.setProperty('--shine',clamp(light-.23*speed,.04,.96)*100+'%')
    lens.classList.toggle('raised',flex>.14)
    glass.paint(x,w,h,flex)
  }
  function composite(value){
    if(liveSplit===value)return
    liveSplit=value
    // When running, let the existing WebGL animation loop paint the next frame.
    if(!playback.playing){
      layoutCockpit()
      const s=currentFrame()
      if(!$('cab').hidden)drawCabPreview(s)
      drawWorld(s)
    }
  }
  function request(){
    if(!frame)frame=requestAnimationFrame(step)
  }
  function step(now){
    frame=0
    const dt=clamp((now-last)/1000,.001,.05)
    last=now
    const target=cells[Math.max(0,selected)].center
    const pressed=!!drag
    // Small substeps also keep the spring stable on a throttled tab.
    const n=Math.ceil(dt*180),h=dt/n
    for(let i=0;i<n;i++){
      liftSpeed+=((Number(pressed)-lift)*900-liftSpeed*42)*h
      lift+=liftSpeed*h
      if(!pressed||!drag.moved){
        const goal=pressed?cells[drag.hit].center:target
        v+=((goal-x)*680-v*37)*h
        x+=v*h
        if(!pressed&&liveSplit!==null){
          splitSpeed+=((shares[selected]-split)*390-splitSpeed*35)*h
          split+=splitSpeed*h
        }
      }
    }
    if(pressed){
      if(drag.moved&&!reduced.matches&&selected>=0&&!reconstruct){
        split=interpolate(x,shares)
        composite(Math.round(split*1000)/1000)
      }
      if(drag.moved&&now-drag.time>54)v*=.68
    }else if(liveSplit!==null){
      composite(clamp(split,0,1))
    }
    const moving=pressed?Math.abs(v)>4||Math.abs(1-lift)>.003:
      Math.abs(target-x)>.15||Math.abs(v)>4||lift>.002||
      (liveSplit!==null&&(Math.abs(shares[selected]-split)>.001||Math.abs(splitSpeed)>.01))
    if(moving&&!reduced.matches)request()
    else if(!pressed)reset()
    paint()
  }
  function reset(){
    cancelAnimationFrame(frame);frame=0
    drag=null;rail.classList.remove('gripped')
    x=cells[Math.max(0,selected)].center
    split=shares[selected]
    light=.5
    v=lift=liftSpeed=splitSpeed=0
    composite(null)
    paint()
  }
  function select(button){
    endResize(false)
    const next=buttons.indexOf(button),old=selected
    selected=next
    if(!committing&&drag)release(false)
    if(reduced.matches||next<0||old<0||reconstruct){reset();return}
    if(old===next&&liveSplit===null&&!frame){reset();return}
    if(liveSplit===null){split=shares[old];liveSplit=split}
    if(!committing)liftSpeed=46
    request()
  }
  function release(commit){
    if(!drag)return
    const was=drag
    drag=null
    rail.classList.remove('gripped')
    if(rail.hasPointerCapture(was.id))rail.releasePointerCapture(was.id)
    if(performance.now()-was.time>75)v=0
    if(commit){
      const i=was.moved?nearest(x+clamp(v*.045,-22,22)):was.hit
      if(liveSplit!==null){
        const j=x<cells[1].center?0:1
        splitSpeed=clamp(v*(shares[j+1]-shares[j])/(cells[j+1].center-cells[j].center),-4,4)
      }
      committing=true
      try{buttons[i].click()}finally{committing=false}
    }
    if(reduced.matches||selected<0)reset()
    else request()
  }
  rail.addEventListener('pointerdown',e=>{
    if(resizing||drag||!e.isPrimary||e.button!==0)return
    if(!frame)geometry()
    const pos=coordinate(e)
    const hit=nearest(pos)
    drag={id:e.pointerId,start:pos,base:hit===selected?x:cells[hit].center,hit,time:performance.now(),moved:false}
    rail.setPointerCapture(e.pointerId)
    rail.classList.add('gripped')
    light=clamp(.5+(pos-x)/cells[hit].width,.1,.9)
    v=0;liftSpeed=26
    if(selected<0)x=drag.base
    request()
  })
  window.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return
    const pos=coordinate(e)
    const delta=pos-drag.start
    if(!drag.moved&&Math.abs(delta)<3)return
    drag.moved=true
    const raw=drag.base+delta,edge=clamp(raw,cells[0].center,cells[2].center)
    const next=edge+Math.tanh((raw-edge)/52)*11
    const now=performance.now()
    v=lerp(v,clamp(1000*(next-x)/Math.max(6,now-drag.time),-1800,1800),.55)
    drag.time=now;x=next
    light=clamp(.5+(pos-x)/cells[nearest(x)].width,.05,.95)
    request()
  },true)
  // A capture handoff is not a cancellation. Continue tracking by pointerId.
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(drag?.id===e.pointerId)release(type==='pointerup')
  },true)
  window.addEventListener('blur',()=>release(false))
  // Pointer releases already activate exactly one real button. Retain keyboard/AT clicks.
  rail.addEventListener('click',e=>{
    if(e.detail>0&&!committing){e.preventDefault();e.stopImmediatePropagation()}
  },true)
  window.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&drag){release(false);e.stopImmediatePropagation()}
  },true)
  rail.addEventListener('keydown',e=>{
    const i=buttons.indexOf(e.target)
    const target={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:2}[e.key]
    if(i<0||target===undefined)return
    e.preventDefault()
    const button=buttons[clamp(target,0,2)]
    button.focus({preventScroll:true});button.click()
  })
  reduced.addEventListener('change',reset)
  geometry()
  new ResizeObserver(geometry).observe(rail)

  // Capture old geometry synchronously. A new interaction can interrupt the
  // previous transform without delaying a panel's logical open/close state.
  const world=document.querySelector('.world'),panelList=$('panelList')
  const rect=el=>el.getBoundingClientRect()
  const animations=new WeakMap()
  function animate(el,from,to,duration=340){
    animations.get(el)?.cancel()
    animations.set(el,el.animate([from,to],{duration,easing:'cubic-bezier(.2,.82,.23,1)'}))
  }
  function measure(before,after){
    if(reduced.matches||!world.animate)return
    const first=rect(world),old=panelList.querySelector('[aria-pressed=true]')
    const previous=rect(old)
    return ()=>{
      animations.get(world)?.cancel()
      const last=rect(world)
      if(last.width&&first.width&&(first.width!==last.width||first.height!==last.height)){
        const dx=first.x-last.x,dy=first.y-last.y
        animate(world,{transform:'translate('+dx+'px,'+dy+'px) scale('+first.width/last.width+','+first.height/last.height+')'},
          {transform:'none'},380)
      }
      if(after===undefined)return
      const next=panelList.querySelector('[aria-pressed=true]')
      const current=rect(next)
      if(old!==next&&Math.abs(current.y-previous.y)<5){
        next.animate([{transform:'translateX('+(previous.x-current.x)+'px) scaleX('+previous.width/current.width+')'},
          {transform:'none'}],{pseudoElement:'::after',duration:320,easing:'cubic-bezier(.2,.82,.23,1)'})
      }
      if(after){
        const mobile=matchMedia('(max-width:760px)').matches
        const dir=current.x<previous.x?-1:1
        animate($(after),{opacity:.3,transform:mobile?'translateY(22px)':'translateX('+(before?dir*30:88)+'px)'},
          {opacity:1,transform:'none'})
      }
    }
  }
  // A second, independent gesture changes the resting proportions of the two cameras.
  const grip=$('partition')
  let resizing=null
  function divide(value){
    const percent=clamp(Math.round(value),42,70)
    dualShare=shares[2]=percent/100
    grip.setAttribute('aria-valuenow',percent)
    grip.setAttribute('aria-valuetext','驾驶席 '+percent+'%，车机 '+(100-percent)+'%')
    $('divider').dataset.ratio=percent+' / '+(100-percent)
    layoutCockpit()
    if(!playback.playing)drawWorld(currentFrame())
  }
  function endResize(cancel){
    if(!resizing)return
    const {id,start}=resizing
    resizing=null
    if(cancel)divide(start)
    grip.classList.remove('dragging')
    if(grip.hasPointerCapture(id))grip.releasePointerCapture(id)
  }
  grip.onpointerdown=e=>{
    if(resizing||drag||!e.isPrimary||e.button!==0)return
    resizing={id:e.pointerId,x:e.clientX,start:dualShare*100,width:rect($('world')).width}
    grip.setPointerCapture(e.pointerId)
    grip.classList.add('dragging')
  }
  window.addEventListener('pointermove',e=>{
    if(resizing?.id===e.pointerId)divide(resizing.start+(e.clientX-resizing.x)*100/resizing.width)
  },true)
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(resizing?.id===e.pointerId)endResize(type==='pointercancel')
  },true)
  grip.ondblclick=()=>divide(58)
  grip.onkeydown=e=>{
    const value={Home:58,ArrowLeft:dualShare*100-1,ArrowRight:dualShare*100+1}[e.key]
    if(value!==undefined){e.preventDefault();divide(value)}
  }
  window.addEventListener('keydown',e=>{
    if(resizing&&e.key==='Escape'){endResize(true);e.stopImmediatePropagation()}
  },true)
  window.addEventListener('blur',()=>endResize(true))
  divide(58)

  // The preview reads the existing frame index only. Hovering must never seek.
  const scrub=$('scrub')
  const tip=document.createElement('span')
  tip.id='timePreview'
  tip.setAttribute('aria-hidden','true')
  scrub.after(tip)
  let seeking=false
  function preview(e){
    const r=scrub.getBoundingClientRect()
    const fraction=!e||seeking?+scrub.value/Math.max(1,+scrub.max):
      clamp((e.clientX-r.left-7)/Math.max(1,r.width-14),0,1)
    const pos=scrub.offsetLeft+7+fraction*(scrub.offsetWidth-14)
    const tick=Math.round(+scrub.max*fraction)
    const s=!pendingTrip&&frameIndex()[tick]
    tip.textContent=s?time(playback.simSeconds(s.t))+' · '+Math.round(s.v*3.6)+' km/h':Math.round(fraction*100)+'%'
    tip.style.left=clamp(pos,70,scrub.parentElement.clientWidth-70)+'px'
    tip.style.top=(scrub.offsetTop-6)+'px'
    tip.classList.add('visible')
  }
  function hidePreview(){
    seeking=false
    tip.classList.remove('visible')
  }
  scrub.addEventListener('pointerdown',()=>{seeking=true;preview()})
  scrub.addEventListener('pointermove',e=>{if(!seeking)preview(e)})
  scrub.addEventListener('input',()=>{if(seeking||scrub.matches(':focus-visible'))preview()})
  scrub.addEventListener('pointerleave',()=>{if(!seeking)hidePreview()})
  scrub.addEventListener('blur',hidePreview)
  for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,hidePreview)
  scrub.addEventListener('keyup',hidePreview)

  // Present each sheet from the control that opened it.
  for(const [id,anchor] of [['guide','helpOpen'],['guide','faqOpen'],['planner','planTrip']]){
    const dialog=$(id)
    $(anchor).addEventListener('click',()=>{
      if(!dialog.open||reduced.matches)return
      const r=rect($(anchor)),s=rect(dialog)
      const from='translate('+(r.x+r.width/2-s.x-s.width/2)*.35+'px,'+(r.y-s.y)*.4+'px) scale(.83)'
      animate(dialog,{opacity:0,transform:from},{opacity:1,transform:'none'},330)
    })
  }
  // Native Escape closes immediately, including during an opening animation.
  for(const [close,sheet] of [['guideClose','guide'],['closePlanner','planner']]){
    const dialog=$(sheet)
    $(close).addEventListener('click',e=>{
      if(!e.isTrusted||reduced.matches||!dialog.animate)return
      e.stopImmediatePropagation()
      animate(dialog,{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-12px) scale(.94)'},165)
      animations.get(dialog).onfinish=()=>dialog.close()
    },true)
    dialog.addEventListener('close',()=>animations.get(dialog)?.cancel())
  }
  window.driveMotion={select,reset,measure}
})()

// Use the existing camera and seat handlers for touch, keyboard and scripted changes.
;(()=>{
  const camera=$('cameraModes')
  const cameras=GlassSegments(camera,{accent:'#ad3616',allowEmpty:true})
  const seats=GlassSegments($('seatModes'),{accent:'#00666a'})
  const range=GlassSegments($('mapModes'),{accent:'#00666a'})
  new MutationObserver(()=>range.select($('map').dataset.zoom==='near'?0:1))
    .observe($('map'),{attributes:true,attributeFilter:['data-zoom']})
  const options=[...camera.querySelectorAll('button')]
  const menu=camera.closest('details')
  menu.addEventListener('toggle',()=>{
    if(menu.open){cameras.refresh();seats.refresh()}
  })
  new MutationObserver(()=>{
    cameras.select(options.findIndex(b=>b.getAttribute('aria-pressed')==='true'))
  }).observe(document.querySelector('.viewModes'),{subtree:true,attributes:true,attributeFilter:['aria-pressed']})
})()

// Hold feedback never fires an action. The native click remains the only activation.
;(()=>{
  let held,id
  function clear(){
    if(!held)return
    held.classList.remove('glassHeld')
    held.style.removeProperty('--press-x')
    held.style.removeProperty('--press-y')
    held=null
  }
  function light(e){
    if(!held||id!==e.pointerId)return
    const r=held.getBoundingClientRect()
    held.style.setProperty('--press-x',Math.max(0,Math.min(r.width,e.clientX-r.x))+'px')
    held.style.setProperty('--press-y',Math.max(0,Math.min(r.height,e.clientY-r.y))+'px')
  }
  addEventListener('pointerdown',e=>{
    if(!e.isPrimary||e.button!==0)return
    clear()
    const b=e.target.closest('button:enabled,summary')
    if(!b||b.closest('.lg-segments,.viewModes,#chaptersRail,.productSteps'))return
    held=b;id=e.pointerId
    light(e)
    held.classList.add('glassHeld')
  },true)
  addEventListener('pointermove',light,true)
  for(const name of ['pointerup','pointercancel'])addEventListener(name,e=>{
    if(id===e.pointerId)clear()
  },true)
  addEventListener('blur',clear)
  addEventListener('pagehide',clear)
})()
