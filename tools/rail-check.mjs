// Follow the terrain meshes through the full loaded route. Check surface
// railways near the trail away from intentional water and path exclusions.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
try {
  const p = await browser.newPage({ viewport: { width: 920, height: 640 } })
  p.on('pageerror', (e) => console.error(e.message))
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await p.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await p.click('#book')
  const results = await p.evaluate(async () => {
    const { route, world } = window
    const Ground = world.scenery.ground.constructor
    const seen = new Map(),
      stats = { visits: 0, sections: 0, missing: 0, missingM: 0, steep: 0, peak: 0, through: 0 }
    for (let m = 0; m <= route.total + 104; m += 184) {
      const c = route.pos(Math.min(route.total, m))
      await route.atlas.prepare(c.x, c.z)
      const near = new Map()
      for (const t of route.atlas.local)
        for (const r of t.streets) {
          if (r[1] >= 0) continue
          const id = r[0].slice(0, 4).join(',') + ',' + r[0].length
          if (near.has(id)) continue
          const spans = new Map(),
            line = r[0]
          let len = 0
          for (let i = 2; i < line.length; i += 2) {
            const x = line[i - 2],
              z = line[i - 1],
              dx = line[i] - x,
              dz = line[i + 1] - z,
              d = Math.hypot(dx, dz),
              n = Math.ceil(d / 4.8)
            if (d < 0.2) continue
            if (
              Math.min(x, x + dx) < c.x + 170 &&
              Math.max(x, x + dx) > c.x - 170 &&
              Math.min(z, z + dz) < c.z + 170 &&
              Math.max(z, z + dz) > c.z - 170
            ) {
              for (let j = 1; j <= n; j++) {
                const px = x + (dx * (j - 0.5)) / n,
                  pz = z + (dz * (j - 0.5)) / n
                const distance = Math.hypot(px - c.x, pz - c.z)
                if (distance > 154) continue
                spans.set(Math.round(100 * (len + (d * j) / n)), { id, i, j, m, px, pz, distance, w: d / n })
              }
            }
            len += d
          }
          if (spans.size) near.set(id, spans)
        }
      if (!near.size) continue
      const g = new Ground(route, Math.min(m, route.total))
      for (const _ of g.mesh({ position: c, add: (o) => o.geometry.dispose() }, world.water)) {
      }
      stats.visits++
      for (const b of g.beds) {
        const [line, width] = b.road
        if (width >= 0) continue
        const k = line.slice(0, 4).join(',') + ',' + line.length
        const seg = near.get(k)?.get(Math.round(100 * b.end.along))
        if (!seg) continue
        seg.dy = (b.end.centre.y - b.start.centre.y) / seg.w
        seg.y = (b.end.centre.y + b.start.centre.y) * 0.5 + c.y
        seg.floor = g.onMesh(seg.px, seg.pz)
      }
      for (const [id, spans] of near)
        for (const [s, seg] of spans) {
          const k = id + ':' + s
          const last = seen.get(k)
          if (last && last.distance < seg.distance) continue
          const q = g.point(seg.px, seg.pz)
          const ok = q.distance >= 8.5 && q.bank >= 2.4
          seen.set(k, { ...seg, ok })
        }
    }
    const missing = []
    for (const item of seen.values()) {
      if (!item.ok) continue
      stats.sections++
      if (item.dy == null) {
        stats.missing++
        stats.missingM += item.w
        missing.push(item)
        continue
      }
      stats.peak = Math.max(stats.peak, Math.abs(item.dy))
      if (Math.abs(item.dy) > 0.035) stats.steep++
      if (item.floor > item.y + 0.06) stats.through++
    }
    return { stats, missing: missing.slice(0, 4) }
  })
  console.log(JSON.stringify(results.stats))

  const { through, missing, peak, sections } = results.stats
  if (through || missing || peak > 0.06 || sections < 18000)
    throw Error('Unexpected rail alignment ' + JSON.stringify(results))
} finally {
  await browser.close()
}
