import * as T from 'three'
import { drape } from './drape'
import { hasPoint } from './plots'
import type { GroundArea } from './atlas'
import type { Ground } from './terrain'
import { surface, v, type Batch } from './geometry'
import { surfaces } from './assets'
import { clamp, lerp } from './route'

export const terminalPool = 554852766
export const terminalPark = -8052650
const fade = (n: number) => {
  const t = clamp(n)
  return t * t * (3 - 2 * t)
}
type Pool = { area: GroundArea; level: number; stone: boolean }

// The 8 m river mask cannot preserve small islands or a 2 m-wide ornamental
// channel. Use the actual vector boundary with a single local level. A DEM
// may include reeds, trees or a building, so use a lower quantile at the rim.
export class Basins {
  readonly pools: Pool[] = []
  private readonly finish: number
  constructor(ground: Ground) {
    const { route, origin } = ground
    this.finish =
      Math.abs(origin.x - 211140) < 540 && Math.abs(origin.z - 271055) < 540
        ? route.elevation(route.total)
        : 0
    for (const area of ground.plots.list) {
      if (area[1] !== 'pond') continue
      const samples: number[] = []
      const ring = area[5][0]
      let cap = Infinity
      for (let i = 0; i < ring.length; i += 2) {
        const x = ring[i] * 0.5,
          z = ring[i + 1] * 0.5
        samples.push(route.atlas.sample(x, z).bed)
        const q = ground.near(x, z)
        if (q.distance < 20) cap = Math.min(cap, q.ceiling - 0.18)
      }
      samples.sort((a, b) => a - b)
      const stone = area[0] === terminalPool
      const level = stone
        ? this.finish - 0.21
        : Math.max(0.02, Math.min(cap, samples[Math.floor(samples.length * 0.33)] - 0.17))
      this.pools.push({ area, level, stone })
    }
  }
  at(x: number, z: number) {
    for (const p of this.pools) if (hasPoint(p.area, x, z)) return p.level
  }
  grade(x: number, z: number, y: number, roadDistance: number) {
    if (this.finish) {
      // The pedestrian forecourt sits on the dike. Tie it to the measured
      // route surface and let the garden drop towards the access road.
      const d = Math.max(211087 - x, x - 211184, 270998 - z, z - 271094, 0)
      if (d < 16) y = lerp(this.finish - 0.117, y, fade(d / 16))
    }
    for (const { area, level, stone } of this.pools) {
      const [x0, z0, x1, z1] = area[6]
      if (x < x0 - 20 || z < z0 - 20 || x > x1 + 20 || z > z1 + 20) continue
      let min = 20 * 20
      for (const ring of area[5]) {
        for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
          const u = ring[j] * 0.5,
            v = ring[j + 1] * 0.5,
            dx = ring[i] * 0.5 - u,
            dz = ring[i + 1] * 0.5 - v
          const t = clamp(((x - u) * dx + (z - v) * dz) / (dx * dx + dz * dz || 1))
          const a = x - u - t * dx,
            b = z - v - t * dz
          min = Math.min(min, a * a + b * b)
        }
      }
      const bank = hasPoint(area, x, z) ? -Math.sqrt(min) : Math.sqrt(min)
      const shore = stone ? 1 - fade((bank - 1.1) / 3) : 1 - fade((bank - 5.7) / 14)
      const weight = stone ? shore : shore * fade((roadDistance - 4.7) / 3.3)
      const bed = stone ? -0.124 : lerp(-0.36, 0.19, fade((bank + 1.56) / 7.5))
      y = lerp(y, level + bed, weight)
    }
    return y
  }
  // The grade of a neighbouring street can mask even an entire small
  // reservoir. Clip its outline to the terrain triangles *after* the other
  // grades have settled. On each clipped triangle a linear height attains
  // its maximum at a vertex, so these constraints include narrow coves.
  *cut(ox: number, oz: number, lower: (x: number, z: number, y: number) => void) {
    for (const { area, level } of this.pools) {
      yield* drape(area, ox, oz, 832, (poly) => {
        for (let i = 0; i < poly.length; i += 2) lower(poly[i], poly[i + 1], level - 0.058)
      })
    }
  }
  *draw(group: T.Group, batch: Batch, water: T.ShaderMaterial, ground: Ground) {
    const base = group.position
    for (const { area, level, stone } of this.pools) {
      // One horizontal sheet per water level. The hundreds of clipped
      // triangles used for grading above never reach GPU memory.
      const xyz: number[] = [],
        ids: number[] = []
      const rings = area[5].map((r) => {
        const points: T.Vector2[] = []
        for (let i = 0; i < r.length; i += 2) points.push(new T.Vector2(r[i] * 0.5, r[i + 1] * 0.5))
        return points
      })
      const tris = area[7] ?? T.ShapeUtils.triangulateShape(rings[0], rings.slice(1)).flat()
      const points = rings.flat()
      for (const p of points) xyz.push(p.x - base.x, level - base.y, p.y - base.z)
      for (let i = 0; i < tris.length; i += 3) {
        const a = tris[i],
          b = tris[i + 1],
          c = tris[i + 2]
        const A = points[a],
          B = points[b],
          C = points[c]
        if ((B.x - A.x) * (C.y - A.y) > (C.x - A.x) * (B.y - A.y)) ids.push(a, c, b)
        else ids.push(a, b, c)
      }
      if (!ids.length) continue
      const face = surface(group, xyz, [], ids, water)
      face.name = 'pond:' + area[0]
      face.geometry.setAttribute(
        'bank',
        new T.BufferAttribute(new Float32Array(xyz.length / 3).fill(stone ? -7 : -17), 1),
      )
      face.renderOrder = 1
      if (!stone) yield* shoreline(rings, ground, group, level)
      // The narrow garden stream has a raised border on each bank.
      if (stone)
        for (const ring of area[5]) {
          const at = (i: number) => v(ring[i] * 0.5, level - 0.12, ring[i + 1] * 0.5).sub(base)
          for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            const a = at(i),
              b = at(j)
            batch.beam(surfaces.pier, a, b, 0.21, 0.5)
            a.y += 0.283
            b.y += 0.283
            batch.beam(surfaces.concrete, a, b, 0.34, 0.08)
          }
        }
    }
  }
}

// Wrap irregular vector banks with a low, stony berm that meets the actual
// triangular bed on both sides. Keep a shared strip at concave corners.
function* shoreline(rings: T.Vector2[][], ground: Ground, group: T.Group, level: number) {
  const base = group.position
  const xyz: number[] = [],
    uv: number[] = [],
    ids: number[] = []
  for (const ring of rings) {
    const sign = T.ShapeUtils.isClockWise(ring) === (ring === rings[0]) ? -1 : 1
    const first = xyz.length / 3
    let d = 0
    const outward = (a: T.Vector2, b: T.Vector2) =>
      new T.Vector2(b.y - a.y, a.x - b.x).normalize().multiplyScalar(sign)
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i],
        b = ring[(i + 1) % n],
        len = a.distanceTo(b)
      if (len < 0.01) continue
      const norm = outward(a, b)
      const start = outward(ring[(i + n - 1) % n], a)
        .add(norm)
        .normalize()
      const end = outward(b, ring[(i + 2) % n])
        .add(norm)
        .normalize()
      const steps = Math.max(1, Math.ceil(len / 1.16))
      for (let j = 0; j < steps; j++) {
        const t = j / steps,
          x = lerp(a.x, b.x, t),
          z = lerp(a.y, b.y, t)
        const q =
          j === 0
            ? start
            : t > 0.5
              ? norm
                  .clone()
                  .lerp(end, (t - 0.5) * 1.2)
                  .normalize()
              : norm
        const ripple = Math.sin(x * 1.63 + z * 0.97) * 0.5 + Math.cos(x * 3.22 - z * 2.17) * 0.5
        const bed = ground.onMesh(x, z)
        const finish = Math.max(level + 0.082 + 0.046 * ripple, bed + 0.018)
        const idx = xyz.length / 3
        // Submerge the inner and outer toes to avoid cracks at coarse slopes.
        const at = (offset: number, height?: number) => {
          const u = x + q.x * offset,
            w = z + q.y * offset
          xyz.push(u - base.x, (height ?? ground.onMesh(u, w) - 0.12) - base.y, w - base.z)
          uv.push(d * 0.43, 0.53 * offset)
        }
        at(-0.04, Math.min(level - 0.12, bed - 0.04))
        at(0.16 + 0.035 * ripple, finish)
        at(1.24 + 0.29 * ripple)
        if (idx > first) joinBank(ids, idx - 3, idx, sign)
        d += len / steps
      }
      if (i % 48 === 47) yield
    }
    if (xyz.length / 3 > first + 6) joinBank(ids, xyz.length / 3 - 3, first, sign)
  }
  if (ids.length) surface(group, xyz, uv, ids, surfaces.rock)
}
function joinBank(ids: number[], i: number, j: number, sign: number) {
  for (let k = 0; k < 2; k++, i++, j++) {
    if (sign > 0) ids.push(i, j, i + 1, i + 1, j, j + 1)
    else ids.push(i, i + 1, j, i + 1, j + 1, j)
  }
}
