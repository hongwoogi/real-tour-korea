import * as T from 'three'
import { Batch, surface, v } from './geometry'
import { surfaces, solid } from './assets'
import { clamp, lerp } from './route'
import type { Ground } from './terrain'

const paint = solid(0xe2dfce),
  yellow = solid(0xd9ab4b)
const silver = solid(0xadb5b5, 0.39, 0.6)
export const crossing = (s: number) => s >= 347 && s <= 369

// Jeongseojin-namro. Preserve the road bearing when the cycle track suddenly
// turns left. The downstream curve runs through the next two OSM way nodes.
export function jeongseojinRoad(batch: Batch, ground: Ground) {
  const { route } = ground
  const f = route.frame(320),
    origin = batch.root.position
  const start = f.offset(-8.295),
    next = v(280.38, 0, 268.91),
    bend = v(325.8, 0, 312.1)
  const centre = new T.CatmullRomCurve3([start.clone().setY(0), next, bend, v(340, 0, 323.92)])
  const extent = centre.getLength(),
    joint = next.distanceTo(centre.points[0])
  const laneAt = (s: number) => 4.025 - 1.025 * clamp((s - 5) / 49)
  const at = (s: number, x: number, h = 0) => {
    const t = clamp(s / extent)
    const c = centre.getPointAt(t),
      d = centre.getTangentAt(t)
    c.addScaledVector(v(-d.z, 0, d.x), x)
    const pavement = lerp(start.y - 0.138, route.elevation(358) - 0.042 + 0.012 * x, clamp(s / 22))
    c.y = h + lerp(pavement, ground.height(c.x, c.z) + 0.105, clamp((s - 48) / 48))
    return c.sub(origin)
  }
  const strips = new Map<T.Material, { p: number[]; u: number[]; i: number[] }>()
  function strip(
    material: T.Material,
    from: number,
    to: number,
    l: number,
    r: number,
    level: number,
    side = 0,
    fall = 0,
  ) {
    if (!strips.has(material)) strips.set(material, { p: [], u: [], i: [] })
    const { p, u, i } = strips.get(material)!
    const n = Math.ceil((to - from) / 1.5)
    for (let j = 0; j <= n; j++) {
      const s = lerp(from, to, j / n),
        d = side * laneAt(s)
      const k = p.length / 3
      p.push(...at(s, l + d, level).toArray(), ...at(s, r + d, level - fall).toArray())
      u.push((l + d) / 3.8, s / 3.8, (r + d) / 3.8, s / 3.8)
      if (j !== n) i.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
  }
  // Build from two halves to keep a shared UV centreline on the width taper.
  for (const sign of [-1, 1]) {
    const n = Math.ceil(extent)
    const p: number[] = [],
      u: number[] = [],
      i: number[] = []
    for (let j = 0; j <= n; j++) {
      const s = (j * extent) / n,
        w = laneAt(s)
      for (const x of sign > 0 ? [0, w] : [-w, 0]) {
        p.push(...at(s, x).toArray())
        u.push((x + 4.025) / 3.8, (s + 320) / 3.8)
      }
      const k = j * 2
      if (j < n) i.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
    surface(batch.root, p, u, i, surfaces.asphalt)
    for (const [a, b] of [
      [0, joint - 6.2],
      [joint + 4.3, extent],
    ]) {
      strip(paint, a, b, -0.29 * sign - 0.054, -0.29 * sign + 0.054, 0.004, sign)
      strip(surfaces.verge, a, b, 0, sign * 1.75, -0.026, sign, 0.64)
    }
  }
  for (const [a, b] of [
    [0, joint - 7.1],
    [joint + 5, extent],
  ])
    strip(yellow, a, b, -0.058, 0.058, 0.004)
  strip(paint, joint - 7.42, joint - 7.04, 0.11, 3.09, 0.005)
  strip(paint, joint + 5.21, joint + 5.59, -2.91, -0.11, 0.005)
  for (let x = -3.42; x < 3.5; x += 0.87) {
    strip(paint, joint - 5.52, joint - 2.46, x, x + 0.43, 0.005)
    for (const z of [-2.05, 2.05]) strip(paint, joint + z - 0.19, joint + z + 0.19, x, x + 0.39, 0.006)
  }
  for (const [mat, g] of strips) surface(batch.root, g.p, g.u, g.i, mat)
  for (const [s, side] of [
    [joint - 7.7, -1],
    [joint + 4.8, 1],
  ]) {
    const x = (laneAt(s) + 0.56) * side
    batch.bar(silver, at(s, x, -1), at(s, x, 4.4), 0.062)
    batch.bar(silver, at(s, x, 4.32), at(s, x - side * 1.58, 4.32), 0.053)
    batch.beam(0x34414b, at(s, x - side * 0.72, 4.24), at(s, x - side * 1.71, 4.24), 0.32, 0.17)
    batch.beam(0xe4e9da, at(s, x - side * 0.88, 4.15), at(s, x - side * 1.62, 4.15), 0.28, 0.031)
  }
  for (const s of [joint - 9.7, joint - 13.6, joint + 6.6, joint + 10.6]) {
    for (const sign of [-1, 1]) {
      const x = sign * (laneAt(s) + 0.18)
      batch.bar(0xbf5c26, at(s, x, -0.17), at(s, x, 0.73), 0.052)
      for (const y of [0.43, 0.58]) batch.bar(0xdfd6c1, at(s, x, y), at(s, x, y + 0.065), 0.055)
    }
  }
}
