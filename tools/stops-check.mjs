// Build each local road bed and check signs against the actual road geometry.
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
    async ([start, stop]) => {
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const end = Math.min(route.total, stop || route.total)

      const { busStops } = await import('/src/bus-stops.ts')
      const { Batch } = await import('/src/geometry.ts')
      const { Streets } = await import('/src/streets.ts')
      const { junction } = await import('/src/wontong.ts')
      const candidates = new Set(),
        drawn = new Set(),
        errors = new Set(),
        bins = new Set()
      let maxShift = 0,
        minBike = Infinity,
        minRoad = Infinity,
        lip = 0,
        sections = 0
      for (const [i, j] of route.context.tiles) {
        await route.atlas.prepare(i * 4096 + 2048, j * 4096 + 2048)
        const tile = route.atlas.local.find((t) => t.x === i * 4096 && t.z === j * 4096)
        if (!tile) throw Error('missing square ' + i + '_' + j)
        for (const feature of tile.features) {
          const tag = feature[9]
          if (!tag || tag[2] < start || tag[2] > end) continue
          candidates.add(tag[5])
          bins.add(Math.floor(tag[2] / 220) * 220 + 110)
        }
      }
      for (const m of [...bins].sort((a, b) => a - b)) {
        const c = route.pos(m)
        await route.atlas.prepare(c.x, c.z)
        const g = new Ground(route, m)
        for (const _ of g.mesh(
          {
            position: c,
            add(mesh) {
              mesh.geometry.dispose()
            },
          },
          world.water,
        )) {
        }
        const batch = new Batch({
          position: c,
          add(mesh) {
            mesh.geometry.dispose()
            mesh.material?.map?.dispose()
            mesh.material?.dispose()
          },
        })
        const streets = new Streets(batch, g)
        for (const bed of g.beds) streets.draw(bed)
        busStops(batch, g)
        for (const { id, x, z, shift, shelter } of g.stops) {
          if (!candidates.has(id)) continue
          drawn.add(id)
          maxShift = Math.max(maxShift, shift)
          if (shift > 5.001 || !Number.isFinite(shift)) errors.add(id + ' shift')
          const cp = g.near(x, z).closest
          if (cp)
            for (let d = -6; d <= 6; d += 0.25) {
              const at = cp.station + d,
                p = route.pos(at)
              const gap = Math.hypot(p.x - x, p.z - z) - route.half(at) - (shelter ? 1 : 0.415)
              minBike = Math.min(minBike, gap)
              if (gap < 0) errors.add(id + ' path')
            }
          for (const { start: a, end: b, half, over } of g.beds) {
            if (over) continue
            const ax = a.centre.x + c.x,
              az = a.centre.z + c.z
            if (Math.abs(x - ax) > 25 || Math.abs(z - az) > 25) continue
            const dx = b.centre.x - a.centre.x,
              dz = b.centre.z - a.centre.z
            const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
            const gap = Math.hypot(x - ax - t * dx, z - az - t * dz) - half - (shelter ? 1.05 : 0.414)
            minRoad = Math.min(minRoad, gap)
            if (gap < 0) errors.add(id + ' street')
          }
        }
        if (Math.abs(m - junction.stop) < 110) {
          const lanes = g.beds.filter((s) => s.road[6]?.[0] === junction.road)
          for (let s = junction.start; s < junction.end; s += 0.25) {
            const f = route.frame(s),
              p = f.offset(-route.half(s)).sub(c)
            let best = Infinity,
              height = 0
            for (const { start: a, end: b, half } of lanes) {
              const u = a.centre.clone().addScaledVector(a.side, half),
                v = b.centre.clone().addScaledVector(b.side, half)
              const dx = v.x - u.x,
                dz = v.z - u.z
              const t = Math.max(0, Math.min(1, ((p.x - u.x) * dx + (p.z - u.z) * dz) / (dx * dx + dz * dz)))
              const gap = Math.hypot(p.x - u.x - dx * t, p.z - u.z - dz * t)
              if (gap < best) {
                best = gap
                height = a.elevation[3] + t * (b.elevation[3] - a.elevation[3])
              }
            }
            if (best < 1.5) {
              lip = Math.max(lip, Math.abs(height - p.y))
              sections++
            }
          }
        }
      }
      return {
        windows: bins.size,
        records: candidates.size,
        drawn: drawn.size,
        maxShift,
        minBike,
        minRoad,
        lip,
        sections,
        errors: [...errors],
      }
    },
    [Number(process.argv[2] || 0), Number(process.argv[3] || 0)],
  )
  console.log(JSON.stringify(report))
  if (
    report.errors.length ||
    !report.drawn ||
    report.lip > 0.1 ||
    (!Number(process.argv[3]) && (report.sections < 100 || report.records < 960 || report.drawn < 785))
  )
    process.exitCode = 1
} finally {
  await browser.close()
}
