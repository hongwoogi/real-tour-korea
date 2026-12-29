// Inspect the same triangular ground mesh and water heights the renderer uses.
// This full route audit runs on a local dev server, separate from the quick tests.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
const browser = await chromium.launch({
  channel:
    process.env.PW_CHANNEL ||
    (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined),
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 640 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await page.click('#book')
  const result = await page.evaluate(
    async ([start, stop]) => {
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const end = Math.min(route.total, stop || route.total)
      const stats = [4, 8].map((step) => ({
        step,
        tests: 0,
        blocked: 0,
        high: -Infinity,
        worst: 0,
        sections: [],
      }))
      const worstTurns = []
      for (let s = start; s < end; s += 600) {
        const m = Math.min(s + 300, end)
        const c = route.pos(m)
        await route.atlas.prepare(c.x, c.z)
        const g = new Ground(route, m),
          cache = new Map()
        const ground = (x, z) => {
          const key = x * 1e6 + z
          if (!cache.has(key)) {
            const q = g.point(x, z)
            cache.set(key, Math.max(q.y, q.bank < 1 ? q.level : -1e4))
          }
          return cache.get(key)
        }
        const sample = (x, z, size) => {
          const a = Math.floor(x / size) * size,
            b = Math.floor(z / size) * size
          let u = (x - a) / size,
            v = (z - b) / size
          const d = ground(a + size, b),
            e = ground(a, b + size)
          return u + v < 1
            ? ground(a, b) * (1 - u - v) + u * d + v * e
            : ground(a + size, b + size) * (u + v - 1) + (1 - v) * d + (1 - u) * e
        }
        for (let k = s; k < Math.min(s + 600, end); k += 2) {
          const f = route.frame(k),
            half = route.half(k)
          const bend = route.frame(k + 2).f.dot(f.f)
          if (bend < 0.75) worstTurns.push([k, +bend.toFixed(2)])
          for (const side of [-0.88, 0, 0.88, route.rideOffset(k) / half]) {
            const v = f.offset(side * half)
            for (const stat of stats) {
              const delta = sample(v.x, v.z, stat.step) - v.y
              stat.tests++
              if (delta > stat.high) {
                stat.high = delta
                stat.worst = k
              }
              if (delta >= -0.015) {
                stat.blocked++
                const last = stat.sections.at(-1)
                if (last && k - last[1] <= 8) last[1] = k
                else stat.sections.push([k, k])
              }
            }
          }
        }
      }
      return {
        stats: stats.map((q) => ({ ...q, count: q.sections.length, sections: q.sections.slice(0, 14) })),
        turns: worstTurns.length,
        examples: worstTurns.sort((a, b) => a[1] - b[1]).slice(0, 8),
      }
    },
    process.argv.slice(2).map(Number).length ? process.argv.slice(2).map(Number) : [0, 0],
  )
  console.log(JSON.stringify(result))
  if (result.stats.some((s) => s.blocked)) process.exitCode = 1
} finally {
  await browser.close()
}
