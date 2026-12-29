// Sample the actual smoothed track used by the renderer. No GPU needed.
import { createServer } from 'vite'
import fs from 'node:fs/promises'
const server = await createServer({
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
})
try {
  const { Route } = await server.ssrLoadModule('/src/route.ts')
  const read = async (name) =>
    JSON.parse(await fs.readFile((process.env.TOUR_DATA || 'public') + '/' + name + '.json', 'utf8'))
  // The center registry is joined after this geometry trace, during audit.
  const route = new Route(await read('route'), await read('context'), await read('ways'), 'geometry')
  const output = new Float64Array((Math.ceil(route.total / 5) + 1) * 7)
  const wheels = new Float64Array((output.length / 7) * 3)
  for (let i = 0; i < output.length / 7; i++) {
    const m = Math.min(route.total, 5 * i)
    const f = route.frame(m),
      p = f.p,
      x = route.rideOffset(m)
    if (!Number.isFinite(x) || Math.abs(x) >= route.half(m) - 0.3) throw Error('Rider outside road at ' + m)
    const q = f.offset(x)
    wheels.set([q.x, q.z, x], i * 3)
    output.set([m, p.x, p.z, p.y, route.half(m), route.link(m).structure, route.link(m).code], 7 * i)
  }
  await fs.mkdir('.cache', { recursive: true })
  const path = process.argv[2] || '.cache/rendered.f64'
  await fs.writeFile(path, Buffer.from(output.buffer))
  await fs.writeFile(path + '.rider', Buffer.from(wheels.buffer))
  // Sample at the exact trigger positions as well. Interpolating the
  // 5-m trace cuts corners near access roads and small-radius bends.
  const pickups = route.stations.map(({ at }) => {
    const { x, z } = route.frame(at).p
    return [at, x, z]
  })
  await fs.writeFile(path + '.stations.json', JSON.stringify(pickups))
  console.log(path, output.length / 7, 'track samples including both ends')
} finally {
  await server.close()
}
