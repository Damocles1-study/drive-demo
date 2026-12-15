// The tour points at the existing controls. Each experiment keeps its own clock.
;(()=>{
  const guide=$('guide'),tour=$('tourPanel')
  const steps=[
    ['algorithm','为什么减速？','找出“当前最低”的限速条件。点“下一次决策变化”，看看主导条件何时改变。'],
    ['perception','车辆看到了什么？','这是单独的直道仿真。拖动时间轴，比较绿色量测点和棕色真值，再看蓝底标出的目标速度。'],
    ['tests','预测会错多远？','实采片段 29 中，首选预测比匀速多偏离了 6.762 米。点“下一处退化”，再找一个反例。']
  ]
  let step=0,sequence=0
  function leave(){
    sequence++
    tour.hidden=true
    $('tourStart').setAttribute('aria-pressed','false')
  }
  document.addEventListener('tripbuild',()=>{
    if(tour.hidden)return
    sequence++
    if(step===0)$('tourTip').textContent=steps[0][2]
  })
  document.addEventListener('itinerarychange',leave)
  document.querySelectorAll('#overview,[data-panel],[data-app]').forEach(b=>b.addEventListener('click',leave))
  async function visit(i){
    pause()
    const [panel,title,tip]=steps[i]
    step=i
    const pane=$(panel)
    if(pane.hidden)document.querySelector('[data-panel="'+panel+'"]').click()
    // Opening a panel also dismisses a previous tour. Own the new selection.
    const active=++sequence
    pane.querySelector('.paneltitle').after(tour)
    tour.hidden=false
    $('tourStart').setAttribute('aria-pressed','true')
    $('tourStep').textContent=(i+1)+' / 3　'+title
    $('tourTip').textContent=tip
    $('tourPrev').disabled=!i
    $('tourNext').textContent=['看感知 →','看实采 →','回到驾驶台'][i]
    if(i===0)$('algoNotice').textContent=''
    draw()
    if(i===0){
      if(pendingTrip)await tripReady
      if(active!==sequence)return
      const index=frameIndex()
      const bend=index.findIndex(f=>f.mode==='弯道预减速')
      if(bend>=0)jump(bend)
      else $('nextDecision').click()
      const frame=currentFrame()
      $('tourTip').textContent='定位到'+frame.t.toFixed(1)+' 秒，'+frame.mode+'。'+tip
    }else if(i===1){
      $('loopLab').open=true
      $('loopCase').value='25'
      $('loopCase').onchange()
      $('loopBrake').click()
    }else{
      $('recordLab').open=true
      $('recordModel').value='stage4'
      $('recordCursor').value='28'
      $('recordModel').onchange()
    }
    pane.scrollTop=0
    $('tourStep').focus({preventScroll:true})
    if(matchMedia('(max-width:760px)').matches)pane.scrollIntoView({block:'start'})
    else if(!$('gallery').hidden)$('desk').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'})
    else if(document.querySelector('.board').getBoundingClientRect().top<0)$('lab').scrollIntoView()
  }
  function finish(){
    leave()
    const current=document.querySelector('[data-panel][aria-pressed=true]')
    current?.click()
    const compact=$('gallery').hidden
    $(compact?'lab':'desk').scrollIntoView()
    $(compact?'tourStart':'overview').focus({preventScroll:true})
  }
  $('tourNext').onclick=()=>step===steps.length-1?finish():visit(step+1)
  $('tourPrev').onclick=()=>visit(step-1)
  $('tourExit').onclick=finish
  $('tourStart').onclick=()=>visit(0)
  function show(faq){
    $('guideSteps').hidden=faq
    $('guideFaq').hidden=!faq
    $('guideHow').setAttribute('aria-pressed',!faq)
    $('guideQuestions').setAttribute('aria-pressed',faq)
    if(!guide.open)guide.showModal()
    guide.scrollTop=0
  }
  $('helpOpen').onclick=$('guideHow').onclick=()=>show(false)
  $('faqOpen').onclick=$('guideQuestions').onclick=()=>show(true)
  $('guideClose').onclick=()=>guide.close()
  $('guideStart').onclick=()=>{guide.close();visit(0)}
  guide.addEventListener('keydown',e=>e.stopPropagation())
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!guide.open&&!tour.hidden){e.stopImmediatePropagation();finish()}
  },true)
  if(guidedEntry)visit(0)
})()
