// The gallery has no simulation clock. Its four entry points select the
// existing instruments, preserving the current trip, route and audit.
;(()=>{
  const gallery=$('gallery'),rail=$('chaptersRail'),lens=rail.querySelector('.chapterLens')
  const buttons=[...rail.querySelectorAll('button')]
  const plates=[...gallery.querySelectorAll('.verses img')]
  const articles=[...gallery.querySelectorAll('article')]
  const glass=glassSurface(rail,buttons,lens,true)
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
  const limit=x=>clamp(x,0,buttons.length-1)
  const query=new URLSearchParams(location.search)
  gallery.hidden=guidedEntry||query.has('lab')||query.has('engines')
  let settling=false,index=0,pos=0,speed=0,lift=0,vLift=0,drag=null,frame=0,last=0,step=0,origin=0
  let arcRadius=1,arcOffset=0,arcRise=0
  function prepare(){
    if(!rail.offsetWidth)return
    step=buttons[1].offsetLeft-buttons[0].offsetLeft
    origin=buttons[0].offsetLeft+buttons[0].offsetWidth/2
    arcRadius=Math.hypot(gallery.clientWidth,gallery.clientHeight)*1.64/Math.SQRT2
    arcOffset=gallery.clientWidth*.16+rail.offsetWidth/2
    arcRise=gallery.clientHeight*1.07-rail.offsetTop-rail.offsetHeight/2
    glass.prepare(plates)
    paint()
  }
  function paint(){
    if(!step)return
    const x=origin+pos*step,flex=reduced.matches?0:lift
    const stretch=Math.min(1,Math.abs(speed)/6)
    const w=step+flex*(step*.42+stretch*14),h=60+flex*(22-stretch*7)
    lens.style.width=w+'px';lens.style.height=h+'px'
    lens.style.transform='translate3d('+(x-w/2)+'px,-50%,0)'
    lens.style.setProperty('--lift',flex)
    lens.style.setProperty('--shine',clamp(50-speed*5+(drag?.light||0),8,92)+'%')
    lens.classList.toggle('raised',flex>.14)
    const preview=(drag?.moved||settling)&&!reduced.matches
    const progress=limit(pos),part=progress%1
    const covered=part*arcRadius>Math.hypot(x-arcOffset,arcRise)
    glass.paint(x,w,h,flex,preview?Math.floor(progress)+Number(covered):index)
    for(let i=0;i<buttons.length;i++){
      const b=buttons[i]
      if(preview){
        // Hold the horizon still and reveal the next print through an arc.
        const offset=i-progress
        const incoming=i===Math.ceil(progress)&&part>0
        const sheet=articles[i]
        sheet.style.opacity=Math.abs(offset)<1?1:0
        sheet.style.zIndex=incoming?2:1
        sheet.style.clipPath=incoming?'circle('+(part*164)+'% at 66% 107%)':'none'
        sheet.style.setProperty('--shift',offset*18+'px')
        plates[i].style.transform='scale('+(1+.065*Math.abs(offset))+')'
      }
      if(lens.classList.contains('refracting')){
        const a=step*(pos-i)+(step-w)/2
        b.style.maskImage='linear-gradient(90deg,black '+a+'px,transparent '+(a+2)+'px,transparent '+(a+w-2)+'px,black '+(a+w)+'px)'
      }else b.style.removeProperty('mask-image')
    }
  }
  function request(){if(!frame)frame=requestAnimationFrame(move)}
  function move(t){
    frame=0
    const elapsed=clamp((t-last)/1000,.001,.05)
    last=t
    const n=Math.ceil(elapsed*160),dt=elapsed/n
    const pressed=!!drag,goal=drag?.hit??index
    for(let i=0;i<n;i++){
      if(!drag?.moved){
        speed+=((goal-pos)*440-speed*34)*dt
        pos+=speed*dt
      }else if(t-drag.time>40)speed*=.86
      vLift+=((Number(pressed)-lift)*800-vLift*38)*dt
      lift+=vLift*dt
    }
    if(reduced.matches||((drag?.moved||Math.abs(pos-goal)<.001)&&Math.abs(speed)<.01&&Math.abs(lift-Number(pressed))<.002)){
      if(!drag?.moved)pos=goal
      lift=reduced.matches?0:Number(pressed)
      vLift=speed=0
      if(!drag&&settling){
        settling=false
        articles.forEach((article,i)=>{
          article.removeAttribute('style')
          plates[i].removeAttribute('style')
        })
        gallery.classList.remove('scrubbing')
      }
    }else request()
    paint()
  }
  function select(next){
    if(next!==index&&!reduced.matches&&!lift)vLift=30
    const previous=index
    index=limit(next)
    if(!settling)gallery.classList.remove('scrubbing')
    buttons.forEach((b,i)=>{
      b.setAttribute('aria-pressed',String(i===index))
      if(i===previous&&previous!==index){
        for(const animation of articles[i].getAnimations({subtree:true})){
          if(animation.id==='chapterEnter'||animation.id==='arc')animation.cancel()
        }
      }
      articles[i].inert=i!==index
      if(!settling&&previous!==index&&i===index&&!reduced.matches){
        const easing='cubic-bezier(.2,.8,.23,1)'
        articles[i].animate([{clipPath:'circle(0% at 66% 107%)'},{clipPath:'circle(164% at 66% 107%)'}],
          {id:'arc',duration:720,easing:'cubic-bezier(.33,.75,.18,1)'})
        plates[i].animate([{transform:'scale(1.065)'},{transform:'scale(1)'}],{duration:930,easing})
        ;[...articles[i].children].slice(1).forEach((el,n)=>{
          el.animate([{opacity:0,transform:'translateY(17px)'},{opacity:1,transform:'none'}],
            {id:'chapterEnter',duration:490,delay:240+n*42,fill:'backwards',easing})
        })
      }
    })
    request()
  }
  function release(commit){
    if(!drag)return
    const {id,moved,hit,time,onRail}=drag
    drag=null
    if(gallery.hasPointerCapture(id))gallery.releasePointerCapture(id)
    if(performance.now()-time>75)speed=0
    settling=(settling||moved)&&!reduced.matches
    const chosen=moved?Math.round(pos+clamp(speed*.055,-.32,.32)):hit
    select(commit&&(moved||onRail)?chosen:index)
  }
  gallery.onpointerdown=e=>{
    if(!e.isPrimary||drag||e.button!==0||e.target.closest('article button, article a')||!step)return
    const onRail=rail.contains(e.target)
    const hit=onRail?limit(Math.round((e.clientX-rail.getBoundingClientRect().left-origin)/step)):index
    drag={id:e.pointerId,hit,onRail,start:e.clientX,base:hit===index?pos:hit,time:performance.now(),moved:false}
    gallery.setPointerCapture(e.pointerId)
    vLift=22
    request()
  }
  window.addEventListener('pointermove',e=>{
    if(e.pointerId!==drag?.id)return
    glass.follow(e)
    drag.light=clamp((e.clientX-drag.start)*.32,-26,26)
    const delta=e.clientX-drag.start
    if(!drag.moved&&Math.abs(delta)<4)return
    if(!drag.moved){
      for(const animation of gallery.getAnimations({subtree:true})){
        if(animation.timeline===document.timeline)animation.cancel()
      }
      gallery.classList.add('scrubbing')
    }
    drag.moved=true
    const raw=drag.base+delta/(drag.onRail?step:-Math.min(480,gallery.clientWidth*.65))
    const next=limit(raw)+Math.tanh(raw-limit(raw))*.11
    const now=performance.now()
    speed=speed*.45+.55*clamp(1000*(next-pos)/Math.max(6,now-drag.time),-9,9)
    pos=next;drag.time=now
    request()
  },true)
  for(const type of ['pointerup','pointercancel'])window.addEventListener(type,e=>{
    if(e.pointerId===drag?.id)release(type==='pointerup')
  },true)
  window.addEventListener('blur',()=>release(false))
  window.addEventListener('keydown',e=>{if(drag&&e.key==='Escape'){release(false);e.stopImmediatePropagation()}},true)
  buttons.forEach((b,i)=>{
    b.onclick=e=>{if(!e.detail)select(i)}
    b.onkeydown=e=>{
      const next={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:3}[e.key]
      if(next===undefined)return
      e.preventDefault();buttons[limit(next)].focus({preventScroll:true});select(next)
    }
  })
  for(const img of plates)if(!img.complete)img.addEventListener('load',prepare,{once:true})
  const resize=new ResizeObserver(prepare)
  resize.observe(rail)
  resize.observe(gallery)
  reduced.addEventListener('change',()=>release(false))
  select(0)
  prepare()

  // Bypass the long product scroll when a destination is selected directly.
  function arrive(update){
    if(reduced.matches||!document.startViewTransition)return update()
    const transition=document.startViewTransition(update)
    transition.ready.catch(()=>{})
  }
  const scrollToElement=el=>el.scrollIntoView({block:'start',behavior:'instant'})
  gallery.querySelector('.heroActions a').onclick=e=>{
    e.preventDefault()
    $('skipProduct').focus({preventScroll:true})
    $('product').scrollIntoView({behavior:reduced.matches?'instant':'smooth'})
  }
  $('backArt').onclick=()=>arrive(()=>{
    gallery.hidden=false
    prepare()
    buttons[index].focus({preventScroll:true})
    scrollToElement($('lab'))
  })
  // Local entry, no URL or simulated time change.
  function enter(i){
    const id=['','perception','algorithm','tests'][i]
    const button=id?document.querySelector('[data-panel="'+id+'"]'):$('overview')
    if(button.getAttribute('aria-pressed')!=='true')button.click()
    if(i===1){
      $('loopLab').open=true
    }else if(i===3){
      $('engineJunction').open=true
      $('turnPolicy').value='gaps'
      $('turnPolicy').dispatchEvent(new Event('change'))
    }
    const target=i===3?$('engineJunction'):null
    if(id){
      const pane=$(id)
      pane.scrollTop=0
      if(target&&pane.scrollHeight>pane.clientHeight){
        pane.scrollTop=target.getBoundingClientRect().top-pane.getBoundingClientRect().top-pane.querySelector('.paneltitle').offsetHeight-12
      }
    }
    button.focus({preventScroll:true})
    const mobile=matchMedia('(max-width:760px)').matches
    scrollToElement(mobile&&id?(i===3?target:$(id)):$('desk'))
  }
  articles.forEach((a,i)=>a.querySelector('button').onclick=()=>arrive(()=>enter(i)))
  $('skipProduct').onclick=()=>arrive(()=>enter(0))
  document.querySelectorAll('.features button').forEach((button,i)=>{
    button.onclick=()=>arrive(()=>{
      if(!i)document.querySelector('.viewModes [data-view=dual]').click()
      enter(i)
    })
  })
})()

// Each instrument keeps its DOM and independent state when switching.
;(()=>{
  const icons=[
    'M2 19l3-9 4-5h6l4 5 3 9H2ZM5 10h14M6 14h2m8 0h2M5 19v2m14-2v2',
    'M3 10 21 3l-7 18-3-8Z',
    'M3 6h7m4 0h7M3 18h7m4 0h7M3 12h2m4 0h12M14 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M9 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M14 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
    'M2 12Q12 -3 22 12Q12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
    'M3 17a10 10 0 1 1 18 0H3ZM12 14l5-6M6 12h1M12 5v2',
    'M12 2 3 5v6q0 7 9 11 9-4 9-11V5ZM8 12l3 3 5-6',
    'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 3',
    'M3 4q5-1 9 2 4-3 9-2v15q-5-1-9 2-4-3-9-2ZM12 6v15',
    'M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0ZM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0'
  ]
  const list=$('panelList')
  ;[...list.children].forEach((b,i)=>{
    b.insertAdjacentHTML('afterbegin','<svg class="glyph" aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[i]+'"/></svg>')
  })
})()
;(()=>{
  const list=$('panelList'),intro=document.querySelector('#desk .intro')
  const heading=intro.querySelector('h1'),reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const print=document.createElement('div')
  print.className='chapterPrint'
  const images=[...document.querySelectorAll('.verses img')].map(img=>{
    const copy=img.cloneNode()
    copy.fetchPriority='low'
    print.append(copy)
    return copy
  })
  intro.append(print)
  const art={navigation:2,algorithm:2,perception:1,systems:0,tests:3,audit:3,bookLab:0,config:1}
  for(const pane of document.querySelectorAll('.board .instrumentPanel')){
    pane.querySelectorAll(':scope > details > summary').forEach((name,i)=>name.dataset.index=String(i+1).padStart(2,'0'))
  }
  let previous
  function change(){
    const active=list.querySelector('[aria-pressed=true]')
    if(active===previous)return
    const id=active.dataset.panel,pane=id?$(id):null
    heading.textContent=id?active.textContent.trim():'模拟驾驶台'
    images.forEach((img,i)=>img.classList.toggle('chosen',art[id]===i))
    for(const name of ['--tone','--tint']){
      if(pane)list.style.setProperty(name,getComputedStyle(pane).getPropertyValue(name))
      else list.style.removeProperty(name)
    }
    if(previous&&!reduced.matches){
      heading.animate([{transform:'translateY(8px)',opacity:0},{transform:'none',opacity:1}],
        {duration:370,easing:'cubic-bezier(.2,.8,.25,1)'})
      if(pane){
        const elements=[...pane.children].filter(el=>!el.hidden&&el.tagName!=='CANVAS').slice(0,5)
        elements.forEach((el,i)=>{
          el.getAnimations().filter(a=>a.id==='panelRise').forEach(a=>a.cancel())
          el.animate([{opacity:.2,transform:'translateY(12px)'},{opacity:1,transform:'none'}],
            {id:'panelRise',fill:'backwards',duration:340,delay:35*i,easing:'cubic-bezier(.19,.8,.22,1)'})
        })
      }
    }
    previous=active
  }
  new MutationObserver(change).observe(list,{subtree:true,attributes:true,attributeFilter:['aria-pressed']})
  change()
})()
