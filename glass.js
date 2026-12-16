// Build small local textures for the three rails. No screen capture and no
// WebGL readback. LiquidGlass.render also powers the standalone optics demo.
function glassSurface(rail,buttons,lens,stacked=false){
  const surface=document.createElement('canvas'),ink=document.createElement('canvas')
  surface.className='spectrum'
  surface.setAttribute('aria-hidden','true')
  lens.append(surface)
  const g=ink.getContext('2d'),scale=2,padding=64
  const simple=matchMedia('(prefers-reduced-transparency:reduce), (forced-colors:active)')
  const product=lens.classList.contains('productLens')
  let textures=[],angle=323,box

  // Generate a source with opaque padding so the outermost ray always
  // encounters the print, never a repeated texel from the end of a label.
  function texture(img,tone){
    const plate=document.createElement('canvas')
    plate.width=ink.width;plate.height=ink.height
    const c=plate.getContext('2d',{willReadFrequently:true})
    c.fillStyle=tone
    c.fillRect(0,0,plate.width,plate.height)
    if(img?.complete&&img.naturalWidth){
      const b=img.getBoundingClientRect()
      const ratio=Math.max(b.width/img.naturalWidth,b.height/img.naturalHeight)
      const [cx,cy]=getComputedStyle(img).objectPosition.split(' ').map(n=>parseFloat(n)/100)
      const w=img.naturalWidth*ratio,h=img.naturalHeight*ratio
      c.save()
      c.scale(scale,scale)
      const left=b.left-box.left+(b.width-w)*cx+padding
      const top=b.top-box.top+(b.height-h)*cy+50-box.height/2
      // Where a narrow cover fades out just above the rail, continue
      // the print into the margin without a hard border or stretched row.
      c.globalAlpha=.23
      c.drawImage(img,left,Math.max(top,100-h),w,h)
      c.restore()
    }
    c.drawImage(ink,0,0)
    return c.getImageData(0,0,plate.width,plate.height)
  }
  function prepare(images=[]){
    textures=[]
    if(!g||!rail.offsetWidth||!window.LiquidGlass)return
    box=rail.getBoundingClientRect()
    ink.width=(rail.offsetWidth+padding*2)*scale
    ink.height=100*scale
    g.scale(scale,scale)
    g.translate(padding,0)
    g.lineCap=g.lineJoin='round'
    g.textBaseline='middle'
    for(const b of buttons){
      const icon=b.querySelector('svg'),style=getComputedStyle(b)
      const size=icon?.clientWidth||0,gap=size?parseFloat(style.columnGap):0
      const text=b.textContent.trim()
      g.font='600 '+style.fontSize+' '+style.fontFamily
      const width=g.measureText(text).width
      const mid=b.offsetLeft+b.offsetWidth/2
      const start=stacked?mid-size/2:mid-(width+size+gap)/2
      if(size){
        g.save()
        g.translate(start,stacked?30:50-size/2)
        g.scale(size/24,size/24)
        const dye=g.createLinearGradient(0,0,15,24)
        dye.addColorStop(0,'#fa6827');dye.addColorStop(.56,'#c62b13');dye.addColorStop(1,'#f49320')
        g.strokeStyle=dye
        g.lineWidth=2.4
        for(const path of icon.querySelectorAll('path'))g.stroke(new Path2D(path.getAttribute('d')))
        g.restore()
      }
      g.fillStyle=stacked?'#b52e14':'#1a1e22'
      g.fillText(text,stacked?mid-width/2:start+size+gap,stacked?65:51)
    }
    textures=product?['#ffd6bb','#a1eeea','#ffd6bb'].map(tone=>texture(null,tone)):
      images.length?images.map(img=>texture(img,'#fffcf9')):[texture(null,'#e4ebef')]
  }
  let last=null
  function paint(center,width,height,lift,chapter=0){
    if(lightFrame){cancelAnimationFrame(lightFrame);lightFrame=0}
    last=[center,width,height,lift,chapter]
    const source=textures[chapter]||textures[0]
    const active=!!source&&lift>.12&&!simple.matches
    lens.classList.toggle('refracting',active)
    if(!active)return
    const power=Math.min(1,lift)
    LiquidGlass.render(surface,source,{
      x:center+padding,y:50,width,height,scale,light:angle,
      depth:height*.19*power,ior:1.49,bevel:height*.23,
      zoom:1+.13*power,dispersion:.115,frost:0,tint:.018
    })
  }
  // Normalized horizontal position steers the key light. Vertical motion
  // rotates it past the shoulder without changing the selected item.
  function follow(e){
    if(!e.isPrimary||simple.matches)return
    const b=rail.getBoundingClientRect()
    const x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height
    angle=Math.max(-130,Math.min(130,(x-.5)*190+(y-.5)*65))
    lens.style.setProperty('--light-angle',angle+'deg')
    if(last&&lens.classList.contains('refracting')&&!lightFrame){
      lightFrame=requestAnimationFrame(()=>{lightFrame=0;if(last&&last[3]>.12)paint(...last)})
    }
  }
  let lightFrame=0
  rail.addEventListener('pointerdown',follow)
  rail.addEventListener('pointermove',follow)
  simple.addEventListener('change',()=>{if(last)paint(...last)})
  return {prepare,paint,follow}
}
