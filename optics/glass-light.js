// Optional reflection for CSS controls. No page pixels are sampled.
;(() => {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  document.querySelectorAll('.lg-material').forEach(el => {
    let frame = 0
    let point = null
    function reset() {
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      point = null
      el.style.removeProperty('--lg-light-x')
      el.style.removeProperty('--lg-light-y')
    }
    function update(event) {
      if (reduced.matches) return
      point = { x: event.clientX, y: event.clientY }
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        const rect = el.getBoundingClientRect()
        if (!point || !rect.width || !rect.height) return
        const clamp = n => Math.max(0, Math.min(100, n)) + '%'
        el.style.setProperty('--lg-light-x', clamp((point.x - rect.left) / rect.width * 100))
        el.style.setProperty('--lg-light-y', clamp((point.y - rect.top) / rect.height * 100))
      })
    }
    el.addEventListener('pointermove', update, { passive: true })
    el.addEventListener('pointerdown', update, { passive: true })
    el.addEventListener('pointerleave', reset)
    el.addEventListener('pointercancel', reset)
    el.addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') reset() })
    reduced.addEventListener?.('change', reset)
  })
})()
