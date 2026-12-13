// Display only. Evaluations run locally with the pinned NGSIM source files.
;(()=>{
  const el=id=>document.getElementById(id)
  const data=recordedScores,model=el('recordModel'),slider=el('recordCursor')
  const roles={train:'训练',validation:'验证',test:'测试'}
  for(const s of data.summary){
    const group=document.createElement('span')
    group.textContent=roles[s.role]+' · '+s.selected
    const site=document.createElement('b')
    site.textContent=s.site==='lankershim'?'Lankershim':s.site.toUpperCase()
    group.append(site)
    el('recordSplit').append(group)
  }
  slider.max=data.rows.length-1
  const bars=data.rows.map(()=>{
    const bar=document.createElement('span')
    el('recordBars').append(bar)
    return bar
  })
  function focusSlot(){
    const index=+slider.value,row=data.rows[index],value=row[model.value]
    bars.forEach((bar,i)=>bar.classList.toggle('selected',i===index))
    el('recordSlot').value='片段 '+String(row.slot+1).padStart(2,'0')+' / '+data.rows.length
    el('recordDetail').textContent=value?
      '终点误差 '+value.fdeM.toFixed(3)+' m，匀速 '+row.cv.fdeM.toFixed(3)+' m。'+
      (Math.abs(value.fdeM-row.cv.fdeM)<.0005?'两者接近。':
        '所选模型'+(value.fdeM>row.cv.fdeM?'多':'少')+'偏离 '+Math.abs(value.fdeM-row.cv.fdeM).toFixed(3)+' m。'):
      '最后一帧没有足够的关联量测，无法估速。此段不计入两列均值。'
  }
  function compare(){
    const shadow=model.value==='stage4',value=shadow?data.shadow:data.model,cv=shadow?data.pairedCV:data.cv
    const diffs=data.rows.map(r=>r[model.value]?r[model.value].fdeM-r.cv.fdeM:null)
    const worse=diffs.filter(d=>d>1e-9).length
    el('recordCount').textContent='配对 '+value.count+' / '+data.rows.length+' 段 · '+worse+' 段终点误差增大'
    const tbody=el('recordValues')
    tbody.replaceChildren()
    for(const [name,k] of [['平均路径','adeM'],['平均终点','fdeM'],['终点 P95','p95M'],['最大终点','maxM']]){
      const row=tbody.insertRow()
      for(const v of [name,value[k].toFixed(3),cv[k].toFixed(3)])row.insertCell().textContent=v
    }
    const max=Math.max(.001,...diffs.map(d=>Math.abs(d)))
    bars.forEach((bar,i)=>{
      const d=diffs[i]
      bar.className=d===null?'missing':Math.abs(d)<1e-9?'tie':d>0?'loss':'gain'
      bar.style.height=Math.max(3,Math.abs(d)/max*44)+'px'
    })
    el('recordNext').disabled=!worse
    focusSlot()
  }
  el('recordNext').onclick=()=>{
    for(let n=1;n<=data.rows.length;n++){
      const i=(+slider.value+n)%data.rows.length,r=data.rows[i]
      if(r[model.value]?.fdeM>r.cv.fdeM+1e-9){slider.value=i;break}
    }
    focusSlot()
  }
  el('recordBars').onclick=e=>{
    const r=e.currentTarget.getBoundingClientRect()
    slider.value=Math.floor((e.clientX-r.left)*data.rows.length/r.width)
    focusSlot()
  }
  model.onchange=compare
  slider.oninput=focusSlot
  compare()
})()
