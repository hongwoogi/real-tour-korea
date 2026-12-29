// Trace the walking position against the same pavement triangles used by
// the renderer, including both bicycle and pedestrian approach slabs.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 914, height: 642 } })
  page.on('pageerror', (e) => console.error(e.message))
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await page.click('#book')
  const report = await page.evaluate(async () => {
    const { route, world } = window
    const { walkingPosition, footway } = await import('/src/walkway.ts')
    const { roadChunk } = await import('/src/road.ts')
    const { release } = await import('/src/geometry.ts')
    const { Raycaster, Vector3 } = await import('/node_modules/three/build/three.module.js')
    const Ground = world.scenery.ground.constructor
    const ray = new Raycaster(new Vector3(), new Vector3(0, -1, 0), 0, 2.3)
    const stats = { grids: 0, walks: 0, length: 0, samples: 0, missed: 0, blocked: 0, inside: 0, worst: 0 }
    const cells = new Set(),
      failures = []
    for (const link of route.links)
      if (footway(link)) {
        stats.walks++
        stats.length += link.end - link.start
        for (let k = Math.floor((link.start - 16) / 256); k <= Math.floor((link.end + 16) / 256); k++)
          cells.add(k)
      }
    for (const k of cells) {
      const m = Math.min(k * 256 + 128, route.total),
        c = route.pos(m)
      await route.atlas.prepare(c.x, c.z)
      const g = new Ground(route, m)
      for (const _ of g.mesh({ position: c, add: (mesh) => mesh.geometry.dispose() }, world.water)) {
      }
      stats.grids++
      const surfaces = [],
        objects = []
      for (let id = 4 * k - 1; id < 4 * k + 5; id++) {
        const at = id * 64
        if (at < 0 || at >= route.total) continue
        const root = roadChunk(route, id, true, g)
        objects.push(root)
        root.updateMatrixWorld(true)
        root.traverse((o) => {
          if (
            o.isMesh &&
            !o.isInstancedMesh &&
            (o.geometry.hasAttribute('rainCover') || o.name === '안양천교 보행로 접속부')
          )
            surfaces.push(o)
        })
      }
      for (let j = 0; j < 256; j++) {
        const s = k * 256 + j + 0.46
        if (s > route.total) break
        const link = route.link(s)
        const q = walkingPosition(route, s)
        if (!footway(link) && q.x === route.rideOffset(s)) continue
        const f = route.frame(s)
        const p = f.offset(q.x, q.up)
        const terrain = g.onMesh(p.x, p.z) - p.y
        const misses = []
        for (const offset of [-0.1, 0.1]) {
          stats.samples++
          ray.ray.origin.copy(f.offset(q.x + offset, q.up + 2))
          const hits = ray.intersectObjects(surfaces, false)
          const gap = hits.length ? Math.abs(hits[0].distance - 2) : null
          if (gap == null || gap > 0.125) {
            stats.missed++
            misses.push([offset, gap])
          } else stats.worst = Math.max(stats.worst, gap)
        }
        if (terrain > 0.035) stats.blocked++
        if (q.x < -route.half(s)) stats.inside++
        if (misses.length || terrain > 0.035) failures.push({ s, x: q.x, terrain, misses })
      }
      for (const root of objects) release(root)
    }
    return { stats, failures }
  })
  console.log(JSON.stringify(report.stats))
  if (report.failures.length) console.log(JSON.stringify(report.failures.slice(0, 3)))
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile('.cache/walking.json', JSON.stringify(report))
  if (report.stats.samples < 170000 || report.stats.inside < 88000 || report.failures.length)
    process.exitCode = 1
} finally {
  await browser.close()
}
