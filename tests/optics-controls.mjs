import assert from 'node:assert/strict'
import { chromium } from 'playwright'

// Run directly from the checkout or point SITE_URL to a deployed drive-demo/.
const root = process.env.SITE_URL
  ? new URL('optics/', process.env.SITE_URL)
  : new URL('../optics/', import.meta.url)
const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' })
try {
  for (const [width, height] of [[1160, 846], [820, 1024], [390, 844], [320, 640]]) {
    const touch = width <= 820
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch })
    const p = await ctx.newPage()
    p.setDefaultTimeout(8000)
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    p.on('response', r => { if (!r.ok() && r.status() >= 400) errors.push(r.url()) })
    const tap = target => touch ? p.tap(target) : p.click(target)
    const rail = p.locator('#rail')
    const title = p.locator('#title')
    const check = async () => {
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0)
      assert.equal(await rail.locator('[aria-pressed=true]').count(), 1)
      await p.waitForFunction(() => {
        const rail = document.getElementById('rail')
        const b = rail.querySelector('[aria-pressed=true]')
        return rail.style.getPropertyValue('--indicator-x') === b.offsetLeft + 'px'
          && rail.style.getPropertyValue('--indicator-width') === b.offsetWidth + 'px'
      })
    }

    await p.goto(new URL('controls.html', root).href)
    await tap('button[data-scene=dusk]')
    assert.equal(await title.innerText(), '暮色')
    await p.locator('button[data-scene=dusk]').press('ArrowRight')
    assert.equal(await title.innerText(), '海洋')
    await tap('#theme')
    assert.equal(await p.locator('html').getAttribute('data-glass-theme'), 'dark')
    await check()
    await p.evaluate(() => scrollTo(0, document.body.scrollHeight))
    await p.waitForFunction(() => {
      const toolbar = document.getElementById('rail').getBoundingClientRect()
      const card = document.querySelector('.card').getBoundingClientRect()
      return toolbar.top > 0 && toolbar.top < card.bottom && toolbar.bottom > card.top
    })
    await p.reload()
    await tap('a[href="iphone-study.html"]')
    await tap('button[data-title="探索"]')
    assert.equal(await title.innerText(), '探索')
    await p.locator('button[data-title="探索"]').press('ArrowRight')
    assert.equal(await title.innerText(), '收藏')
    await tap('#theme')
    await check()
    await p.locator('#feed').evaluate(el => { el.scrollTop = el.scrollHeight })
    await p.waitForSelector('.sample.scrolled')
    await p.emulateMedia({ reducedMotion: 'reduce', forcedColors: 'active' })
    assert.equal(await p.locator('.bar').evaluate(el => getComputedStyle(el).transform), 'none')
    assert.equal(await rail.evaluate(el => getComputedStyle(el, '::before').display), 'none')
    await p.reload()
    await p.locator('.feed a').click()
    await check()
    assert.deepEqual(errors, [])
    console.log(width + 'px controls, keyboard, sticky toolbar and reduced motion OK')
    await ctx.close()
  }
} finally {
  await browser.close()
}
