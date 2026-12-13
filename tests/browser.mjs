import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {route,config,read,longRoute} from './fixture.mjs'
import {files,version,serve,checkCache} from './site.mjs'

const {server,url}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true})
const result={chrome:browser.version(),version,bytes:files.reduce((n,f)=>n+Buffer.byteLength(read(f)),0),devices:[]}
try{
  for(const mobile of [false,true]){
    const viewport=mobile?{width:390,height:844}:{width:1440,height:900}
    const ctx=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:mobile?2:1})
    const page=await ctx.newPage()
    const errors=[]
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))errors.push(m.text())})
    await page.addInitScript(({route,config})=>{
      if(!sessionStorage.getItem('drive.route')){
        sessionStorage.setItem('drive.route',JSON.stringify(route))
        sessionStorage.setItem('drive.config',JSON.stringify({trip:'auto',period:'rush',weather:'soft',body:'sedan',drive:'front',power:'ev',energy:'normal',sensor:'fusion',...config}))
      }
    },{route,config})
    await page.goto(url,{waitUntil:'load'})
    const report=await page.evaluate(async()=>{
      await tripReady
      if($('runTag').dataset.engine!=='worker'||!scene||!run.done||$('projectLog').open||!$('err').hidden)throw Error('initialization')
      const loadMs=Math.round(performance.getEntriesByType('navigation')[0].loadEventEnd)
      const sample=()=>new Promise(resolve=>{
        const frames=[]
        function step(t){
          frames.push(t)
          if(t-frames[0]<3000)return requestAnimationFrame(step)
          const gaps=frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b)
          resolve({fps:+(1000*gaps.length/(t-frames[0])).toFixed(1),p95ms:+gaps[Math.ceil(.95*gaps.length)-1].toFixed(1)})
        }
        requestAnimationFrame(step)
      })
      await new Promise(r=>setTimeout(r,700))
      const timing=await sample()
      pause()
      const elapsed=frames.at(-1).t
      const assertWorker=()=>{if($('runTag').dataset.engine!=='worker')throw Error('unexpected fallback')}
      const builds=[],dispatchMs=[]
      for(let i=0;i<3;i++){
        const start=performance.now()
        const result=build()
        dispatchMs.push(Math.round(performance.now()-start))
        await result
        assertWorker()
        builds.push(Math.round(performance.now()-start))
      }
      return {view,loadMs,elapsed,frames:frames.length,builds,dispatchMs,ratio:scene.renderer.getPixelRatio(),...timing,
        overflow:document.documentElement.scrollWidth-innerWidth,gl:scene.renderer.getContext().getParameter(7937)}
    })
    console.error(viewport.width,report)
    assert.equal(report.overflow,0)
    assert.equal(report.elapsed,240.6)
    assert.ok(report.fps>0)
    await checkCache(page)
    const smoke=await page.evaluate(async()=>{
      const click=sel=>document.querySelector(sel).click()
      const views=[]
      jump(50)
      for(const b of document.querySelectorAll('[data-view]')){
        b.click()
        if(view!==b.dataset.view||playback.tick!==50||$('cabSpeed').textContent!==String(Math.round(frames[playback.tick].v*3.6)))throw Error('view')
        views.push(view)
      }
      click('#vision');click('#vision')
      for(const b of document.querySelectorAll('[data-panel]')){
        b.click()
        if($(b.dataset.panel).hidden)throw Error('panel')
      }
      click('[data-panel=bookLab]')
      const labs=[]
      for(const o of $('bookMode').options){
        $('bookMode').value=o.value
        $('bookMode').onchange()
        click('#bookFind')
        const i=playback.tick
        click('#bookNext')
        if(!$('bookResult').textContent||playback.tick!==i+1||$('bookTime').textContent!==frames[playback.tick].t.toFixed(1)+' s')throw Error(o.value)
        labs.push(o.value)
      }
      click('#planTrip');click('#calculate')
      if($('applyRoute').disabled)throw Error('route')
      click('#closePlanner')
      const lessons={}
      for(const id of ['trackingLesson','cornerLesson']){
        click('#'+id);await tripReady
        if($('trackSteps').hidden)throw Error(id)
        const phases=[]
        for(const phase of ['seen','predict','match']){
          click('[data-track-step='+phase+']')
          const f=frames[playback.tick],t=f.motorTracks.find(a=>a.key===ObservationView.focus(f))
          if(t.phase!==phase||playback.playing)throw Error(phase)
          phases.push([f.t,t.key,t.obstruction,t.match?.error??null])
        }
        lessons[id]=phases
        click('#returnTrip');await tripReady;pause()
        if(N.route.trackingLesson)throw Error('return')
      }
      click('#projectLog summary')
      const log=$('projectLog'),date=$('journalDate'),topic=$('journalTopic'),content=$('journalEntries')
      const toggled=()=>new Promise(resolve=>log.addEventListener('toggle',resolve,{once:true}))
      await toggled()
      const first=()=>content.querySelector('p')?.textContent===projectJournal[0].command&&$('journalPrev').disabled
      if(!first())throw Error('earliest command')
      const dates=[...new Set(projectJournal.map(r=>r.date))].sort()
      if([...date.options].map(o=>o.value).join()!==dates.join())throw Error('dates')
      for(const day of dates){
        date.value=day
        date.dispatchEvent(new Event('change'))
        const rows=projectJournal.filter(r=>r.date===day)
        let i=0
        for(let j=0;j<topic.length;j++){
          topic.selectedIndex=j
          topic.dispatchEvent(new Event('change'))
          const start=i++
          while(rows[i]&&/^继续[。！!]*$/.test(rows[i].command.trim()))i++
          if(content.querySelector('p').textContent!==rows[start].command)throw Error('command order')
          const group=rows.slice(start,i)
          const launches=group.filter(r=>/^继续[。！!]*$/.test(r.command.trim()))
          if(launches.length){
            const parent=launches.length===group.length?content:content.querySelector('details')
            if(parent!==content&&parent.open)throw Error('launches not folded')
            if(parent.querySelectorAll('details').length!==launches.length)throw Error('launch group')
            if(parent.querySelector('p').textContent!==[...new Set(launches.map(r=>r.command))].join('、'))throw Error('launch text')
          }
          for(const row of group)for(const field of ['request','changes','next'])
            if(!content.textContent.includes(row[field]))throw Error('missing '+field)
          if(log.scrollWidth>log.clientWidth+1)throw Error('journal overflow')
        }
        if(i!==rows.length)throw Error('missing records')
      }
      if(!$('journalNext').disabled||!content.textContent.includes(projectJournal.at(-1).command))throw Error('last command')
      for(let i=dates.length-1;i>0;i--){
        date.value=dates[i]
        date.dispatchEvent(new Event('change'))
        click('#journalPrev')
        if(date.value!==dates[i-1]||topic.selectedIndex!==topic.length-1)throw Error('previous day')
        click('#journalNext')
        if(date.value!==dates[i]||topic.selectedIndex)throw Error('next day')
      }
      click('#projectLog summary')
      await toggled()
      click('#projectLog summary')
      await toggled()
      if(!first())throw Error('journal reopen')
      return {views,labs,lessons,entries:projectJournal.length}
    })
    if(!mobile){
      await page.evaluate(()=>{$('probeRun').click();$('testStart').click()})
      await page.waitForFunction(()=>!$('probeRun').disabled)
      report.probe=await page.locator('#probeOut .readout').allTextContents()
      assert.equal(report.probe.length,2)
      assert.match(report.probe[0],/开阔视野/)
      assert.match(report.probe[1],/镜头遮挡/)
      await page.waitForFunction(()=>!document.getElementById('testStart').disabled,null,{timeout:90000})
      report.worker=await page.locator('#testStatus').textContent()
      assert.match(report.worker,/完成 12 趟 · 12 趟通过 · 0 趟待复核/)
      const cdp=await ctx.newCDPSession(page)
      report.memory=[]
      for(let i=0;i<=5;i++){
        if(i)await page.evaluate(async()=>{await activateRoute(N.route,0,false,20261212);pause()})
        await cdp.send('HeapProfiler.collectGarbage')
        const {usedSize}=await cdp.send('Runtime.getHeapUsage')
        report.memory.push({heapMiB:+(usedSize/1048576).toFixed(2),...await page.evaluate(()=>scene.renderer.info.memory)})
      }
      await page.evaluate(async r=>{await activateRoute(r,0,false,20261212);pause();await finishStage();pause()},longRoute)
      const next=await page.evaluate(()=>[N.stage,frames[0].km,frames[0].energy,frames[0].t,frames[0].v])
      assert.ok(next[0]===1&&next[1]>0&&next[2]<74)
      report.next=next
    }
    await ctx.setOffline(true)
    assert.ok((await page.reload()).fromServiceWorker())
    await page.evaluate(()=>tripReady)
    assert.ok(await page.evaluate(()=>!$('projectLog').open&&!!scene&&frames.length>1&&run.done))
    await ctx.setOffline(false)
    if(!mobile)for(const [legacy,panel] of Object.entries({braking:'systems',junction:'perception',journey:'audit'})){
      await page.goto(url+legacy+'.html')
      await page.waitForURL('**/index.html?lab='+legacy)
      await page.locator('#'+panel).waitFor({state:'visible'})
    }
    assert.deepEqual(errors,[])
    result.devices.push({viewport,...report,...smoke,offline:true})
    await ctx.close()
  }
  console.log(JSON.stringify(result,null,2))
}finally{await browser.close();server.close()}
