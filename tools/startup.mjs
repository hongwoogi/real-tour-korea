// Fresh browser and GPU process for each entry point. Measure through the
// first two animation callbacks after the loading screen actually disappears.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'

const out = process.argv[2]
const channel = process.env.PW_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
const results = []
const base = 'http://127.0.0.1:' + (process.env.PORT ?? 5173)
const locations = ['jeongseojin', 'yeouido', 'dodong']
for (const compact of [false, true]) {
  for (const spot of locations) {
    const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
    try {
      const errors = []
      const page = await browser.newPage(
        compact
          ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
          : { viewport: { width: 1296, height: 782 } },
      )
      page.on('pageerror', (e) => errors.push(String(e)))
      page.on('console', (msg) => {
        if (msg.type() === 'error') errors.push(msg.text())
      })
      await page.addInitScript(() => {
        performance.setResourceTimingBufferSize(500)
        const timing = { long: [], assets: 0, draw: 0 }
        window.timing = timing
        if (PerformanceObserver.supportedEntryTypes.includes('longtask')) {
          new PerformanceObserver((batch) => {
            for (const task of batch.getEntries()) timing.long.push(Math.round(task.duration))
          }).observe({ type: 'longtask', buffered: true })
        }
        document.addEventListener('DOMContentLoaded', () => {
          const loading = document.querySelector('#loading')
          const observer = new MutationObserver(() => {
            if (!timing.assets && loading.querySelector('progress').value >= 90)
              timing.assets = Math.round(performance.now())
            if (loading.hidden) {
              timing.draw = Math.round(performance.now())
              observer.disconnect()
              requestAnimationFrame(() =>
                requestAnimationFrame(() => (timing.ready = Math.round(performance.now()))),
              )
            }
          })
          observer.observe(loading, { childList: true, attributes: true, subtree: true })
        })
      })
      await page.goto(base + '/?offline&spot=' + spot, { waitUntil: 'domcontentloaded' })
      await page.waitForFunction(() => window.timing.ready, null, { timeout: 60000 })
      const sample = await page.evaluate(() => {
        const assets = performance.getEntriesByType('resource')
        const { long, assets: loaded, draw, ready } = window.timing
        const MiB = assets.reduce((s, e) => s + e.encodedBodySize, 0) / 1048576
        return {
          loaded,
          draw,
          ready,
          longest: long.length ? Math.max(...long) : null,
          requests: assets.length,
          bodyMiB: +MiB.toFixed(1),
        }
      })
      if (errors.length) throw Error(errors.join('\n'))
      const record = { spot, compact, ...sample }
      results.push(record)
      console.log(JSON.stringify(record))
    } finally {
      await browser.close()
    }
  }
}
if (out) await fs.writeFile(out, JSON.stringify(results, null, 2))
