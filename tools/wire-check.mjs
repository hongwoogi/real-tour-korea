// Check the actual conductor meshes including transitions between detail levels.
// Distances are in scene metres and do not certify real-world line clearance.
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

    const { PowerLines } = await import('/src/power.ts')
    const stats = {
      views: 0,
      bars: 0,
      points: 0,
      trail: 0,
      lowTrail: 0,
      lowGround: 0,
      minTrail: 999,
      minGround: 999,
    }
    const worst = [],
      sections = new Set()
    for (let m = 0; m <= route.total + 104; m += 142) {
      const c = route.pos(Math.min(route.total, m))
      await route.atlas.prepare(c.x, c.z)
      const grid = new PowerLines(Array.from(route.atlas.local))
      if (!grid.size) continue
      const near = grid.edges.filter(([a, b]) => {
        const x = b.x - a.x,
          z = b.z - a.z
        const u = Math.min(1, Math.max(0, ((c.x - a.x) * x + (c.z - a.z) * z) / (x * x + z * z)))
        return Math.hypot(c.x - a.x - u * x, c.z - a.z - u * z) < 652
      })
      if (!near.length) continue
      for (const [a, b] of near) sections.add([a.x, a.z, b.x, b.z].join(','))
      const g = new Ground(route, Math.min(m, route.total))
      for (const _ of g.mesh({ position: c, add: (o) => o.geometry.dispose() }, world.water)) {
      }
      stats.views++
      const batch = {
        root: { position: c },
        bar(_mat, a, b) {
          stats.bars++
          const n = Math.ceil(a.distanceTo(b) / 5)
          for (let i = 0; i <= n; i++) {
            const pt = a.clone().lerp(b, i / n)
            if (Math.hypot(pt.x, pt.z) > 648) continue
            const { x, y, z } = pt.add(c)
            if (!Number.isFinite(y)) throw Error('Missing elevation at ' + m)
            const bed = g.onMesh(x, z)
            const { closest, distance } = g.near(x, z)
            const terrain = y - bed
            stats.points++
            stats.minGround = Math.min(stats.minGround, terrain)
            if (terrain < 0.05) stats.lowGround++
            if (closest && distance < route.half(closest.station) + 3) {
              stats.trail++
              const height = y - closest.y
              if (height < 5) stats.lowTrail++
              stats.minTrail = Math.min(stats.minTrail, height)
            }
            if (terrain < 5 && (!worst.length || worst.at(-1).terrain > terrain))
              worst.push({ m, x, y, z, terrain })
          }
        },
      }
      for (const _ of grid.draw(batch, g, true)) {
      }
    }
    return { stats: { ...stats, sections: sections.size }, worst: worst.slice(-3) }
  })
  console.log(JSON.stringify(results.stats))
  const { trail, lowTrail, lowGround, sections } = results.stats
  if (!trail || lowTrail || lowGround || sections !== 188)
    throw Error('Unexpected line geometry ' + JSON.stringify(results.worst))
} finally {
  await browser.close()
}
