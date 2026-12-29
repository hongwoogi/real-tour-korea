// Check the actual deck, beams, parapets, lamps and supports produced by
// Three.js. Intersect a cyclist's vertical envelope at three lane positions
// with the local oriented box of each instance, at 1 m intervals.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import fs from 'node:fs/promises'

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
  const ramps = process.argv.includes('--ramps')
  const report = await page.evaluate(
    async ([start, stop, ramps]) => {
      const { route, world } = window
      const { Batch } = await import('/src/geometry.ts')
      const { viaduct } = await import('/src/viaduct.ts')
      const { Streets } = await import('/src/streets.ts')
      const Ground = world.scenery.ground.constructor
      const Group = world.scenery.root.constructor
      const end = Math.min(route.total, stop || route.total)
      const ways = new Set(),
        hits = new Map()
      let tests = 0,
        samples = 0,
        objects = 0
      const key = (x, z) => x * 65536 + z
      for (let s = start, span = ramps ? 252 : 600; s < end; s += span) {
        const m = Math.min(s + span * 0.5, end),
          c = route.pos(m)
        await route.atlas.prepare(c.x, c.z)
        const g = new Ground(route, m),
          bins = new Map(),
          seen = new Set()
        let xmin = Infinity,
          zmin = Infinity,
          xmax = -Infinity,
          zmax = -Infinity
        for (let k = s; k < Math.min(s + span, end); k++) {
          const f = route.frame(k),
            half = route.half(k)
          for (const side of [-0.83, 0, 0.83, route.rideOffset(k) / half]) {
            const p = f.offset(side * half).sub(c)
            const id = key(Math.floor(p.x / 20), Math.floor(p.z / 20))
            if (!bins.has(id)) bins.set(id, [])
            bins.get(id).push({ p, k, side })
            xmin = Math.min(xmin, p.x)
            xmax = Math.max(xmax, p.x)
            zmin = Math.min(zmin, p.z)
            zmax = Math.max(zmax, p.z)
            samples++
          }
        }
        let candidates = route.atlas.local
        if (ramps) {
          for (const _ of g.mesh({ position: c, add: (o) => o.geometry.dispose() }, world.water)) {
          }
          const deck = new Map()
          for (const row of g.beds) {
            const { road } = row
            if (!row.over && !['motorway', 'trunk'].includes(road[6]?.[2]) && road[1] >= 0) continue
            if (!deck.has(road)) deck.set(road, [])
            deck.get(road).push(row)
          }
          candidates = [
            {
              crossings: [...deck].map(([road, rows], i) => [
                road[0],
                road[1],
                rows,
                0,
                0,
                road[6]?.[0] ?? -1 - i,
              ]),
            },
          ]
        }
        for (const tile of candidates)
          for (const bridge of tile.crossings) {
            const [line, , , , , id] = bridge
            if (seen.has(id)) continue
            seen.add(id)
            let possible = false
            for (let j = 2; j < line.length && !possible; j += 2) {
              possible =
                Math.max(line[j - 2], line[j]) > xmin + c.x - 36 &&
                Math.min(line[j - 2], line[j]) < xmax + c.x + 36 &&
                Math.max(line[j - 1], line[j + 1]) > zmin + c.z - 36 &&
                Math.min(line[j - 1], line[j + 1]) < zmax + c.z + 36
            }
            if (!possible) continue
            ways.add(id)
            // Some bridge spans also attach a 3D viewing anchor to the group.
            const root = new Group()
            root.position.copy(c)
            const batch = new Batch(root)
            if (ramps) {
              const streets = new Streets(batch, g)
              for (const row of bridge[2]) streets.draw(row)
            } else
              for (const _ of viaduct(bridge, batch, g, {
                deck: () => {},
                lights: { covered: () => false },
              })) {
              }
            for (const item of batch.entries.values())
              for (const mat of item.matrices) {
                objects++
                const e = mat.elements
                const r = item.geo.type === 'BoxGeometry' ? 0.5 : 1
                const rx = r * (Math.abs(e[0]) + Math.abs(e[8])) + 0.5 * Math.abs(e[4])
                const rz = r * (Math.abs(e[2]) + Math.abs(e[10])) + 0.5 * Math.abs(e[6])
                if (e[12] + rx < xmin || e[12] - rx > xmax || e[14] + rz < zmin || e[14] - rz > zmax) continue
                const w = mat.clone().invert().elements
                for (let i = Math.floor((e[12] - rx) / 20); i <= Math.floor((e[12] + rx) / 20); i++)
                  for (let j = Math.floor((e[14] - rz) / 20); j <= Math.floor((e[14] + rz) / 20); j++) {
                    const list = bins.get(key(i, j))
                    if (!list) continue
                    for (const { p, k, side } of list) {
                      if (Math.abs(p.x - e[12]) > rx || Math.abs(p.z - e[14]) > rz) continue
                      tests++
                      let low = 0.04,
                        high = 2.45
                      for (let axis = 0; axis < 3; axis++) {
                        const extent = axis === 1 ? 0.5 : r
                        const pos = p.x * w[axis] + p.y * w[axis + 4] + p.z * w[axis + 8] + w[axis + 12]
                        const slope = w[axis + 4]
                        if (Math.abs(slope) < 1e-10) {
                          if (Math.abs(pos) > extent) {
                            low = Infinity
                            break
                          }
                        } else {
                          const a = (-extent - pos) / slope,
                            b = (extent - pos) / slope
                          low = Math.max(low, Math.min(a, b))
                          high = Math.min(high, Math.max(a, b))
                          if (low > high) break
                        }
                      }
                      if (low <= high) {
                        if (!hits.has(id))
                          hits.set(id, {
                            id,
                            start: k,
                            end: k,
                            count: 0,
                            centre: 0,
                            point: [p.x + c.x, p.y + c.y, p.z + c.z].map(Math.round),
                            bounds: [e[12] + c.x, e[13] + c.y, e[14] + c.z],
                            size: [0, 4, 8].map((i) => Math.hypot(e[i], e[i + 1], e[i + 2])),
                            side,
                            shape: item.geo.type,
                            style: bridge.slice(3),
                            width: bridge[1],
                          })
                        const q = hits.get(id)
                        q.start = Math.min(q.start, k)
                        q.end = Math.max(q.end, k)
                        q.count++
                        if (!side) q.centre++
                      }
                    }
                  }
              }
          }
      }
      return { samples, tests, objects, ways: ways.size, blocked: Array.from(hits.values()) }
    },
    [Number(process.argv[2]) || 0, Number(process.argv[3]) || 0, ramps],
  )
  console.log(
    JSON.stringify({ ...report, blocked: report.blocked.length, examples: report.blocked.slice(0, 4) }),
  )
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile(ramps ? '.cache/ramps.json' : '.cache/obstacles.json', JSON.stringify(report, null, 2))
  if (report.blocked.length) process.exitCode = 1
} finally {
  await browser.close()
}
