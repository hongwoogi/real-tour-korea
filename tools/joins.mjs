// Intersect the actual triangles along approach roads with four lines of
// travel at 50 cm intervals. This also covers rounded switchbacks and ramps.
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
  const shoulders = process.argv.includes('--shoulders')
  const scenery = process.argv.includes('--scenery')
  const report = await page.evaluate(
    async ([start, stop, shoulders, scenery, hot]) => {
      const { Shoulder } = await import('/src/shoulder.ts')
      const { roadSpans } = await import('/src/roadside.ts')
      const { Streets } = await import('/src/streets.ts')
      const { Batch } = await import('/src/geometry.ts')
      const { outdoors } = await import('/src/outdoors.ts')
      const { trails } = await import('/src/trails.ts')
      const { route, world } = window
      const Ground = world.scenery.ground.constructor
      const end = Math.min(route.total, stop || route.total)
      const key = (x, z) => x * 65536 + z
      const sections = new Map()
      const joins = new Set()
      let rowChecks = 0,
        rowGap = 0
      let tests = 0,
        overlaps = 0,
        high = -Infinity,
        worst,
        triangles = 0
      const span = scenery ? 252 : 600
      const byType = {}
      for (let s = start; s < end; s += span) {
        if (
          hot &&
          ![40375, 81653, 102511, 225780, 280349.454, 361924.454, 458834.454, 591774.454, 591885.454].some(
            (v) => Math.abs(s - v) < 360,
          )
        )
          continue
        const m = Math.min(s + span * 0.5, end),
          c = route.pos(m)
        await route.atlas.prepare(c.x, c.z)
        const g = new Ground(route, m),
          bins = new Map(),
          cache = new Map()
        const ground = (x, z) => {
          const k = x * 1e6 + z
          if (!cache.has(k)) cache.set(k, g.height(x, z))
          return cache.get(k)
        }
        if (!scenery)
          g.onMesh = (x, z) => {
            const a = Math.floor(x / 4) * 4,
              b = Math.floor(z / 4) * 4
            const u = (x - a) / 4,
              v = (z - b) / 4
            const d = ground(a + 4, b),
              e = ground(a, b + 4)
            return u + v < 1
              ? ground(a, b) * (1 - u - v) + u * d + v * e
              : ground(a + 4, b + 4) * (u + v - 1) + (1 - v) * d + (1 - u) * e
          }
        const meshes = []
        const root = { position: c, add: (q) => meshes.push(q) }
        if (scenery) {
          for (const _ of g.mesh({ position: c, add: (o) => o.geometry.dispose() }, world.water)) {
          }
          const batch = new Batch(root),
            roads = new Streets(batch, g)
          for (const bed of g.beds) roads.draw(bed)
          roads.finish()
          for (const _ of trails(root, g)) {
          }
          for (const _ of outdoors(root, batch, g, true)) {
          }
          const street = meshes.find((o) => !o.name && o.material.userData.variant.startsWith('street'))
            ?.geometry.attributes.position
          const offset = meshes.length
          for (const _ of g.connections.render(root)) {
          }
          const arm = meshes.slice(offset).find((o) => o.material.userData.variant === 'street')?.geometry
            .attributes.position
          let count = 0
          for (const branch of g.connections.roads) {
            const { points, join, kind } = branch
            if (kind || Math.hypot(points[0].x - c.x, points[0].z - c.z) > 416) continue
            count += points.length * 7
            if (!join) continue
            if (!street || !arm) throw Error('Join has no surface')
            const k = count - 4
            let best = Infinity
            for (let i = 2; i < street.count; i += 5) {
              if (
                Math.abs(street.getX(i) - arm.getX(k)) > 0.001 ||
                Math.abs(street.getZ(i) - arm.getZ(k)) > 0.001
              )
                continue
              let gap = 0
              for (const [u, d] of [
                [-3, -2],
                [-2, -1],
                [0, 0],
                [2, 1],
                [3, 2],
              ]) {
                const j = i + (join.reverse ? -d : d)
                gap = Math.max(
                  gap,
                  Math.hypot(
                    street.getX(j) - arm.getX(k + u),
                    street.getY(j) - arm.getY(k + u),
                    street.getZ(j) - arm.getZ(k + u),
                  ),
                )
              }
              best = Math.min(best, gap)
            }
            if (!(best < 0.001)) throw Error('Open join at ' + s + ' way ' + branch.way + ' gap ' + best)
            joins.add([branch.way, branch.x, branch.z].join('/'))
            rowChecks++
            rowGap = Math.max(rowGap, best)
          }
        } else if (shoulders) {
          for (
            let u = Math.max(320, Math.floor((s - 480) / 64) * 64);
            u < Math.min(route.total, s + 1080);
            u += 64
          ) {
            if (route.total < u + 64) continue
            if (Math.hypot(route.pos(u).x - c.x, route.pos(u).z - c.z) > 406) continue
            const spans = roadSpans(route, u)
            const group = new Shoulder(root, g, u, (k) => route.frame(u + k), true)
            for (const { begin, end, path, deck, tunnel } of spans) {
              if (deck || tunnel) continue
              for (const side of [-1, 1]) {
                if (u === 320) {
                  group.add(side, false, begin, Math.min(end, 27))
                  group.add(side, false, Math.max(begin, 49), end)
                } else group.add(side, path && side === -1, begin, end)
              }
            }
            group.finish()
          }
        } else
          for (const _ of g.connections.render(root)) {
          }

        if (!meshes.length) continue
        for (let k = s; k < Math.min(s + span, end); k += 0.5) {
          const f = route.frame(k),
            half = route.half(k)
          for (const side of [-0.88, 0, 0.88, route.rideOffset(k) / half]) {
            const p = f.offset(side * half).sub(c)
            const id = key(Math.floor(p.x / 4), Math.floor(p.z / 4))
            if (!bins.has(id)) bins.set(id, [])
            bins.get(id).push({ p, k, side })
          }
        }
        for (const mesh of meshes) {
          const geom = mesh.geometry,
            idx = geom.index.array,
            pts = geom.attributes.position.array
          const type = mesh.name || mesh.material.userData.variant || 'mesh'
          const stats = (byType[type] ??= { tests: 0, overlaps: 0, triangles: 0, high: null })
          stats.triangles += idx.length / 3
          triangles += idx.length / 3
          for (let i = 0; i < idx.length; i += 3) {
            const a = idx[i] * 3,
              b = idx[i + 1] * 3,
              d = idx[i + 2] * 3
            const ax = pts[a],
              az = pts[a + 2],
              bx = pts[b],
              bz = pts[b + 2],
              cx = pts[d],
              cz = pts[d + 2]
            const det = (bx - ax) * (cz - az) - (bz - az) * (cx - ax)
            if (Math.abs(det) < 1e-8) continue
            for (let x = Math.floor(Math.min(ax, bx, cx) / 4); x <= Math.floor(Math.max(ax, bx, cx) / 4); x++)
              for (
                let z = Math.floor(Math.min(az, bz, cz) / 4);
                z <= Math.floor(Math.max(az, bz, cz) / 4);
                z++
              ) {
                const list = bins.get(key(x, z))
                if (!list) continue
                for (const { p, k, side } of list) {
                  const u = ((p.x - ax) * (cz - az) - (p.z - az) * (cx - ax)) / det
                  const v = ((p.z - az) * (bx - ax) - (p.x - ax) * (bz - az)) / det
                  if (u < 0 || v < 0 || u + v > 1) continue
                  const delta = pts[a + 1] * (1 - u - v) + pts[b + 1] * u + pts[d + 1] * v - p.y
                  tests++
                  stats.tests++
                  if (stats.high === null || delta > stats.high) stats.high = delta
                  if (delta > high) {
                    high = delta
                    worst = [k, side]
                  }
                  if (delta <= -0.001) continue
                  if (type === '교량 접속부 상판' && delta >= 3.8) {
                    stats.minimumClearance = Math.min(stats.minimumClearance ?? Infinity, delta - 0.89)
                    continue
                  }
                  overlaps++
                  stats.overlaps++
                  const id = Math.floor(k / 20)
                  if (!sections.has(id) || sections.get(id).delta < delta)
                    sections.set(id, { k, side, delta, type })
                }
              }
          }
          geom.dispose()
        }
      }
      return {
        joints: joins.size,
        rowChecks,
        rowGap,
        byType,
        tests,
        triangles,
        overlaps,
        high,
        worst,
        offenders: [...sections.values()].sort((a, b) => b.delta - a.delta),
      }
    },
    [
      Number(process.argv[2]) || 0,
      Number(process.argv[3]) || 0,
      shoulders,
      scenery,
      process.argv.includes('--hot'),
    ],
  )
  console.log(
    JSON.stringify({ ...report, offenders: report.offenders.length, examples: report.offenders.slice(0, 6) }),
  )
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile(
    process.argv.includes('--hot')
      ? '.cache/hot-joins.json'
      : scenery
        ? '.cache/scenery.json'
        : shoulders
          ? '.cache/shoulders.json'
          : '.cache/joins.json',
    JSON.stringify(report, null, 2),
  )
  if (report.overlaps || !report.tests) process.exitCode = 1
} finally {
  await browser.close()
}
