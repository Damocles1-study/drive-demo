// Optical surface shared by the chapter selector and camera rail. Rasterize
// just their local labels, never read the road WebGL buffer or the document.
function glassSurface(rail,buttons,lens,stacked=false){
  const source=document.createElement('canvas'),surface=document.createElement('canvas')
  surface.className='spectrum'
  surface.setAttribute('aria-hidden','true')
  lens.append(surface)
  const g=source.getContext('2d',{willReadFrequently:true}),out=surface.getContext('2d')
  const scale=2
  let atlas,pixels,prints=[]
  // Cache only a narrow strip behind the dock. Canvas source pixels come
  // from the local print at its CSS cover crop, never from a screen capture.
  function strip(img){
    if(!img.complete||!img.naturalWidth)return null
    const a=rail.getBoundingClientRect(),b=img.getBoundingClientRect()
    const ratio=Math.max(b.width/img.naturalWidth,b.height/img.naturalHeight)
    const [cx,cy]=getComputedStyle(img).objectPosition.split(' ').map(n=>parseFloat(n)/100)
    const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio
    const plate=document.createElement('canvas')
    plate.width=source.width+240;plate.height=source.height
    const c=plate.getContext('2d',{willReadFrequently:true})
    c.scale(scale,scale)
    c.drawImage(img,b.left-a.left+(b.width-w)*cx+60,b.top-a.top+(b.height-h)*cy+50-a.height/2,w,h)
    return c.getImageData(0,0,plate.width,plate.height).data
  }
  const simple=matchMedia('(prefers-reduced-transparency:reduce), (forced-colors:active)')
  function prepare(images=[]){
    atlas=null
    if(!g||!out||!rail.offsetWidth)return
    source.width=rail.offsetWidth*scale
    source.height=100*scale
    prints=images.map(strip)
    g.scale(scale,scale)
    g.fillStyle='#ffffff'
    g.fillRect(0,0,rail.offsetWidth,100)
    g.lineCap=g.lineJoin='round'
    g.textBaseline='middle'
    for(const b of buttons){
      const icon=b.querySelector('svg')
      const style=getComputedStyle(b)
      const size=icon?.clientWidth||0, gap=size?parseFloat(style.columnGap):0
      const text=b.textContent.trim()
      g.font='600 '+style.fontSize+' '+style.fontFamily
      const width=g.measureText(text).width
      const mid=b.offsetLeft+b.offsetWidth/2
      const start=stacked?mid-size/2:mid-(width+size+gap)/2
      if(size){
        g.save()
        g.translate(start,stacked?33:50-size/2)
        g.scale(size/24,size/24)
        const dye=g.createLinearGradient(0,0,15,24)
        dye.addColorStop(0,'#fa6827');dye.addColorStop(.56,'#c62b13');dye.addColorStop(1,'#f49320')
        g.strokeStyle=dye
        g.lineWidth=2.55
        for(const path of icon.querySelectorAll('path'))g.stroke(new Path2D(path.getAttribute('d')))
        g.restore()
      }
      g.fillStyle=stacked?'#b52e14':'#1a1e22'
      g.fillText(text,stacked?mid-width/2:start+size+gap,stacked?66:51)
    }
    atlas=g.getImageData(0,0,source.width,source.height).data
  }
  function paint(center,width,height,lift,chapter=0){
    const active=atlas&&lift>.14&&!simple.matches
    lens.classList.toggle('refracting',!!active)
    if(!active)return
    const w=Math.round(width*scale),h=Math.round(height*scale)
    if(!pixels||surface.width!==w||surface.height!==h){
      surface.width=w;surface.height=h
      pixels=out.createImageData(w,h)
    }
    const data=pixels.data,sw=source.width
    const hw=w/2,r=h/2,flat=Math.max(0,hw-r),power=Math.min(1,lift)
    const zoom=1-.155*power,print=prints[chapter]
    // Trace red, green and blue through the rounded shoulders at different
    // angles. The central field remains in register. Soften only the rim.
    for(let y=0,i=0;y<h;y++){
      const dy=y-r+.5
      for(let x=0;x<w;x++,i+=4){
        const u=x-hw+.5,dx=u<-flat?u+flat:u>flat?u-flat:0
        const d2=(dx*dx+dy*dy)/(r*r)
        if(d2>=1){data[i+3]=0;continue}
        const edge=d2*d2*power
        const bend=edge*(.335-.31*edge)
        const spread=.105*edge
        const sx=center*scale+u*zoom-dx*bend,sy=50*scale+dy*zoom-dy*bend
        // The top and bottom turn the nearby landscape back into the rim.
        // Preserve the sharp centre and compress the last few millimetres.
        const rim=edge*edge
        const reflectedX=Math.round(center*scale+u+120-dx*rim*.92)
        const reflectedY=Math.round(100+dy*(1-1.78*rim))
        const sample=(reflectedY*(sw+240)+reflectedX)*4
        const tint=print?.[sample+3]?(.12+.68*rim):0
        let darkest=255
        for(let c=0;c<3;c++){
          const k=(c-1)*spread
          const px=(sx+dx*k+.5)|0,py=(sy+dy*k+.5)|0
          const index=(py*sw+px)*4+c
          let color=255
          if(px>=0&&px<sw&&py>=0&&py<source.height){
            color=atlas[index]
            if(edge>.1&&px>=6&&px<sw-6&&py>=2&&py<source.height-2)color+=(atlas[index-6*4]+atlas[index+6*4]+atlas[index-sw*8]+atlas[index+sw*8]-4*color)*edge*.115
          }
          darkest=Math.min(darkest,color)
          if(tint)color*=1-tint*(1-print[sample+c]/255)
          data[i+c]=color
        }
        data[i+3]=255-darkest*(.84-.74*rim)
      }
    }
    out.putImageData(pixels,0,0)
  }
  return {prepare,paint}
}
