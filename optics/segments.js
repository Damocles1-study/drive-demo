// Equal-width text buttons. Native click handlers still receive the choice.
;(function(global){
  'use strict'
  global.GlassSegments=function(root,{accent='#c63a19',onChange}={}){
    const buttons=[...root.querySelectorAll(':scope > button')]
    if(buttons.length<2)throw Error('GlassSegments 需要至少两个文字按钮')
    const abort=new AbortController()
    const listen=(el,type,fn)=>el.addEventListener(type,fn,{signal:abort.signal})
    const reduce=matchMedia('(prefers-reduced-motion:reduce)')
    const simple=matchMedia('(prefers-reduced-transparency:reduce), (forced-colors:active)')
    const initial=buttons.map(b=>b.getAttribute('aria-pressed'))
    const layer=document.createElement('canvas'),atlas=document.createElement('canvas')
    const g=atlas.getContext('2d',{willReadFrequently:true})
    root.classList.add('lg-segments')
    layer.setAttribute('aria-hidden','true')
    root.append(layer)
    let index=Math.max(0,initial.indexOf('true')),x=index,grip=null,velocity=0,lift=0
    let source,pitch,height,origin,raf=0,previous=0
    const limit=v=>Math.max(0,Math.min(buttons.length-1,v))
    function measure(){
      if(!root.clientWidth)return
      pitch=buttons[0].getBoundingClientRect().width
      height=buttons[0].offsetHeight
      origin=buttons[0].offsetLeft+pitch/2
      atlas.width=2*(root.clientWidth+80);atlas.height=2*(height+40)
      g.scale(2,2);g.fillStyle='#fffaf6';g.fillRect(0,0,atlas.width,atlas.height)
      g.fillStyle=accent;g.textAlign='center';g.textBaseline='middle'
      buttons.forEach((b,i)=>{
        const style=getComputedStyle(b)
        g.font='600 '+style.fontSize+' '+style.fontFamily
        g.fillText(b.textContent.trim(),40+origin+i*pitch,21+height/2)
      })
      source=g.getImageData(0,0,atlas.width,atlas.height)
      paint()
    }
    function paint(){
      if(!source)return
      layer.hidden=simple.matches
      if(layer.hidden)return
      const width=pitch+lift*(pitch*.26+Math.min(12,Math.abs(velocity))),h=height+16*lift
      layer.style.width=width+'px';layer.style.height=h+'px'
      layer.style.left=origin+pitch*x+'px'
      LiquidGlass.render(layer,source,{width,height:h,scale:2,x:40+origin+pitch*x,y:20+height/2,
        ior:1.48,bevel:h*.28,depth:h*(.13+.08*lift),light:310+100*x/(buttons.length-1),
        zoom:1+.12*lift,dispersion:.09,frost:0})
    }
    function request(){if(!raf)raf=requestAnimationFrame(frame)}
    function frame(time){
      raf=0
      const dt=Math.max(.001,Math.min(.032,(time-previous)/1000))
      previous=time
      const goal=grip?grip.at:index
      const pressed=grip||Math.abs(x-goal)>.08?1:0
      if(reduce.matches){x=goal;lift=velocity=0}
      else{
        if(grip){x=goal;velocity=0}
        else for(let j=0;j<5;j++){
          velocity+=((goal-x)*520-velocity*36)*dt/5
          x+=velocity*dt/5
        }
        lift+=(pressed-lift)*(1-Math.exp(-dt*19))
        if(Math.abs(goal-x)+Math.abs(velocity)+Math.abs(pressed-lift)>.003)request()
        else{x=goal;velocity=0;lift=pressed}
      }
      paint()
    }
    function select(i){
      if(!Number.isInteger(i)||!buttons[i])throw RangeError('选择项超出范围')
      const changed=i!==index
      index=i
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
      request()
      if(changed)onChange?.(i,buttons[i])
    }
    const position=e=>limit((e.clientX-root.getBoundingClientRect().left-origin)/pitch)
    listen(root,'pointerdown',e=>{
      if(!e.isPrimary||e.button||grip||!pitch)return
      grip={id:e.pointerId,at:position(e)}
      root.setPointerCapture(e.pointerId);request()
    })
    listen(root,'pointermove',e=>{
      if(grip?.id===e.pointerId){grip.at=position(e);request()}
    })
    function release(commit){
      if(!grip)return
      const {at,id}=grip;grip=null
      if(root.hasPointerCapture(id))root.releasePointerCapture(id)
      if(commit)buttons[Math.round(at)].click()
      request()
    }
    for(const type of ['pointerup','pointercancel','lostpointercapture']){
      listen(root,type,e=>{if(grip?.id===e.pointerId)release(type==='pointerup')})
    }
    buttons.forEach((b,i)=>{
      listen(b,'click',()=>select(i))
      listen(b,'keydown',e=>{
        const n={Home:0,End:buttons.length-1,ArrowLeft:i-1,ArrowRight:i+1}[e.key]
        if(n===undefined)return
        e.preventDefault()
        buttons[limit(n)].focus({preventScroll:true});buttons[limit(n)].click()
      })
    })
    listen(window,'keydown',e=>{if(e.key==='Escape')release(false)})
    listen(window,'blur',()=>release(false))
    listen(simple,'change',request)
    listen(reduce,'change',request)
    const resize=new ResizeObserver(measure)
    resize.observe(root);resize.observe(buttons[0])
    select(index);measure()
    return {select,refresh:measure,destroy(){
      release(false);abort.abort();resize.disconnect();cancelAnimationFrame(raf)
      root.classList.remove('lg-segments');layer.remove()
      buttons.forEach((b,i)=>initial[i]==null?b.removeAttribute('aria-pressed'):b.setAttribute('aria-pressed',initial[i]))
    }}
  }
})(window)
