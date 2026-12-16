// LiquidGlass 1.0 · dependency-free local-source lens, in CSS pixels.
;(function(global){
  'use strict'
  const buffers=new WeakMap()
  const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
  const defaults=Object.freeze({ior:1.46,depth:14,bevel:16,radius:999,light:318,
    highlight:.95,frost:.4,dispersion:.045,zoom:1.035,tint:.045})
  function buffer(canvas,w,h){
    let b=buffers.get(canvas)
    if(!b||canvas.width!==w||canvas.height!==h){
      canvas.width=w;canvas.height=h
      const ctx=canvas.getContext('2d',{willReadFrequently:true}),frame=ctx.createImageData(w,h)
      b={ctx,frame,work:new Uint8ClampedArray(w*h*4),shine:new Float32Array(w*h)}
      buffers.set(canvas,b)
    }
    return b
  }

  // Separable running sums, independent of the requested frost radius.
  // Pixels beyond the contour carry clamped background colour, never black.
  function pass(src,dst,count,lines,step,pitch,r){
    const k=1/(2*r+1)
    for(let line=0;line<lines;line++){
      for(let c=0;c<3;c++){
        const start=line*pitch+c
        let sum=0
        for(let j=-r;j<=r;j++)sum+=src[start+clamp(j,0,count-1)*step]
        for(let i=0;i<count;i++){
          dst[start+i*step]=sum*k
          sum+=src[start+Math.min(count-1,i+r+1)*step]-src[start+Math.max(0,i-r)*step]
        }
      }
    }
  }
  function render(canvas,source,options={}){
    const o={...defaults,...options}
    const scale=clamp(o.scale||1, .01, 4)
    const w=Math.max(1,Math.round(o.width*scale)),h=Math.max(1,Math.round(o.height*scale))
    const {ctx,frame,work,shine}=buffer(canvas,w,h)
    const out=frame.data,src=source.data,sw=source.width,sh=source.height
    const cx=o.x*scale,cy=o.y*scale
    const r=clamp(o.radius*scale, .5, Math.min(w,h)/2),ax=w/2-r,ay=h/2-r
    const bevel=clamp(o.bevel*scale,.5,r),index=clamp(o.ior,1,2)
    const angle=o.light*Math.PI/180,lx=Math.sin(angle),ly=-Math.cos(angle)
    const inv=1/clamp(o.zoom,.5,3),depth=clamp(o.depth,0,120)*scale
    const tint=clamp(o.tint,0,1),fog=clamp(o.frost*scale,0,36)
    const fringe=clamp(o.dispersion,0,.25)
    // Corner profile f(t)=t^4/(k+(1-k)t²). The first three derivatives
    // vanish at the join with a straight section. Use its analytic normal.
    const k=.095
    for(let y=0,i=0;y<h;y++){
      const v=y+.5-h/2,b=Math.max(0,Math.abs(v)-ay)/r,b2=b*b
      const by=b2/(k+(1-k)*b2),gy=Math.sign(v)*b*by*(2-(1-k)*by)
      for(let x=0;x<w;x++,i++){
        const u=x+.5-w/2,a=Math.max(0,Math.abs(u)-ax)/r,a2=a*a
        const bx=a2/(k+(1-k)*a2),gx=Math.sign(u)*a*bx*(2-(1-k)*bx)
        const mag=Math.sqrt(gx*gx+gy*gy)||.00001
        const distance=(1-a2*bx-b2*by)*r/(2*mag)
        const p=i*4
        out[p+3]=clamp(distance+.5,0,1)*255
        const nx=gx/mag,ny=gy/mag,t=clamp(1-distance/bevel,0,1)
        // Snell approximation for normal viewing of a convex bevel.
        // tan(incident - transmitted) gives pixel deflection at the image plane.
        const s=.987*t*t,si=s/index
        const c=Math.sqrt(1-s*s),ct=Math.sqrt(1-si*si)
        const shift=depth*(s*ct-c*si)/(c*ct+s*si)
        const sx=cx+u*inv-nx*shift,sy=cy+v*inv-ny*shift
        const split=shift*fringe
        for(let ch=0;ch<3;ch++){
          const d=(ch-1)*split
          const px=clamp(sx+d*nx-.5,0,sw-1),py=clamp(sy+d*ny-.5,0,sh-1)
          const ix=px|0,iy=py|0,fx=px-ix,fy=py-iy
          const j=(iy*sw+ix)*4+ch,right=ix<sw-1?4:0,down=iy<sh-1?sw*4:0
          out[p+ch]=(1-fy)*(src[j]+fx*(src[j+right]-src[j]))+
            fy*(src[j+down]+fx*(src[j+down+right]-src[j+down]))
        }
        // A moving key light, weaker internal reflection and a dark shoulder.
        const facing=nx*lx+ny*ly,lit=Math.max(0,facing)
        const rim=t*t*t*t
        const line=Math.max(0,1-Math.abs(distance/scale-1.05)/1.3)
        shine[i]=clamp(o.highlight*((.56*rim+.88*line)*lit*lit+
          .19*rim*Math.max(0,-facing)-(.2+.07*facing)*4*rim*(1-rim)),-1,1)
      }
    }
    if(fog>=.5){
      const rad=Math.round(fog)
      pass(out,work,w,h,4,w*4,rad)
      pass(work,out,h,w,w*4,4,rad)
    }
    // Refracted field first, frost second, keep the narrow reflection sharp.
    for(let i=0,p=0;i<w*h;i++,p+=4){
      if(!out[p+3])continue
      const l=shine[i],gain=(1-tint)*(1-Math.abs(l)),white=255*(tint+Math.max(0,l)*(1-tint))
      for(let ch=0;ch<3;ch++)out[p+ch]=out[p+ch]*gain+white
    }
    ctx.putImageData(frame,0,0)
  }

  // High-level adapter for a visible, borderless <canvas> or <img>.
  // The lens may contain live HTML; only its decorative layer is rasterized.
  function mount(el,{source,...initial}={}){
    if(!el||!source)throw new TypeError('LiquidGlass.mount 需要容器和 source 图像或画布')
    const canvas=document.createElement('canvas'),sample=document.createElement('canvas')
    const simple=matchMedia('(prefers-reduced-transparency: reduce), (forced-colors: active)')
    const options={...initial}
    canvas.className='lg-surface'
    canvas.setAttribute('aria-hidden','true')
    el.classList.add('lg-lens')
    el.prepend(canvas)
    let pixels,scale,frame=0,closed=false
    update()
    function paint(){
      frame=0
      if(!pixels||closed||simple.matches)return
      const a=source.getBoundingClientRect(),b=el.getBoundingClientRect()
      if(!a.width||!a.height||!b.width||!b.height)return
      render(canvas,pixels,{...options,scale,width:b.width,height:b.height,
        x:b.left+b.width/2-a.left,y:b.top+b.height/2-a.top})
    }
    function update(next){
      if(closed)return
      Object.assign(options,next)
      el.style.setProperty('--lg-radius',(options.radius??defaults.radius)+'px')
      if(!frame)frame=requestAnimationFrame(paint)
    }
    function refresh(){
      if(closed)return
      pixels=null
      canvas.hidden=true
      const {width,height}=source.getBoundingClientRect()
      if(simple.matches||!width||!height||source.complete===false)return
      scale=Math.min(2,Math.max(1,devicePixelRatio),2048/Math.max(width,height))
      sample.width=Math.round(width*scale);sample.height=Math.round(height*scale)
      const g=sample.getContext('2d',{willReadFrequently:true})
      g.fillStyle='#fff';g.fillRect(0,0,sample.width,sample.height)
      try{
        g.drawImage(source,0,0,sample.width,sample.height)
        pixels=g.getImageData(0,0,sample.width,sample.height)
      }catch(err){
        if(err.name!=='SecurityError'&&err.name!=='InvalidStateError')throw err
        return
      }
      canvas.hidden=false
      update()
    }
    const resize=new ResizeObserver(refresh)
    resize.observe(source);resize.observe(el)
    simple.addEventListener('change',refresh)
    source.addEventListener('load',refresh)
    refresh()
    function destroy(){
      closed=true
      cancelAnimationFrame(frame);resize.disconnect()
      simple.removeEventListener('change',refresh)
      source.removeEventListener('load',refresh)
      canvas.remove();el.classList.remove('lg-lens')
      el.style.removeProperty('--lg-radius')
      pixels=null
    }
    return {update,refresh,destroy}
  }
  global.LiquidGlass=Object.freeze({mount,render,defaults})
})(window)
