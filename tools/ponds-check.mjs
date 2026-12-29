// Check the same triangular bed the player sees under every detached pool.
import { gunzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
const meta = JSON.parse(await readFile('public/context.json', 'utf8'))
const ids = new Map()
for (const [x, z] of meta.tiles) {
  const bin = gunzipSync(await readFile('public/land/' + x + '_' + z + '.bin'))
  const areas = JSON.parse(bin.subarray(129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2).toString('utf8'))[7]
  for (const p of areas || []) if (p[1] === 'pond') ids.set(p[0], [p[0], p[6][4], p[6][5]])
}
// Include adjacent road beds and the transitions between terrain resolutions.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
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
    async (rows) => {
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const { hasPoint } = await import('/src/plots.ts')
      const counts = []
      for (const [id, x, z] of rows) {
        let m = 0,
          d = Infinity
        for (let i = 1; i < route.points.length; i++) {
          const [u, w] = route.points[i - 1]
          const dx = route.points[i][0] - u,
            dz = route.points[i][1] - w
          const t = Math.max(0, Math.min(1, ((x - u) * dx + (z - w) * dz) / (dx * dx + dz * dz)))
          const r = Math.hypot(x - u - dx * t, z - w - dz * t)
          if (r < d) {
            m = route.at[i - 1] + Math.hypot(dx, dz) * t
            d = r
          }
        }
        for (const offset of [-173, 0, 173]) {
          const station = Math.min(route.total, Math.max(0, m + offset))
          const c = route.pos(station)
          if (Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) > 454) continue
          await route.atlas.prepare(c.x, c.z)
          const g = new Ground(route, station)
          const target = {
            position: c,
            add(mesh) {
              mesh.geometry.dispose()
            },
          }
          for (const _ of g.mesh(target, world.water)) {
          }
          const pool = g.basins.pools.find((w) => w.area[0] === id)
          if (!pool) throw Error('Missing polygon ' + id)
          const { area, level } = pool
          let n = 0,
            masked = 0,
            top = -Infinity,
            bottom = Infinity
          const [x0, z0, x1, z1] = area[6]
          for (let u = x0 + 0.25; u < x1; u += 0.5)
            for (let w = z0 + 0.25; w < z1; w += 0.5) {
              if (!hasPoint(area, u, w)) continue
              const dy = g.onMesh(u, w) - level
              if (!Number.isFinite(dy)) throw Error('Bad grade ' + id)
              n++
              if (dy >= 0) masked++
              bottom = Math.min(bottom, dy)
              top = Math.max(top, dy)
            }
          counts.push({ id, m: Math.round(station), offset, level, n, masked, top, bottom })
        }
      }
      return counts
    },
    [...ids.values()],
  )
  const bad = report.filter((v) => !v.n || v.masked > 0 || v.bottom < -2)
  const ponds = new Set(report.map((v) => v.id)).size
  console.log(
    JSON.stringify({
      ponds,
      views: report.length,
      samples: report.reduce((a, v) => a + v.n, 0),
      covered: report.reduce((a, v) => a + v.masked, 0),
      worst: Math.max(...report.map((p) => p.masked / p.n)),
      top: Math.max(...report.map((p) => p.top)),
      bottom: Math.min(...report.map((p) => p.bottom)),
      bad,
    }),
  )
  if (bad.length || ponds !== meta.counts.ponds) process.exitCode = 1
} finally {
  await browser.close()
}
