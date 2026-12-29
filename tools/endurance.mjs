// Deterministic traversal of the full playable track, without the GPU or
// the short-tour jumps. Use TOUR_DATA=dist to test the release files.
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createServer } from 'vite'

const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})
try {
  const { Route } = await server.ssrLoadModule('/src/route.ts')
  const folder = process.env.TOUR_DATA || 'public'
  const data = async (name) => JSON.parse(await fs.readFile(folder + '/' + name + '.json', 'utf8'))
  const route = new Route(await data('route'), await data('context'), await data('ways'))
  const {
    instance: { exports: ride },
  } = await WebAssembly.instantiate(await fs.readFile(folder + '/journey.wasm'))
  const hz = 30
  const results = []
  for (const [mode, bike, auto] of [
    ['bike', true, true],
    ['pedals', true, false],
    ['walk', false, true],
  ]) {
    ride.init(0, 0, 0, +bike, 0)
    for (const s of route.stamps) ride.checkpoint(s.at)
    ride.configure(+bike, +auto)
    const stamps = []
    let n = 0,
      parked = 0,
      low = 0,
      high = 0,
      top = 0,
      peakAcceleration = 0,
      peakDeceleration = 0
    while (ride.read(0) < route.total) {
      const prior = ride.read(0),
        last = ride.read(1)
      const grade = route.grade(prior) * 0.01
      if (!auto && n % (hz / 2) === 0) assert.equal(ride.step(n % hz === 0 ? 1 : -1, 1), 1)
      assert.equal(ride.tick(1 / hz, grade), 0)
      const at = ride.read(0),
        v = ride.read(1)
      if (!(at >= prior && at - prior <= 18 / hz + 1e-6 && v >= 0 && v <= 18))
        throw Error('Invalid step at ' + prior)
      parked = at === prior ? parked + 1 : 0
      if (parked > hz * 5 || n > hz * 3600 * 180)
        throw Error(mode + ' stalled at ' + at + ' m, ' + (100 * grade).toFixed(1) + '%')
      if (ride.read(2) > stamps.length) {
        const s = route.stamps[stamps.length]
        assert.ok(prior <= s.at && s.at <= at)
        stamps.push({ name: s.name, metres: s.at, seconds: +((n + 1) / hz).toFixed(2) })
      }
      low = Math.min(low, grade)
      high = Math.max(high, grade)
      top = Math.max(top, v)
      // The exact finish clamp is excluded from acceleration statistics.
      if (at < route.total) {
        peakAcceleration = Math.max(peakAcceleration, (v - last) * hz)
        peakDeceleration = Math.max(peakDeceleration, (last - v) * hz)
      }
      n++
    }
    assert.equal(ride.read(1), 0)
    assert.equal(stamps.length, route.stamps.length)
    assert.ok(Math.abs(ride.read(4) - route.total) < 0.00001)
    const summary = {
      mode,
      hz,
      ticks: n,
      metres: ride.read(4),
      hours: +(n / (3600 * hz)).toFixed(3),
      stamps: stamps.length,
      lowPercent: +(low * 100).toFixed(2),
      highPercent: +(high * 100).toFixed(2),
      peakKph: +(top * 3.6).toFixed(2),
      peakAcceleration: +peakAcceleration.toFixed(3),
      peakDeceleration: +peakDeceleration.toFixed(3),
    }
    results.push({ ...summary, arrivals: stamps })
    console.log(JSON.stringify(summary))
  }
  if (process.argv[2]) await fs.writeFile(process.argv[2], JSON.stringify(results, null, 2) + '\n')
  if (process.argv[3]) {
    // Replay alternating strokes with the release engine. The preview
    // links take a location in centreline metres, as used by browse().
    const sets = [1, 2, 3].map((rate) =>
      [194450, 100, 98390, 174190].map((start) => {
        ride.init(start, 0, 0, 1, 0)
        ride.checkpoint(route.total)
        const speed = [0]
        let slope = 0,
          side = -1
        for (let i = 0; i < 1200; i++) {
          if (i < 600 && i % (60 / rate) === 0) {
            side = -side
            assert.equal(ride.step(side, 1), 1)
          }
          const grade = route.grade(ride.read(0))
          slope += grade
          ride.tick(1 / 60, grade / 100)
          if (i % 6 === 5) speed.push(+(ride.read(1) * 3.6).toFixed(4))
        }
        return { start, slope: slope / 1200, speed }
      }),
    )
    const template = await fs.readFile(new URL('pace.html', import.meta.url), 'utf8')
    const report = template.replace(/\/\*results\*\/\s*\[\]/, JSON.stringify(sets))
    assert.notEqual(report, template)
    await fs.writeFile(process.argv[3], report)
  }
} finally {
  await server.close()
}
