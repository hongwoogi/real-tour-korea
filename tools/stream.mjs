// Exercise chunk handoffs with deterministic high-speed travel. We drive
// World.render directly with the trip paused so the simulated input never
// changes local progress. Accelerated frames are a stress test, not user FPS.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'

const channel = process.env.PW_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
const result = []
const starts = process.argv.slice(3).map(Number)
const routes = starts.length ? starts : [9914, 36278, 248092, 484536, 582986]
const step = Number(process.env.PROFILE_METRES || 0.62)
if (!Number.isFinite(step) || step < 0.02 || step > 2)
  throw Error('Use a step of 0.02 to 2 metres per frame.')
try {
  for (const small of [false, true]) {
    const page = await browser.newPage({
      isMobile: small,
      hasTouch: small,
      deviceScaleFactor: small ? 2 : 1,
      viewport: small ? { width: 390, height: 844 } : { width: 1296, height: 782 },
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (e) => {
      if (e.type() === 'error') errors.push(e.text().slice(0, 240))
    })
    await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
    await page.waitForFunction(
      () => window.world?.scenery && document.querySelector('#loading').hidden,
      null,
      { timeout: 80000 },
    )
    await page.click('#book')
    const cdp = await page.context().newCDPSession(page)
    for (const start of routes) {
      const row = await page.evaluate(
        async ({ start, step }) => {
          const w = window.world,
            route = window.route
          w.setView(start === 9914 ? 0 : 1)
          if (start === 9914) w.look(0.61, 0.106)
          const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
          const p = route.pos(start)
          await route.atlas.neighbourhood(p.x, p.z)
          let tick = 0
          const draw = (m) =>
            w.render(m, true, 7.5, 1 / 60, ++tick / 60, route.stamps.filter((s) => s.at <= m).length, false)
          for (let i = 0; i < 24; i++) {
            await frame()
            draw(start)
          }
          const events = []
          const samples = []
          let last = await frame()
          let previous = start,
            waits = 0
          const length = start === 9914 ? 648 : 428
          for (let i = 0; i < Math.ceil(length / step); i++) {
            const m = start + step * i
            const now = await frame()
            if (i > 0) samples[i - 1].frame = +(now - last).toFixed(2)
            last = now
            const centre = w.center,
              wasReady = !!w.next?.ready
            const t = performance.now()
            draw(m)
            const cpu = performance.now() - t
            const handoff = w.center !== centre
            if (handoff) events.push({ m, ready: wasReady, ms: cpu })
            const chunk =
              Math.floor((m - 24) / 64) !== Math.floor((previous - 24) / 64)
                ? 'near'
                : Math.floor((m - 46) / 64) !== Math.floor((previous - 46) / 64)
                  ? 'far'
                  : Math.floor(m / 64) !== Math.floor(previous / 64)
                    ? 'end'
                    : ''
            samples.push({
              m: +m.toFixed(1),
              kind: handoff ? 'landscape' : chunk || (!w.next || w.next.ready ? 'draw' : 'preparing'),
              cpu: +cpu.toFixed(2),
            })
            if (Math.abs(m - w.prev) > 0.01) waits++
            previous = m
          }
          samples.pop()
          const stats = (field) => {
            const a = samples.map((x) => x[field]).sort((a, b) => a - b)
            const q = (p) => a[Math.floor(p * (a.length - 1))]
            return {
              median: q(0.5),
              p95: q(0.95),
              p99: q(0.99),
              max: a.at(-1),
              over25: a.filter((t) => t > 25).length,
              over50: a.filter((t) => t > 50).length,
            }
          }
          const top = (field) =>
            samples
              .slice()
              .sort((a, b) => b[field] - a[field])
              .slice(0, 8)
          return {
            start,
            length,
            step,
            frames: samples.length,
            events,
            waits,
            cpu: stats('cpu'),
            frame: stats('frame'),
            costliest: top('cpu'),
            slowest: top('frame'),
            chunks: w.chunks.size,
            tiles: Array.from(route.atlas.local).length,
          }
        },
        { start, step },
      )
      await cdp.send('HeapProfiler.collectGarbage')
      const usage = await cdp.send('Runtime.getHeapUsage')
      const device = small ? 'touch' : 'desktop'
      result.push({
        ...row,
        device,
        jsMiB: +(usage.usedSize / 1048576).toFixed(2),
        backingMiB: +(usage.backingStorageSize / 1048576).toFixed(2),
      })
      console.log(device, start, row.frame, row.events.length, 'handoffs,', row.waits, 'unloaded')
    }
    if (errors.length) throw Error(errors.join('\n'))
    await page.close()
  }
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile(process.argv[2] || '.cache/stream.json', JSON.stringify(result, null, 2))
  const stalled = result.filter(
    (row) => !row.events.length || row.waits || row.events.some((event) => !event.ready),
  )
  if (stalled.length)
    throw Error(
      'Landscape unavailable during the test at ' + stalled.map((r) => r.device + ' ' + r.start).join(', '),
    )
} finally {
  await browser.close()
}
