// Sweep the bicycle and both handlebars through the actually generated
// deck furniture, with independent checks of the upper and lower paths.
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const channel = process.env.PW_CHANNEL || (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
try {
  const p = await browser.newPage({ viewport: { width: 990, height: 680 } })
  await p.goto('http://127.0.0.1:' + (process.env.PORT || 5173) + '/?inspect&offline')
  await p.waitForFunction(() => window.world?.lights, null, { timeout: 60000 })
  await p.click('#book')
  const result = await p.evaluate(async () => {
    const { route } = window
    const { Batch } = await import('/src/geometry.ts')
    const { paldang, clearFence } = await import('/src/paldang.ts')
    const { roadDeck, pierDistances } = await import('/src/road-deck.ts')
    const records = route.links.filter((w) => w.deck || w.name === '팔당대교')
    let objects = 0,
      tests = 0,
      samples = 0,
      sections = 0,
      errors = 0,
      centres = 0,
      closest = Infinity,
      overpasses = 0
    const problems = []
    const issue = (...args) => {
      if (problems.length < 6) problems.push(args)
      errors++
    }
    for (const way of records) {
      const { start, end, deck } = way
      const name = deck?.name || way.name
      if (deck) {
        const piers = pierDistances(deck)
        if (piers.length !== deck.spans - 1 || piers.some((m, k) => m <= (piers[k - 1] ?? start) || m >= end))
          issue(name, 'pier spacing')
      }
      for (let a = Math.floor(start / 64) * 64; a < end; a += 64) {
        const from = Math.max(start - a, 0),
          to = Math.min(64, end - a)
        const base = route.pos(a),
          batch = new Batch({ position: base })
        if (deck) {
          roadDeck(batch, route, way, deck, a, from, to, true, false, () => {})
        } else paldang(batch, route, way, a, from, to, true, false)
        const points = []
        const check = (m, lower = false) => {
          const f = route.frame(m),
            offset = route.rideOffset(m)
          const room = route.half(m) - Math.abs(offset)
          if (!lower) {
            closest = Math.min(closest, room)
            if (Math.abs(route.half(m) * 2 - (deck?.effective ?? 3)) > 0.001 || room < 0.59)
              issue(name, m, 'road width or offset')
            if (!deck && m > 73962 && m < 74362) {
              const eye = f.offset(3.5, 2.45, -3.7)
              const before = eye.distanceTo(f.p)
              clearFence(eye, m, f)
              if (eye.clone().sub(f.p).dot(f.right) > 1.065 || Math.abs(before - eye.distanceTo(f.p)) > 0.09)
                issue(name, m, 'camera')
            }
          }
          for (const [side, lo, hi] of [
            [0, 0.068, 2.16],
            [-0.36, 0.75, 1.47],
            [0.36, 0.75, 1.47],
          ]) {
            const q = f.offset(side + offset).sub(base)
            points.push({ q, lo, hi, side, m })
            samples++
          }
        }
        for (let m = from + 0.025; m < to; m += 0.25) check(a + m)
        for (const [above, below] of route.overpasses) {
          if (above < start || above > end || above < a - 30 || above > a + 94) continue
          for (let m = below - 24; m <= below + 24; m += 0.25) check(m, true)
          overpasses++
        }
        sections++
        for (const entry of batch.entries.values())
          for (const mat of entry.matrices) {
            objects++
            const e = mat.elements,
              r = entry.geo.type === 'BoxGeometry' ? 0.5 : 1
            const rx = r * (Math.abs(e[0]) + Math.abs(e[8])) + 0.5 * Math.abs(e[4])
            const rz = r * (Math.abs(e[2]) + Math.abs(e[10])) + 0.5 * Math.abs(e[6])
            const inv = mat.clone().invert().elements
            for (const { q, lo, hi, side, m } of points) {
              if (Math.abs(q.x - e[12]) > rx || Math.abs(q.z - e[14]) > rz) continue
              tests++
              let a = lo,
                b = hi
              for (let axis = 0; axis < 3 && a <= b; axis++) {
                const pos = q.x * inv[axis] + q.y * inv[axis + 4] + q.z * inv[axis + 8] + inv[axis + 12]
                const d = inv[axis + 4],
                  radius = axis === 1 ? 0.5 : r
                if (Math.abs(d) < 1e-9) {
                  if (Math.abs(pos) > radius) a = Infinity
                  continue
                }
                const u = (-radius - pos) / d,
                  w = (radius - pos) / d
                a = Math.max(a, Math.min(u, w))
                b = Math.min(b, Math.max(u, w))
              }
              if (a <= b) {
                if (!side) centres++
                issue(name, m, 'intersection', side, a, b)
              }
            }
          }
      }
    }
    return {
      bridges: records.length,
      sections,
      samples,
      objects,
      tests,
      overpasses,
      closest,
      errors,
      centres,
      problems,
    }
  })
  console.log(result)
  assert.equal(result.bridges, 15)
  assert.ok(result.overpasses >= 3)
  assert.equal(result.errors, 0)
} finally {
  await browser.close()
}
