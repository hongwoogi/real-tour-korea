// Compare the actual terrain meshes, centre and edge of each carriageway,
// and the land above every long bore. No network queries to reference maps.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 640 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 350))
  })
  await page.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await page.waitForFunction(() => window.world?.scenery, null, { timeout: 60000 })
  await page.click('#book')
  const report = await page.evaluate(async () => {
    const { coveredLimits, crossSection, roadAxis } = await import('/src/bore.ts')
    const { world, route } = window
    const Ground = world.scenery.ground.constructor
    const result = []
    for (const link of route.links.filter((l) => l.structure === 2)) {
      const { start, end, shared } = coveredLimits(route, link)
      const m = (start + end) * 0.5,
        origin = route.pos(m)
      await route.atlas.prepare(origin.x, origin.z)
      const g = new Ground(route, m)
      const root = {
        position: origin,
        add(mesh) {
          mesh.geometry.dispose()
        },
      }
      for (const _ of g.mesh(root, world.water)) {
      }
      const mountain = end - start > 110
      let roofClearance = Infinity,
        floorClearance = Infinity,
        dry = 1,
        samples = 0
      for (let k = start + 1; k < end - 1; k += 1) {
        const f = route.frame(k)
        const section = crossSection(route, k, f, shared)
        if (k - start > 5 && end - k > 5) dry = Math.min(dry, g.shelter(k))
        const side = Math.min(route.half(k) - 0.13, 1.35)
        const offsets = [-side, 0, side]
        if (shared)
          offsets.push(
            section.road,
            section.road - shared.carriageway / 2,
            section.road + shared.carriageway / 2,
          )
        for (const x of offsets) {
          const p = f.offset(x),
            motor = shared && x < -1.5
          const floor = p.y - (motor ? 0.132 : 0)
          floorClearance = Math.min(floorClearance, floor - g.onMesh(p.x, p.z))
          if (mountain) {
            const y = g.upper(p.x, p.z)
            const arch =
              section.spring +
              (section.height - section.spring) * Math.sqrt(1 - ((x - section.center) / section.width) ** 2)
            roofClearance = Math.min(roofClearance, y - p.y - arch)
          }
          samples++
        }
      }
      const joins = []
      if (shared) {
        // The 4 m and 8 m rings move in world space as the rider advances.
        // Check the full motor road at multiple offsets through those grids.
        for (let anchor = link.start - 38; anchor <= link.end + 45; anchor += 52) {
          const p = route.pos(anchor)
          await route.atlas.prepare(p.x, p.z)
          const sectionGround = new Ground(route, anchor)
          for (const _ of sectionGround.mesh(
            {
              position: p,
              add(mesh) {
                mesh.geometry.dispose()
              },
            },
            world.water,
          )) {
          }
          for (let at = link.start; at <= link.end; at += 1) {
            const f = route.frame(at),
              axis = roadAxis(f, shared)
            if (f.p.distanceTo(p) > 337) continue
            for (let offset = -3.25; offset < 3.26; offset += 0.65) {
              const q = f.offset(axis + offset, -0.132)
              floorClearance = Math.min(floorClearance, q.y - sectionGround.onMesh(q.x, q.z))
              samples++
            }
          }
        }
        await route.atlas.prepare(origin.x, origin.z)
        for (const [k, id] of shared.approaches.entries()) {
          const f = route.frame(k ? link.end : link.start)
          const expected = f.offset(roadAxis(f, shared), -0.132)
          let min = Infinity
          for (const b of g.beds)
            if (b.road[6]?.[0] === id) {
              for (const r of [b.start, b.end]) {
                const q = r.centre.clone().setY(r.elevation[2]).add(g.origin)
                min = Math.min(min, q.distanceTo(expected))
              }
            }
          joins.push(min)
        }
      }
      // Render the same location and exercise the actual viewer's occlusion
      // path, including full sky visibility before leaving a short passage.
      window.render(m)
      result.push({
        name: shared?.name || link.name,
        start,
        end,
        mountain,
        samples,
        floorClearance,
        dry,
        roofClearance: mountain ? roofClearance : null,
        surfaceError: mountain
          ? Math.abs(g.upper(origin.x, origin.z) - route.atlas.sample(origin.x, origin.z).bed)
          : null,
        joins,
        closed: world.tunnelView.closed,
        restricted: world.tunnelView.restricted,
      })
    }
    window.render(route.links.find((l) => l.structure === 2 && l.start > 430000).end + 14)
    if (world.tunnelView.closed || !world.scenery.root.visible)
      throw Error('Landscape hidden after leaving a tunnel')
    return result
  })
  await fs.mkdir('.cache', { recursive: true })
  await fs.writeFile('.cache/tunnels.json', JSON.stringify(report, null, 2))
  const mountains = report.filter((r) => r.mountain)
  const joins = report.flatMap((r) => r.joins)
  const samples = report.reduce((sum, r) => sum + r.samples, 0)
  const floor = Math.min(...report.map((r) => r.floorClearance))
  const cover = Math.min(...mountains.map((r) => r.roofClearance))
  console.log({ tunnelSections: report.length, hills: mountains.length, samples, floor, cover, joins })
  assert.deepEqual(errors, [])
  assert.equal(report.length, 17)
  assert.equal(mountains.length, 10)
  assert.equal(joins.length, 2)
  assert.ok(joins.every((v) => Number.isFinite(v) && v < 0.01))
  for (const r of report) {
    assert.ok(r.dry > 0.99 && r.floorClearance > 0.03, JSON.stringify(r))
    if (r.mountain)
      assert.ok(
        r.roofClearance > 0.72 && r.surfaceError < 0.6 && (r.closed || r.restricted),
        JSON.stringify(r),
      )
  }
} finally {
  await browser.close()
}
