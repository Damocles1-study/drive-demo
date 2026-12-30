// Shared by the two CSS controls demos. The canvas lens keeps its own controls.
;(() => {
  const rail = document.getElementById('rail')
  const choices = [...rail.querySelectorAll('button')]
  const title = document.getElementById('title')
  const feed = document.getElementById('feed')
  const theme = document.getElementById('theme')

  function place() {
    const button = choices.find(b => b.getAttribute('aria-pressed') === 'true')
    // Measure in the layout coordinate system even when the bar is scaled.
    rail.style.setProperty('--indicator-x', button.offsetLeft + 'px')
    rail.style.setProperty('--indicator-width', button.offsetWidth + 'px')
  }

  function choose(button) {
    for (const b of choices) b.setAttribute('aria-pressed', String(b === button))
    title.textContent = button.dataset.title || button.textContent
    if (feed) {
      document.getElementById('lead').textContent = button.dataset.lead
    } else {
      document.body.dataset.scene = button.dataset.scene
    }
    place()
  }

  choices.forEach((button, i) => {
    button.addEventListener('click', () => choose(button))
    button.addEventListener('keydown', event => {
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      event.preventDefault()
      const index = i + (event.key === 'ArrowRight' ? 1 : -1)
      const next = choices[(index + choices.length) % choices.length]
      next.focus()
      choose(next)
    })
  })

  theme.addEventListener('click', () => {
    const dark = document.documentElement.dataset.glassTheme !== 'dark'
    document.documentElement.dataset.glassTheme = dark ? 'dark' : 'light'
    theme.setAttribute('aria-pressed', String(dark))
  })
  if (feed) {
    const updateBar = () => feed.parentElement.classList.toggle('scrolled', feed.scrollTop > 40)
    feed.addEventListener('scroll', updateBar, { passive: true })
    updateBar()
  }
  place()
  rail.classList.add('lg-sliding')
  if (window.ResizeObserver) {
    const observer = new ResizeObserver(place)
    for (const button of choices) observer.observe(button)
  } else {
    window.addEventListener('resize', place)
  }
})()
