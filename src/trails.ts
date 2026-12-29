import * as T from 'three'
import type { Ground } from './terrain'
import { surface } from './geometry'
import { surfaces } from './assets'
import { drapeFaces } from './drape'
import { compact } from './budget'

type Band = { xyz: number[]; uv: number[]; idx: number[] }
type Run = { a: number; b: number; dx: number; dz: number; along: number }
const finishes = [
  surfaces.path,
  surfaces.road,
  surfaces.walk,
  surfaces.rock,
  surfaces.slab,
  surfaces.concrete,
  surfaces.deck,
]

// Outside the 44 m junction ramp, the walkway follows the individual
// triangles of the relief. Keep its original width and turn points.
export function* trails(root: T.Group, ground: Ground) {
  const base = root.position,
    ox = Math.round(base.x / 64) * 64,
    oz = Math.round(base.z / 64) * 64
  const radius = compact ? 200 : 296,
    seen = new Set<string>()
  const bands = new Map<number, Band>()
  let cost = 0
  for (const tile of ground.route.atlas.local)
    for (const [id, part, , code, dm, line] of tile.trails) {
      if (++cost % 53 === 0) yield
      const key = id + '-' + part
      if (seen.has(key)) continue
      seen.add(key)
      const half = dm * 0.05
      const points: T.Vector2[] = [],
        faces: number[][] = [],
        runs: Run[] = []
      let along = 0,
        connected = false
      for (let i = 2; i < line.length; i += 2) {
        const a = line[i - 2] * 0.1,
          b = line[i - 1] * 0.1,
          x = line[i] * 0.1,
          z = line[i + 1] * 0.1
        const length = Math.hypot(x - a, z - b)
        if (length < 0.01) continue
        const start = along
        along += length
        if (
          Math.min(x, a) > ox + radius + 6 ||
          Math.max(x, a) < ox - radius - 6 ||
          Math.min(z, b) > oz + radius + 6 ||
          Math.max(z, b) < oz - radius - 6
        ) {
          connected = false
          continue
        }
        const mid = ground.point((a + x) * 0.5, (b + z) * 0.5)
        if (mid.bank < -0.04) {
          connected = false
          continue
        }
        const dx = (x - a) / length,
          dz = (z - b) / length
        const normal = new T.Vector2(-dz, dx)
        const add = (u: number, w: number, n: T.Vector2) => {
          const span = half / Math.max(0.727, n.dot(normal))
          points.push(
            new T.Vector2(u - n.x * span, w - n.y * span),
            new T.Vector2(u + n.x * span, w + n.y * span),
          )
        }
        if (!connected) add(a, b, normal)
        const end = normal.clone()
        if (i + 3 < line.length) {
          const tangent = new T.Vector2(z - line[i + 3] * 0.1, line[i + 2] * 0.1 - x)
          end.add(tangent.normalize()).normalize()
          if (end.dot(normal) < 0.18) end.copy(normal)
        }
        const j = points.length - 2
        runs[j / 2] = { a, b, dx, dz, along: start }
        add(x, z, end)
        faces.push([j, j + 1, j + 2], [j + 1, j + 3, j + 2])
        ground.connections.street(a, b, x, z, half)
        ground.shade.verge(a - base.x, b - base.z, x - base.x, z - base.z, half, 151)
        connected = true
      }
      if (!faces.length) continue
      let band = bands.get(code)
      if (!band) bands.set(code, (band = { xyz: [], uv: [], idx: [] }))
      const { xyz, uv, idx } = band
      const period = code === 2 ? 2.6 : code === 6 ? 1.74 : 3.65
      yield* drapeFaces(points, faces, ox, oz, radius, (poly, reverse, origin) => {
        const { a, b, dx, dz, along } = runs[origin >> 1]
        const begin = xyz.length / 3
        for (let j = 0; j < poly.length; j += 2) {
          const x = poly[j],
            z = poly[j + 1]
          xyz.push(
            x - base.x,
            ground.passages.approach(id, x, z, ground.onMesh(x, z) + 0.028 + code * 0.001) - base.y - 0.001,
            z - base.z,
          )
          uv.push(((z - b) * dx - (x - a) * dz) / period, (along + (x - a) * dx + (z - b) * dz) / period)
          if (j >= 4) {
            const last = begin + j / 2
            if (reverse) idx.push(begin, last, last - 1)
            else idx.push(begin, last - 1, last)
          }
        }
      })
      if (++cost % 5 === 0) yield
    }
  for (const [code, { xyz, uv, idx }] of bands) {
    if (!idx.length) continue
    const mesh = surface(root, xyz, uv, idx, finishes[code])
    mesh.name = '주변 보행로·자전거길'
    yield
  }
}
