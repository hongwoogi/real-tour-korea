// Audit the post-grading terrain. The fast clearance check uses uncapped
// height fields. This one constructs the same near/far triangles as a ride.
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
  page.on('console', (msg) => {
    if (msg.text().startsWith('grade ')) console.log(msg.text())
  })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await page.click('#book')
  const report = await page.evaluate(
    async ([start, stop]) => {
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const end = Math.min(route.total, stop || route.total)
      const result = {
        samples: 0,
        blocked: 0,
        delta: -Infinity,
        at: -1,
        beds: 0,
        carLanes: 0,
        covered: 0,
        maxCover: -Infinity,
        grids: 0,
      }
      const failures = new Map()
      for (let s = start; s < end; s += 252) {
        const m = Math.min(s + 126, end),
          c = route.pos(m)
        await route.atlas.prepare(c.x, c.z)
        const g = new Ground(route, m)
        const target = {
          position: c,
          add(mesh) {
            mesh.geometry.dispose()
          },
        }
        for (const _ of g.mesh(target, world.water)) {
        }
        result.grids++
        for (let k = s; k < Math.min(s + 252, end); k += 2) {
          const f = route.frame(k),
            half = route.half(k)
          for (const lateral of [-0.88 * half, 0, 0.88 * half, route.rideOffset(k)]) {
            const p = f.offset(lateral)
            const dy = g.onMesh(p.x, p.z) - p.y
            if (!Number.isFinite(dy)) throw Error('invalid terrain at ' + k)
            if (dy > result.delta) {
              result.delta = dy
              result.at = k
            }
            if (dy >= -0.015) result.blocked++
            result.samples++
          }
        }
        for (const { start: a, end: b, half, road: r } of g.beds) {
          result.beds++
          if (!r[6]?.[6] || a.centre.lengthSq() > 195 * 195) continue
          // Inspect the centre and each traffic lane at the centre of the
          // slab, comparing the pavement with the underlying mesh.
          for (const fraction of [-0.74, 0, 0.74]) {
            const pt = (row) => row.centre.clone().addScaledVector(row.side, half * fraction)
            const p = pt(a).lerp(pt(b), 0.5).add(c)
            const h = (row) =>
              row.elevation[2] * (1 - Math.abs(fraction)) +
              row.elevation[fraction < 0 ? 1 : 3] * Math.abs(fraction)
            const dy = g.onMesh(p.x, p.z) - c.y - (h(a) + h(b)) * 0.5
            result.carLanes++
            if (dy > result.maxCover) result.maxCover = dy
            if (dy > 0.026) {
              result.covered++
              const [id, name] = r[6]
              if (!failures.has(id) || failures.get(id).dy < dy)
                failures.set(id, { id, name, dy, m, lateral: fraction })
            }
          }
        }
        if (result.grids % 300 === 0)
          console.log(
            'grade ' + Math.round(m / 1000) + ' km, blocked ' + result.blocked + ' / ' + result.samples,
          )
      }
      return { ...result, unresolved: [...failures.values()].sort((a, b) => b.dy - a.dy) }
    },
    [Number(process.argv[2]) || 0, Number(process.argv[3]) || 0],
  )
  console.log(JSON.stringify({ ...report, unresolved: report.unresolved.slice(0, 6) }))
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile('.cache/grade.json', JSON.stringify(report, null, 2))
  if (!report.samples || report.blocked || report.covered) process.exitCode = 1
} finally {
  await browser.close()
}
