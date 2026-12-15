// Optical surface shared by the chapter selector and camera rail. Rasterize
// just their local labels, never read the road WebGL buffer or the document.
function glassSurface(rail,buttons,lens,stacked=false){
  const source=document.createElement('canvas'),surface=document.createElement('canvas')
  surface.className='spectrum'
  surface.setAttribute('aria-hidden','true')
  lens.append(surface)
  const g=source.getContext('2d',{willReadFrequently:true}),out=surface.getContext('2d')
  const scale=2
  let atlas,pixels
  const simple=matchMedia('(prefers-reduced-transparency:reduce), (forced-colors:active)')
  function prepare(){
    atlas=null
    if(!g||!out||!rail.offsetWidth)return
    source.width=rail.offsetWidth*scale
    source.height=100*scale
    g.scale(scale,scale)
    g.fillStyle='#ffffff'
    g.fillRect(0,0,rail.offsetWidth,100)
    g.lineCap=g.lineJoin='round'
    g.textBaseline='middle'
    for(const b of buttons){
      const icon=b.querySelector('svg')
      const style=getComputedStyle(b)
      const size=icon.clientWidth, gap=size?parseFloat(style.columnGap):0
      const text=b.textContent.trim()
      g.font='600 '+style.fontSize+' '+style.fontFamily
      const width=g.measureText(text).width
      const mid=b.offsetLeft+b.offsetWidth/2
      const start=stacked?mid-size/2:mid-(width+size+gap)/2
      if(size){
        g.save()
        g.translate(start,stacked?33:50-size/2)
        g.scale(size/24,size/24)
        g.strokeStyle='#da3923'
        g.lineWidth=2
        for(const path of icon.querySelectorAll('path'))g.stroke(new Path2D(path.getAttribute('d')))
        g.restore()
      }
      g.fillStyle='#1a1e22'
      g.fillText(text,stacked?mid-width/2:start+size+gap,stacked?66:51)
    }
    atlas=g.getImageData(0,0,source.width,source.height).data
  }
  function paint(center,width,height,lift){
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
    const zoom=1-.13*power
    // Trace red, green and blue through the rounded shoulders at different
    // angles. The central field remains in register. Soften only the rim.
    for(let y=0,i=0;y<h;y++){
      const dy=y-r+.5
      for(let x=0;x<w;x++,i+=4){
        const u=x-hw+.5,dx=u<-flat?u+flat:u>flat?u-flat:0
        const d2=(dx*dx+dy*dy)/(r*r)
        if(d2>=1){data[i+3]=0;continue}
        const edge=d2*d2*power
        const bend=edge*(.46-d2*d2*.22)
        const spread=.16*edge
        const sx=center*scale+u*zoom-dx*bend,sy=50*scale+dy*zoom-dy*bend
        let darkest=255
        for(let c=0;c<3;c++){
          const k=(c-1)*spread
          const px=(sx+dx*k+.5)|0,py=(sy+dy*k+.5)|0
          const index=(py*sw+px)*4+c
          let color=255
          if(px>1&&px<sw-2){
            color=atlas[index]
            if(edge>.1)color+=(atlas[index-6*4]+atlas[index+6*4]+atlas[index-sw*8]+atlas[index+sw*8]-4*color)*edge*.115
          }
          darkest=Math.min(darkest,color)
          data[i+c]=color
        }
        data[i+3]=255-darkest*(.20+.17*(1-edge))
      }
    }
    out.putImageData(pixels,0,0)
  }
  return {prepare,paint}
}
