// A static engraving. The ridges converge on the same vanishing point as the road.
;(() => {
  const canvas = document.getElementById('horizon')
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  new ResizeObserver(([{contentRect:{width,height}}]) => {
    if (!width || !height) return
    const scale = Math.min(3, Math.max(2, devicePixelRatio))
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    ctx.scale(canvas.width / 960, canvas.height / 180)
    draw(width, height)
  }).observe(canvas)
  function draw(width, height) {
    const paper = getComputedStyle(document.body).getPropertyValue('--paper').trim()
    const ink = '#3c3933'
    let seed = 379
    const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647
    function path(d, color, width = 1, fill = '') {
      const shape = new Path2D(d)
      if (fill) { ctx.fillStyle = fill; ctx.fill(shape) }
      ctx.strokeStyle = color
      ctx.lineWidth = width
      ctx.stroke(shape)
    }
    ctx.fillStyle = '#d56140'
    ctx.beginPath()
    ctx.ellipse(531, 74, 43 * height * 960 / (width * 180), 43, 0, 0, 2 * Math.PI)
    ctx.fill()
    for (const [x,y,k] of [[390,49,1],[362,44,.65],[411,34,.78]]) {
      ctx.save()
      ctx.translate(x,y)
      ctx.scale(k,k)
      path('M-8 -2Q-3 -2 0 2Q2 -2 7 -4Q1 0 0 4Z',ink,.5,ink)
      ctx.restore()
    }
    // Each family of curves gets finer towards the skyline.
    function ridge(profile, n, drift, color, weight) {
      const line = t => profile.map(([x,y],i) =>
        (i ? (i%3===1?'C':' ') : 'M') + (x+drift*t)+' '+(y+(189-y)*t)
      ).join('')
      path(line(0)+'V220H-200Z',paper,1,paper)
      n = Math.max(4, Math.round(n * height / 245))
      for(let i=0;i<n;i++){
        const t = (i/n)**1.17
        path(line(t),color,weight*(.9+rand()*.25)*150/height)
      }
    }
    ridge([[-200,130],[80,124],[135,85],[220,95],[295,105],[309,68],[379,80],[441,92],[444,109],[511,95],[635,55],[769,133],[1100,70]],30,55,'#bcb8af',.64)
    ridge([[-200,115],[140,177],[186,46],[300,87],[405,125],[451,119],[504,112],[620,95],[693,33],[768,53],[840,71],[920,140],[1150,120]],40,-85,'#938e84',.67)
    ridge([[-200,149],[80,174],[229,64],[352,105],[466,143],[580,115],[650,106],[772,90],[876,47],[1120,77]],36,102,'#696860',.76)
    ridge([[-210,138],[180,185],[245,92],[408,124],[510,144],[620,120],[733,98],[855,74],[908,150],[1080,75]],34,-100,'#57564c',.8)
    ridge([[-200,170],[147,115],[279,120],[392,143],[480,163],[683,126],[793,121],[925,115],[944,91],[1160,118]],23,51,ink,.91)
    // Winding road, from the same distant point to two different shoulders.
    const road = t => 'M523 116 C480 121 616 117 '+(550+12*t)+' 126 S'+
      (393+26*t)+' 133 '+(449+56*t)+' 145 S'+(608+91*t)+' 159 '+(416+196*t)+' 186'
    ctx.save()
    const right = road(1)
    const left = ' C608 159 505 157 449 145 C393 133 484 135 550 126 C616 117 480 121 523 116Z'
    path(right+'H416'+left,ink,.85,paper)
    for(const t of [.04,.08,.92,.96])path(road(t),ink,.8*150/height)
    ctx.setLineDash([8,6])
    path(road(.5),'#ad4c31',1.35)
    ctx.restore()
  }
})()
