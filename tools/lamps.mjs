// Check simulated poles against the exact road triangles from the offline map.
// These are overlapping views. Report unique municipal IDs separately.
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
  const report = await page.evaluate(async () => {
    const { route, world } = window
    const { Batch } = await import('/src/geometry.ts')
    const { viaduct } = await import('/src/viaduct.ts')
    const { Streets } = await import('/src/streets.ts')
    const Ground = world.scenery.ground.constructor
    const shifts = [],
      placed = new Set(),
      seen = new Set(),
      high = new Set(),
      risks = new Map(),
      duplicates = new Set()
    let scenes = 0,
      tests = 0,
      overhead = 0,
      peak = 0,
      covered = 0
    const check = (id, type, s) => risks.set(id + ' ' + type, Math.round(s))
    for (let m = 20200; m <= 66000; m += 200) {
      const c = route.pos(m)
      await route.atlas.prepare(c.x, c.z)
      const inventory = new Map()
      for (const t of route.atlas.local)
        if (t.lampSurvey)
          for (const lamp of t.lampSurvey.near(c.x, c.z, 315)) {
            seen.add(lamp.id)
            inventory.set(lamp.id, lamp)
          }
      if (!inventory.size) continue
      scenes++
      const g = new Ground(route, m),
        root = { position: c, add: (o) => o.geometry.dispose() }
      for (const _ of g.mesh(root, world.water)) {
      }
      const batch = new Batch(root),
        streets = new Streets(batch, g),
        ways = new Set()
      for (const tile of route.atlas.local)
        for (const b of tile.crossings) {
          if (ways.has(b[5])) continue
          ways.add(b[5])
          for (const _ of viaduct(b, batch, g, streets)) {
          }
        }
      for (const row of g.beds) streets.draw(row)
      streets.finish()
      const found = new Set()
      peak = Math.max(peak, g.lights.length)
      for (const p of g.lights) {
        if (found.has(p.id)) duplicates.add(p.id)
        placed.add(p.id)
        found.add(p.id)
        if (p.deck) high.add(p.id)
        const src = inventory.get(p.id)
        const shift = Math.hypot(p.x - src.x, p.z - src.z)
        shifts.push(shift)
        if (!Number.isFinite(shift) || shift > 4.251 || Math.abs(shift - p.shift) > 0.001)
          check(p.id, 'shift', m)
        const near = g.near(p.x, p.z)
        if (near.closest && near.distance < route.half(near.closest.station) + 4) {
          for (let s = near.closest.station - 7; s <= near.closest.station + 7; s += 0.5) {
            const pos = route.pos(s)
            if (Math.hypot(p.x - pos.x, p.z - pos.z) > route.half(s) + 0.38) continue
            if (p.y >= pos.y + 4.57) {
              overhead++
              break
            }
            if (p.y + p.height > pos.y - 1.3) check(p.id, 'cycle', m)
          }
        }
        const x = p.x - c.x,
          y = p.y - c.y,
          z = p.z - c.z
        for (const mesh of [streets.road, streets.elevated, streets.rail]) {
          // Each ribbon segment has five cross-section vertices at each end.
          // Test interior strips 1..3 only, excluding the kerb and shoulder.
          const t = mesh.xyz
          for (let a = 0; a < t.length; a += 30) {
            if (Math.abs(x - t[a + 6]) > 49 || Math.abs(z - t[a + 8]) > 49) continue
            for (const i of [a + 3, a + 6]) {
              for (const tri of [
                [i, i + 3, i + 15],
                [i + 15, i + 3, i + 18],
              ]) {
                const [a, b, c] = tri,
                  dx = t[b] - t[a],
                  dz = t[b + 2] - t[a + 2],
                  ex = t[c] - t[a],
                  ez = t[c + 2] - t[a + 2]
                const det = dx * ez - dz * ex
                if (Math.abs(det) < 1e-6) continue
                const u = ((x - t[a]) * ez - (z - t[a + 2]) * ex) / det,
                  v = ((z - t[a + 2]) * dx - (x - t[a]) * dz) / det
                tests++
                if (u < 0 || v < 0 || u + v > 1) continue
                const h = t[a + 1] + u * (t[b + 1] - t[a + 1]) + v * (t[c + 1] - t[a + 1])
                if (h > y - 0.6 && h < y + p.height + 0.38)
                  check(p.id, mesh === streets.rail ? 'train' : 'road', m)
              }
            }
          }
        }
        covered++
      }
    }
    shifts.sort((a, b) => a - b)
    return {
      scenes,
      observed: seen.size,
      placed: placed.size,
      decks: high.size,
      peak,
      covered,
      tests,
      overhead,
      median: shifts[shifts.length >> 1],
      max: shifts.at(-1),
      duplicates: [...duplicates],
      risks: [...risks],
    }
  })
  await fs.writeFile('.cache/lamps.json', JSON.stringify(report, null, 2))
  console.log({ ...report, risks: report.risks.length, duplicates: report.duplicates.length })
  if (report.risks.length || report.duplicates.length || report.placed < 2200 || report.observed !== 5335)
    process.exitCode = 1
} finally {
  await browser.close()
}
