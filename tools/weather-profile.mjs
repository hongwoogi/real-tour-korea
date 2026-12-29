// Exercise the real moving droplets and both resolve paths. Warm the same
// location first so map streaming isn't counted as weather resource growth.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
import assert from 'node:assert/strict'

const channel = process.env.PW_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
const browser = await chromium.launch({
  channel,
  args: ['--enable-webgl', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'],
})
const data = []
const errors = []
const steps = ['fair', 'cloudy', 'rain', 'mist', 'snow', 'fair']
try {
  for (const touch of [false, true]) {
    const page = await browser.newPage(
      touch
        ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }
        : { viewport: { width: 1296, height: 782 } },
    )
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error' || /GL_INVALID|shader error/i.test(m.text()))
        errors.push(m.text().slice(0, 250))
    })
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline&tour=4484')
    await page.waitForFunction(
      () => window.world?.lights && document.querySelector('#loading').hidden,
      null,
      { timeout: 60000 },
    )
    await page.evaluate(() => {
      const { world: w, trip: t } = window
      t.options.reduced = false
      t.options.adaptive = false
      w.setView(1)
      w.zoom = 0.8
      w.look(0.32, -0.057)
      w.lights.intensity(0.85)
    })
    await page.waitForTimeout(1600)
    const rows = []
    for (let cycle = 0; cycle < 3; cycle++) {
      for (const condition of steps) {
        await page.evaluate(async (condition) => {
          const w = window.world
          await w.lights.time('afternoon', condition)
          w.pavement.enabled = condition === 'rain'
        }, condition)
        await page.waitForTimeout(cycle ? 260 : 550)
        const sample = await page.evaluate(async () => {
          const { world: w } = window
          window.gc?.()
          let previous = 0
          const times = []
          for (let i = 0; i < 24; i++) {
            const t = await new Promise((resolve) => requestAnimationFrame(resolve))
            if (previous) times.push(t - previous)
            previous = t
          }
          times.sort((a, b) => a - b)
          const r = w.renderer
          return {
            ...r.info.memory,
            programs: r.info.programs.length,
            particleCount: w.precipitation.visible ? w.precipitation.geometry.instanceCount : 0,
            active: w.visibility.active,
            jsHeapMiB: Math.round((performance.memory?.usedJSHeapSize || 0) / 104857.6) / 10,
            p95ms: Math.round(times[Math.floor(times.length * 0.95)] * 10) / 10,
          }
        })
        assert.equal(sample.particleCount > 0, ['rain', 'snow'].includes(condition))
        rows.push({ cycle, condition, ...sample })
      }
    }
    const held = rows.filter((x) => x.condition === 'fair' && x.cycle > 0)
    const growth = Object.fromEntries(
      ['textures', 'geometries', 'programs'].map((k) => [k, held.at(-1)[k] - held[0][k]]),
    )
    const device = touch ? 'touch' : 'desktop'
    console.log(device, growth)
    data.push({ device, growth, rows })
    await page.close()
  }
  await fs.writeFile(process.argv[2] || '.cache/weather.json', JSON.stringify(data, null, 2) + '\n')
  assert.deepEqual(errors, [])
  for (const row of data) {
    assert.ok(row.growth.textures <= 2, 'Weather sky remained resident')
    assert.ok(row.growth.geometries <= 4, 'Weather geometry growth')
    assert.ok(row.growth.programs <= 2, 'Weather program growth')
  }
} finally {
  await browser.close()
}
