// An illustrative model with its own scene. It never reads or advances a trip.
;(()=>{
  const product=$('product'),stage=product.querySelector('.exhibit'),canvas=$('modelCar')
  const steps=[...stage.querySelectorAll('.productSteps button')]
  const features=[...stage.querySelector('.features').children]
  const reduced=matchMedia('(prefers-reduced-motion:reduce)')
  const clamp=x=>Math.max(0,Math.min(1,x))
  const smooth=x=>clamp(x)**2*(3-2*clamp(x))
  const blend=(a,b,x)=>a+(b-a)*x
  const tones=[[255,153,91],[98,225,225],[255,166,96]]
  let render,queued=false,active=0,visible=false,grip=null
  const dock=stage.querySelector('.productSteps')
  const lens=document.createElement('div')
  lens.className='productLens'
  lens.setAttribute('aria-hidden','true')
  dock.append(lens)
  const glass=glassSurface(dock,steps,lens)
  new ResizeObserver(()=>{glass.prepare();request()}).observe(dock)
  function focusLens(progress){
    const pitch=steps[1].offsetLeft-steps[0].offsetLeft
    const x=steps[0].offsetLeft+pitch*(progress+.5)
    const lift=reduced.matches?0:grip?1:Math.abs(Math.sin(progress*Math.PI))
    const w=pitch+lift*30,h=44+lift*20
    lens.style.width=w+'px'
    lens.style.height=h+'px'
    lens.style.transform='translate3d('+(x-w/2)+'px,-50%,0)'
    lens.style.setProperty('--lift',lift)
    lens.classList.toggle('raised',lift>.14)
    glass.paint(x,w,h,lift,Math.round(progress))
    steps.forEach((el,i)=>{
      const start=(progress-i)*pitch+(pitch-w)/2
      el.style.maskImage=lens.classList.contains('refracting')?
        'linear-gradient(90deg,black '+start+'px,transparent '+(start+1)+'px,transparent '+(start+w-1)+'px,black '+(start+w)+'px)':''
    })
  }
  function show(){
    queued=false
    if(!visible||!product.offsetHeight)return
    const box=product.getBoundingClientRect(),travel=box.height-stage.offsetHeight
    const t=reduced.matches?active:2*clamp(-box.top/Math.max(1,travel))
    const p=grip?.moved?t:smooth((t-.1)/.8)+smooth((t-1.1)/.8)
    const next=Math.round(t)
    if(next!==active||!stage.dataset.step){
      active=next
      stage.dataset.step=next
      features.forEach((feature,i)=>{
        feature.inert=i!==next
        steps[i].setAttribute('aria-pressed',i===next)
      })
      if(!reduced.matches)features[next].animate([{opacity:0,transform:'translateY(15px)'},{opacity:1,transform:'none'}],
        {easing:'cubic-bezier(.2,.7,.2,1)',duration:410})
    }
    const color=tones[0].map((v,i)=>Math.round(blend(v,tones[1][i],Math.min(p,2-p))))
    stage.style.setProperty('--light',color.join(' '))
    focusLens(p)
    stage.style.setProperty('--progress',p)
    if(!render){
      try{render=studio(THREE)}
      catch{
        canvas.hidden=true
        canvas.nextElementSibling.hidden=false
        render=()=>{}
      }
    }
    render(p,reduced.matches?1:clamp(1-box.top/innerHeight))
  }
  function request(){
    if(!queued&&visible){queued=true;requestAnimationFrame(show)}
  }
  new IntersectionObserver(([entry])=>{
    visible=entry.isIntersecting
    request()
  }).observe(product)
  new ResizeObserver(request).observe(stage)
  addEventListener('scroll',request,{passive:true})
  reduced.addEventListener('change',request)
  canvas.addEventListener('webglcontextrestored',request)
  function seek(i,behavior='smooth'){
    if(reduced.matches){
      stage.removeAttribute('data-step')
      active=i;request()
    }else{
      const target=scrollY+product.getBoundingClientRect().top+(product.offsetHeight-stage.offsetHeight)*i/2
      scrollTo({top:Math.round(target),behavior})
    }
  }
  steps.forEach((button,i)=>{
    button.onclick=e=>{if(!e.detail||reduced.matches)seek(i)}
    button.onkeydown=e=>{
      const next={ArrowLeft:i-1,ArrowRight:i+1,Home:0,End:2}[e.key]
      if(next===undefined)return
      e.preventDefault()
      const n=Math.max(0,Math.min(2,next))
      steps[n].focus({preventScroll:true});seek(n)
    }
  })
  const position=e=>2*clamp(((e.clientX-dock.getBoundingClientRect().left-5)/steps[0].getBoundingClientRect().width-.5)/2)
  dock.onpointerdown=e=>{
    if(e.button||!e.isPrimary||reduced.matches||grip)return
    grip={id:e.pointerId,start:e.clientX,previous:active}
    dock.setPointerCapture(e.pointerId)
    request()
  }
  addEventListener('pointermove',e=>{
    if(grip?.id!==e.pointerId||(!grip.moved&&Math.abs(e.clientX-grip.start)<4))return
    grip.moved=true
    seek(position(e),'instant')
    request()
  },true)
  function finish(e){
    if(!grip||e.pointerId!==undefined&&grip.id!==e.pointerId)return
    const {id,previous}=grip
    grip=null
    if(dock.hasPointerCapture(id))dock.releasePointerCapture(id)
    if(e.type==='pointerup')seek(Math.round(position(e)))
    else if(e.key==='Escape')seek(previous,'instant')
    request()
  }
  for(const type of ['pointerup','pointercancel'])addEventListener(type,finish,true)
  addEventListener('blur',finish)
  addEventListener('keydown',e=>{if(grip&&e.key==='Escape')finish(e)})

  function studio(T){
    const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'low-power'})
    const scene=new T.Scene(),camera=new T.OrthographicCamera(-3,3,3,-3,.1,50)
    const car=new T.Group(),body=new T.Group(),frame=new T.Group(),radar=new T.Group()
    scene.add(car);car.add(body,frame,radar)
    // Long reflected softboxes wrap around the curved bodywork.
    const map=document.createElement('canvas')
    map.width=512;map.height=256
    const ctx=map.getContext('2d'),wash=ctx.createLinearGradient(0,0,0,256)
    for(const [p,c] of [[0,'#f2fbff'],[.26,'#67768a'],[.4,'#fff'],[.46,'#fcdfc4'],[.49,'#261b27'],[.66,'#141921'],[1,'#ac7553']])wash.addColorStop(p,c)
    ctx.fillStyle=wash;ctx.fillRect(0,0,512,256)
    ctx.fillStyle='#ffffff';ctx.fillRect(60,38,178,17);ctx.fillRect(350,26,29,109)
    const env=new T.CanvasTexture(map)
    env.mapping=T.EquirectangularReflectionMapping;env.colorSpace=T.SRGBColorSpace
    const paint=(color,reflectivity=.35)=>new T.MeshPhongMaterial({color,shininess:85,specular:0x888888,envMap:env,combine:T.MixOperation,reflectivity,side:T.DoubleSide})
    const pearl=paint(0xe9dfcd,.52),glass=paint(0x0c1922,.21),rubber=paint(0x12141b,.035),metal=paint(0x7d8588,.59)
    const solid=color=>new T.MeshBasicMaterial({color})
    const led=solid(0xfffbe4),red=solid(0xff3515),ice=solid(0x87ffff)
    const box=new T.BoxGeometry(),axis=new T.Vector3(0,1,0)
    function add(group,geo,mat,x=0,y=0,z=0){
      const m=new T.Mesh(geo,mat);m.position.set(x,y,z);group.add(m);return m
    }
    function block(group,mat,x,y,z,l,h,w){
      const m=add(group,box,mat,x,y,z);m.scale.set(l,h,w);return m
    }
    function seam(parent,points,mat,r){
      const path=new T.CatmullRomCurve3(points.map(a=>new T.Vector3(...a)))
      add(parent,new T.TubeGeometry(path,48,r,6,false),mat)
    }
    // Sweep rounded cross sections over a longitudinal spline.
    function shell(rows,material){
      const curve=new T.CatmullRomCurve3(rows.map(a=>new T.Vector3(...a)))
      const verts=[],indices=[],n=72
      for(let i=0;i<=80;i++){
        const {x,y,z}=curve.getPoint(i/80)
        for(let j=0;j<n;j++){
          const a=2*Math.PI*j/n,s=Math.sin(a),c=Math.cos(a)
          verts.push(x,.25+(y-.25)*(.5+.5*Math.sign(c)*Math.abs(c)**.46),z*Math.sign(s)*Math.abs(s)**.46)
          const k=i*n+j,l=i*n+(j+1)%n
          if(i)indices.push(k,l,k-n,k-n,l,l-n)
        }
      }
      const g=new T.BufferGeometry()
      g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setIndex(indices);g.computeVertexNormals()
      add(body,g,material)
    }
    shell([[-2.29,.73,0],[-2.26,.91,.7],[-2.1,1,.91],[-1.54,1.02,.97],[0,.98,.91],[1.53,.93,.97],[2.2,.76,.82],[2.36,.58,0]],pearl)
    shell([[-1.94,.87,.67],[-1.55,1.08,.85],[-.73,1.48,.81],[.12,1.5,.78],[.58,1.37,.79],[1.39,.87,.81]],glass)
    block(frame,rubber,0,.22,0,3.96,.18,1.69)
    for(let i=-6;i<=6;i++)block(frame,metal,i*.165,.37,0,.14,.15,1.29)
    for(const sign of [-1,1]){
      const z=sign*.914
      block(body,rubber,0,.36,z,2.28,.115,.07)
      seam(body,[[-1.7,.98,z*.87],[-.76,1.475,z*.6],[.12,1.495,z*.61],[.75,1.25,z*.78],[1.33,.95,z*.93]],pearl,.033)
      seam(body,[[-1.74,.92,z],[-.37,.88,z*.98],[.78,.85,z],[1.49,.83,z*1.04]],metal,.014)
      for(const x of [-.86,.14])block(body,glass,x,.803,z,.17,.035,.018)
      block(body,glass,.72,1,z*1.06,.22,.085,.18)
      for(const x of [-1.5,1.5]){
        const wheel=new T.Group()
        frame.add(wheel);wheel.position.set(x,.414,z)
        const disc=(r,d,offset,m)=>{add(wheel,new T.CylinderGeometry(r,r,d,64),m,0,0,sign*offset).rotation.x=Math.PI/2}
        disc(.405,.26,0,rubber);disc(.308,.022,.14,metal);disc(.282,.025,.15,glass);disc(.096,.038,.16,metal)
        for(let j=0;j<10;j++){
          const a=j*Math.PI/5
          block(wheel,metal,.18*Math.cos(a),.18*Math.sin(a),sign*.168,.25,.024,.015).rotation.z=a+.21
        }
        block(frame,metal,x,.39,0,.12,.12,1.73)
      }
    }
    seam(body,[[-2.07,.79,-.92],[-2.27,.79,-.76],[-2.322,.76,0],[-2.27,.79,.76],[-2.07,.79,.92]],red,.034)
    seam(body,[[1.89,.733,-.926],[2.2,.675,-.797],[2.37,.58,0],[2.2,.675,.797],[1.89,.733,.926]],led,.024)
    for(const [y,r,m] of [[1.55,.167,rubber],[1.59,.17,ice],[1.63,.16,pearl]])add(radar,new T.CylinderGeometry(r,r,.05,40),m,-.23,y,0)
    block(body,glass,-2.303,.554,0,.046,.158,.52)
    block(body,rubber,-2.274,.355,0,.052,.085,1.33)
    for(const z of [-.48,.48])block(body,red,-2.297,.39,z,.018,.019,.19)
    const waves=new T.Group()
    radar.add(waves)
    for(let i=0;i<7;i++){
      const ring=add(waves,new T.TorusGeometry(.47+i*.34,.008,5,144),new T.MeshBasicMaterial({transparent:true,color:0x90ffff}),-.23,1.6-i*.09,0)
      ring.rotation.x=Math.PI/2
    }
    const shadow=add(scene,new T.PlaneGeometry(6.5,3.6),new T.ShaderMaterial({
      transparent:true,depthWrite:false,
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:'varying vec2 v;void main(){gl_FragColor=vec4(0.,0.,0.,.88*(1.-smoothstep(.19,.5,length(v-.5))));}'
    }))
    shadow.rotation.x=-Math.PI/2
    scene.add(new T.HemisphereLight(0xfff7f0,0xb4aeaf,1.45))
    for(const [x,y,z,c] of [[5,5,1,0xffecd7],[-2,2,-4,0xffbf8a]]){
      const light=new T.DirectionalLight(c,2.4);light.position.set(x,y,z);scene.add(light)
    }
    let lastW=0,lastH=0
    return (p,entry)=>{
      const w=canvas.clientWidth,h=canvas.clientHeight
      if(!w||!h)return
      if(w!==lastW||h!==lastH){
        renderer.setPixelRatio(Math.min(2,devicePixelRatio,1500/w))
        renderer.setSize(w,h,false);lastW=w;lastH=h
      }
      const scan=Math.min(p,2-p),split=Math.max(0,p-1)
      const width=Math.max(5.95, (3.8+split*1.45+.94*scan)*w/h)
      camera.left=-width/2;camera.right=width/2;camera.top=width*h/w/2;camera.bottom=-camera.top
      camera.updateProjectionMatrix()
      const angle=-.77+p*1.88-(1-entry)*.84,elevation=.29+.53*scan+.18*split
      const center=new T.Vector3(0,.82+.68*split,0)
      camera.position.set(0,0,11).applyAxisAngle(new T.Vector3(1,0,0),-elevation).applyAxisAngle(axis,angle).add(center)
      camera.lookAt(center)
      radar.position.y=split*1.23+scan*.57;body.position.y=split*1.23
      waves.visible=scan>.01
      waves.children.forEach((m,i)=>{m.material.opacity=scan*(1-i*.12);m.scale.setScalar(.7+.3*scan)})
      renderer.render(scene,camera)
    }
  }
})()
