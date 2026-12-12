import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {serve,checkCache} from './site.mjs'
import {fixedRoutes} from './routes.mjs'
const {url,server}=await serve()
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome'})
try{
  for(const mobile of [false,true]){
    const context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile})
    const page=await context.newPage(),errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    await page.addInitScript(route=>{
      sessionStorage.setItem('drive.route',JSON.stringify(route))
      sessionStorage.setItem('drive.config',JSON.stringify({seed:20261212}))
    },fixedRoutes()[0])
    await page.goto(url,{waitUntil:'networkidle'})
    await checkCache(page)
    await context.setOffline(true)
    assert.ok((await page.reload()).fromServiceWorker())
    await page.evaluate(()=>tripReady)
    await page.click('[data-panel="audit"]')
    await page.click('#contactAudit summary')
    const initial=await page.evaluate(()=>{pause();return playback.tick})
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#scanInfo'),/帧 · 共 [1-9]/)
    assert.equal(await page.evaluate(()=>playback.tick),initial)
    const first=page.locator('#scanRows button').first()
    await first.click()
    assert.equal(await page.evaluate(()=>playback.tick),Number(await first.getAttribute('data-tick')))
    await page.click('#contactAudit summary')
    await page.click('#laneAudit summary')
    await page.locator('#laneRows button').first().click()
    await page.waitForSelector('#trialMap')
    const tick=await page.evaluate(()=>playback.tick)
    assert.match(await page.textContent('#trialResult'),/发生接触/)
    await page.click('#narrowExample')
    assert.match(await page.textContent('#trialTitle'),/固定难例/)
    const result=()=>page.textContent('#trialResult')
    assert.match(await result(),/发生接触/)
    const time=await page.inputValue('#trialTick')
    await page.locator('#trialTick').press('Home')
    assert.equal(await page.inputValue('#trialTick'),'0')
    await page.click('#trialHit')
    assert.equal(await page.inputValue('#trialTick'),time)
    await page.selectOption('#trialMode','guarded')
    assert.match(await result(),/未驶离/)
    await page.selectOption('#trialMode','together')
    assert.match(await result(),/发生接触/)
    await page.selectOption('#trialMode','reserve')
    assert.match(await result(),/缺少避让空间/)
    await page.selectOption('#strip','added')
    assert.match(await result(),/2 \/ 2.*全部驶离/)
    await page.selectOption('#trialSight','8')
    assert.match(await result(),/视距不足/)
    await page.selectOption('#trialSight','40')
    await page.selectOption('#queueSize','3')
    assert.match(await result(),/路段不足/)
    await page.selectOption('#queueSize','1')
    assert.ok(await page.evaluate(tick=>!playback.playing&&tick===playback.tick&&
      !$('projectLog').open&&document.documentElement.scrollWidth===innerWidth&&
      $('trialMap').getBoundingClientRect().width>180,tick))
    await page.selectOption('#laneSearch','chain')
    assert.match(await result(),/越出推算路缘/)
    await page.click('#trialHit')
    assert.equal(await page.inputValue('#trialTick'),'6')
    await page.click('#shortExample')
    assert.match(await result(),/未检出接触或越界/)
    await page.selectOption('#laneSearch','single')
    assert.match(await result(),/路段不足/)
    await page.selectOption('#laneSearch','chain')
    assert.match(await result(),/2 \/ 2/)
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&
      $('meetingOptions').scrollWidth<=$('meetingOptions').clientWidth+1))
    if(process.env.CAPTURE)await page.screenshot({path:'.bench/lab-'+mobile+'.png'})
    await page.click('[data-panel="config"]')
    await page.selectOption('#meeting','yield')
    assert.ok(await page.evaluate(()=>tripReady))
    assert.equal(await page.locator('#scanRows button').count(),0)
    await page.click('#travelLab summary')
    await page.click('#joinRoute')
    assert.ok(await page.evaluate(()=>tripReady))
    const joined=await page.evaluate(()=>N.route.continuous&&N.stages.length===1&&
      run.done&&run.cfg.meeting==='yield'&&$('runTag').dataset.engine==='worker'&&
      $('seamList').childElementCount===2)
    assert.ok(joined)
    await page.locator('#seamList button').first().click()
    assert.ok(await page.evaluate(()=>!playback.playing&&currentFrame().v>0&&
      frames[playback.tick-1].id!==currentFrame().id&&Math.abs(frames[playback.tick-1].t+.2-currentFrame().t)<1e-6))
    await page.click('#joinRoute')
    assert.ok(await page.evaluate(()=>tripReady))
    assert.ok(await page.evaluate(()=>N.stages.length===3&&N.stage===0&&!N.route.continuous&&
      playback.tick===0&&!$('seamList').childElementCount))
    if(!mobile){
      await page.addScriptTag({path:'tests/snapshot-check.js'})
      for(const [index,continuous,t,id] of [[8,false,261.4,'救护车21'],[10,true,185.6,'对向车22']]){
        const probe=await page.evaluate(async({route,t,id})=>{
          $('meeting').value='legacy'
          await activateRoute(route,0,false,20261212,0,{play:false})
          const tick=Math.round(t*5),old=frames[tick]
          const original=old.actors.some(a=>a.id===id&&DriveChecks.contact(old.p,a,1.92))
          $('meeting').value='yield'
          $('meeting').dispatchEvent(new Event('change'))
          await tripReady
          const actual=frames[tick],check=compareFrames()
          const sync=simulateHere({config:cfg()})
          const waiting=sync.frames.findIndex(f=>f.actors.some(a=>a.id===id&&a.waiting))
          for(const i of [tick,0,frames.length-1,waiting,waiting+1,tick-1]){
            if(i>=0)check(frames[i],sync.frames[i],'yield/'+i)
          }
          return {original,waiting,engine:$('runTag').dataset.engine,done:run.done,
            contact:actual.actors.some(a=>DriveChecks.contact(actual.p,a,1.92))}
        },{route:{...fixedRoutes()[index],continuous},t,id})
        console.log(index,probe)
        assert.ok(probe.original&&!probe.contact&&probe.done&&probe.waiting>0&&probe.engine==='worker')
      }
    }
    await page.evaluate(async route=>{
      $('meeting').value='smooth'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
    },fixedRoutes()[10])
    const smooth=await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      const read=(frames,i)=>frames[i].actors.find(a=>a.id==='对向车22')
      const ticks=[905,910,911,915,930,940]
      return {engine:$('runTag').dataset.engine,mode:run.cfg.meeting,arrival:run.done,
        equal:ticks.every(i=>JSON.stringify(read(frames,i))===JSON.stringify(read(sync.frames,i))),
        speeds:ticks.map(i=>read(frames,i)?.speed),view:read(frames,911).view}
    })
    assert.equal(smooth.engine,'worker')
    assert.equal(smooth.mode,'smooth')
    assert.ok(smooth.arrival&&smooth.equal)
    assert.ok(smooth.speeds[0]===-4&&smooth.speeds[1]>-4&&smooth.speeds[2]<0&&smooth.speeds[3]===0)
    assert.equal(smooth.view,'视角')
    await page.evaluate(async route=>{
      $('meeting').value='traffic'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
      pause()
    },fixedRoutes()[0])
    await page.click('[data-panel="audit"]')
    await page.click('#contactAudit summary')
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#scanInfo'),/3375 帧 · 共 0 对接触/)
    assert.match(await page.textContent('#driverTotals'),/越线 15 次.*红灯 0 次/)
    for(const label of ['让行人','等灯','跟驰','等待过街']){
      const button=page.locator('#driverMoments button').filter({hasText:label})
      await button.click()
      assert.equal(await page.evaluate(()=>playback.tick),Number(await button.getAttribute('data-tick')))
      assert.ok((await page.textContent('#driverNow')).includes(label))
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth&&
      !$('projectLog').open&&!playback.playing&&$('runTag').dataset.engine==='worker'))
    if(process.env.CAPTURE){
      await page.locator('#driverLab').screenshot({path:'.bench/drivers-'+mobile+'.png'})
    }
    const matched=await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      return [178,1815,0,2048,100,frames.length-1].every(i=>
        JSON.stringify(frames[i].actors)===JSON.stringify(sync.frames[i].actors))
    })
    assert.ok(matched)
    assert.ok(await page.evaluate(async()=>{
      $('scanTrip').click()
      const started=$('scanTrip').textContent==='停止复核'
      await build()
      return started&&!$('driverMoments').childElementCount&&!$('scanInfo').textContent
    }))
    await page.evaluate(async route=>{
      $('meeting').value='world'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
      pause()
    },fixedRoutes()[3])
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#scanInfo'),/2853 帧 · 共 0 对接触/)
    assert.match(await page.textContent('#driverTotals'),/显示范围外累计 [1-9]\d+ 个对象帧.*全段越线 32 次.*红灯 0 次/)
    await page.locator('#driverMoments button').filter({hasText:'施工绕行'}).click()
    assert.match(await page.textContent('#driverNow'),/行人 22.*施工绕行.*每圈多走 1.06 米/)
    assert.ok(await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      return !$('worldNote').hidden&&!$('projectLog').open&&!playback.playing&&
        $('runTag').dataset.engine==='worker'&&document.documentElement.scrollWidth===innerWidth&&
        [playback.tick,1774,128,frames.length-1].every(i=>
          !frames[i].outside&&JSON.stringify(frames[i].actors)===JSON.stringify(sync.frames[i].actors))
    }))
    await page.evaluate(async route=>{
      $('meeting').value='junction'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
      pause()
    },fixedRoutes()[0])
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#crossNote'),/28 个多臂路口中，5 个接入横向来车，5 辆获准，5 辆驶离/)
    assert.match(await page.textContent('#driverTotals'),/横向越线 5 次，其中黄灯 0 次、红灯 0 次/)
    assert.match(await page.textContent('#scanInfo'),/3542 帧 · 共 0 对接触/)
    for(const label of ['横向获准','横向越线','横向驶离']){
      const button=page.locator('#driverMoments button').filter({hasText:label})
      await button.click()
      assert.equal(await page.evaluate(()=>playback.tick),Number(await button.getAttribute('data-tick')))
      assert.match(await page.textContent('#driverNow'),/横向车/)
    }
    assert.ok(await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      return !$('projectLog').open&&!playback.playing&&$('runTag').dataset.engine==='worker'&&
        document.documentElement.scrollWidth===innerWidth&&[playback.tick,1460,2490,3200,128].every(i=>
          JSON.stringify(frames[i].actors)===JSON.stringify(sync.frames[i].actors))
    }))
    if(!await page.evaluate(()=>$('laneAudit').open))await page.click('#laneAudit summary')
    assert.match(await page.textContent('#laneRows'),/可预约/)
    assert.match(await page.textContent('#laneRows'),/无地图信号点/)
    assert.match(await page.textContent('#driverTotals'),/原路幅警示 2 组/)
    await page.locator('#driverMoments button').filter({hasText:'原路幅覆盖不足'}).click()
    assert.equal(await page.evaluate(()=>playback.tick),924)
    await page.evaluate(async route=>{
      $('meeting').value='crosswalk'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
      pause()
    },fixedRoutes()[5])
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#crossNote'),/共 1 条，调整 1 条/)
    assert.match(await page.textContent('#scanInfo'),/2918 帧 · 共 0 对接触/)
    await page.locator('#driverMoments button').filter({hasText:'调整过街位置'}).click()
    assert.match(await page.textContent('#driverNow'),/行人 17.*向后移 3.5 米/)
    assert.ok(await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      return !$('projectLog').open&&!playback.playing&&$('runTag').dataset.engine==='worker'&&
        document.documentElement.scrollWidth===innerWidth&&[playback.tick,970,1010,128].every(i=>
          JSON.stringify(frames[i].actors)===JSON.stringify(sync.frames[i].actors))
    }))
    await page.evaluate(async route=>{
      $('meeting').value='priority'
      await activateRoute({...route,continuous:true},0,false,20261212,0,{play:false})
      pause()
    },fixedRoutes()[0])
    await page.click('#scanTrip')
    await page.waitForFunction(()=>$('scanTrip').textContent==='再次复核')
    assert.match(await page.textContent('#crossNote'),/无信号窄道共 6 处，6 辆获准，6 辆驶离/)
    assert.match(await page.textContent('#scanInfo'),/共 0 对接触/)
    await page.locator('#driverMoments button').filter({hasText:'窄道获准'}).click()
    assert.match(await page.textContent('#driverNow'),/窄道来车/)
    assert.ok(await page.evaluate(()=>{
      const sync=simulateHere({config:cfg()})
      return !$('projectLog').open&&!playback.playing&&$('runTag').dataset.engine==='worker'&&
        document.documentElement.scrollWidth===innerWidth&&run.transfers.length>0&&
        run.transfers.every(({tick})=>[tick+1,tick-1,tick].every(i=>
          JSON.stringify(frames[i].actors)===JSON.stringify(sync.frames[i].actors)))
    }))
    assert.deepEqual(errors,[])
    console.log({mobile,tick,time})
    await context.close()
  }
}finally{await browser.close();server.close()}
