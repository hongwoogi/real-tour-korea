// Independently measure the horizontal clearance of the mapped footprints
// retained by the renderer. Run against the fixed, locally shipped dataset.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 920, height: 640 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await page.click('#book')
  const report = await page.evaluate(
    async ([start, stop]) => {
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const end = Math.min(route.total, stop || route.total)
      const hits = [],
        skipped = new Map(),
        nearby = new Set(),
        accepted = new Set()
      let checked = 0,
        closest = Infinity,
        where = 0
      for (let s = start; s < end; s += 600) {
        const mid = Math.min(s + 300, end),
          c = route.pos(mid)
        await route.atlas.prepare(c.x, c.z)
        const land = new Ground(route, mid),
          boxes = []
        for (const tile of route.atlas.local)
          for (const b of tile.buildings) {
            const p = b[0],
              sx = p[0] * 0.5,
              sz = p[1] * 0.5
            if (Math.abs(sx - c.x) > 900 || Math.abs(sz - c.z) > 900) continue
            let x0 = Infinity,
              z0 = Infinity,
              x1 = -Infinity,
              z1 = -Infinity
            for (let i = 0; i < p.length; i += 2) {
              x0 = Math.min(x0, p[i] * 0.5)
              z0 = Math.min(z0, p[i + 1] * 0.5)
              x1 = Math.max(x1, p[i] * 0.5)
              z1 = Math.max(z1, p[i + 1] * 0.5)
            }
            if (x0 > c.x + 350 || z0 > c.z + 350 || x1 < c.x - 350 || z1 < c.z - 350) continue
            const id = [sx, sz, x0, z0, x1, z1].join(',')
            boxes.push({ p, x0, x1, z0, z1, id, title: !!b[9], hidden: land.intersectsBuilding(p) })
          }
        if (!boxes.length) continue
        for (let k = s; k < Math.min(s + 600, end); k += 0.5) {
          const q = route.pos(k),
            r = route.half(k)
          const { x, z } = q
          for (const box of boxes) {
            const { p, x0, x1, z0, z1, id, title, hidden } = box
            if (x < x0 - r - 30 || x > x1 + r + 30 || z < z0 - r - 30 || z > z1 + r + 30) continue
            let d = Infinity,
              inside = false
            for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
              const ax = p[i] * 0.5,
                az = p[i + 1] * 0.5,
                bx = p[j] * 0.5,
                bz = p[j + 1] * 0.5
              const dx = bx - ax,
                dz = bz - az
              if (az > z !== bz > z && x < ax + (dx * (z - az)) / dz) inside = !inside
              const t = Math.max(
                0,
                Math.min(1, ((x - ax) * dx + (z - az) * dz) / Math.max(0.01, dx * dx + dz * dz)),
              )
              d = Math.min(d, (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2)
            }
            const free = (inside ? -1 : 1) * Math.sqrt(d) - r
            checked++
            if (free > 30) continue
            nearby.add(id)
            if (hidden) {
              if ((skipped.get(id)?.free ?? Infinity) > free) skipped.set(id, { id, free, k, title })
              continue
            }
            accepted.add(id)
            if (free < closest) {
              closest = free
              where = k
            }
            if (free < 0) hits.push({ k, id, free })
          }
        }
      }
      return {
        nearby: nearby.size,
        accepted: accepted.size,
        checked,
        closest,
        where,
        hidden: [...skipped.values()],
        hits,
      }
    },
    [Number(process.argv[2]) || 0, Number(process.argv[3]) || 0],
  )
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile('.cache/frontage.json', JSON.stringify(report, null, 2))
  console.log(
    JSON.stringify({
      ...report,
      hidden: report.hidden.length,
      hits: report.hits.length,
      examples: report.hits.slice(0, 3),
    }),
  )
  if (report.hits.length) process.exitCode = 1
} finally {
  await browser.close()
}
