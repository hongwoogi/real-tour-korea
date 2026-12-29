import type { Route } from './route'
import { Batch, surface, v } from './geometry'
import { surfaces } from './assets'
import { chunkSize } from './roadside'

// OSM features named 쉼터. Project the river-facing vertices of the original
// outlines onto the ride axis, before half-metre simplification of the general
// building layer. Begin and end the curved edge at the riverside railing.
const decks = [
  [
    [28116.7, 2.13],
    [28118, 4.37],
    [28119.93, 5.69],
    [28122.99, 6.94],
    [28124.75, 7.22],
    [28127.68, 7.18],
    [28129.74, 6.7],
    [28132.73, 5.71],
    [28135.14, 5.15],
    [28138.23, 4.72],
    [28141.73, 5.19],
    [28144.22, 5.73],
    [28147.29, 7],
    [28150.7, 7.58],
    [28153.32, 7.47],
    [28156.84, 7.14],
    [28158.06, 6.84],
    [28158.89, 5.51],
    [28159.29, 3.29],
    [28159.71, 2.13],
  ],
  [
    [28982.66, 2.13],
    [28982.96, 2.94],
    [28986.78, 5.58],
    [28989.93, 6.13],
    [28992.69, 5.75],
    [28994.89, 5.47],
    [28997.51, 5.8],
    [29000.87, 5.98],
    [29003.34, 6.93],
    [29005.62, 7.25],
    [29007.47, 7.25],
    [29008.86, 6.94],
    [29011.17, 6.2],
    [29013.48, 5.54],
    [29015.72, 5.42],
    [29017.94, 5.38],
    [29019.89, 5.43],
    [29021.49, 5.78],
    [29023.63, 6.07],
    [29025.08, 5.85],
    [29027.24, 4.19],
    [29029.02, 2.85],
    [29029.64, 2.13],
  ],
]
export const atLookout = (m: number, margin = 0) =>
  m > 28108 &&
  m < 29038 &&
  decks.some((points) => m >= points[0][0] - margin && m <= points.at(-1)![0] + margin)
export function drawLookouts(b: Batch, track: Route, start: number, near: boolean) {
  if (start + chunkSize < 28110 || start > 29033) return
  const base = b.root.position
  for (const outline of decks) {
    const low = outline[0][0],
      high = outline.at(-1)![0]
    const middle = (low + high) * 0.5
    if (middle < start || middle >= start + chunkSize) continue
    const xyz: number[] = [],
      uv: number[] = [],
      index: number[] = []
    const at = (m: number, x: number, h = 0) => track.frame(m).offset(-x, h, 0.0).sub(base)
    let previous
    for (let i = 1; i < outline.length; i++) {
      const [s, w] = outline[i - 1],
        [e, y] = outline[i]
      const count = Math.ceil(Math.hypot(e - s, w - y) / 1.85)
      for (let j = i === 1 ? 0 : 1; j <= count; j++) {
        const t = j / count,
          m = s + (e - s) * t,
          x = w + (y - w) * t
        const inside = track.half(m) + 0.16
        const a = at(m, x, 0.019),
          c = at(m, inside, 0.011)
        const k = xyz.length / 3
        xyz.push(...a.toArray(), ...c.toArray())
        uv.push((m - low) / 3, x / 3, (m - low) / 3, inside / 3)
        if (k > 0) index.push(k - 2, k - 1, k, k - 1, k + 1, k)
        if (previous) {
          b.beam(0x4c4845, previous.clone().add(v(0, -0.176)), a.clone().add(v(0, -0.176)), 0.18, 0.326)
          for (const z of near ? [0.33, 0.55, 0.77, 1.12] : [0.55, 1.12])
            b.beam(
              z > 1 ? 0x909996 : 0x546365,
              previous.clone().add(v(0, z)),
              a.clone().add(v(0, z)),
              z > 1 ? 0.075 : 0.031,
              z > 1 ? 0.07 : 0.031,
            )
        }
        const post = a.clone().add(v(0, 1.13))
        b.bar(0x465455, a, post, 0.062, true)
        b.box(0x434743, a.clone().add(v(0, 0.053)), 0.143, 0.117, 0.147)
        if (near) b.box(0xe2ad55, post.add(v(0, -0.117)), 0.067, 0.058, 0.069)
        if (i % 2 === 1 && j === count) {
          b.beam(0x545354, a.clone().add(v(0, -0.252)), c.clone().add(v(0, -0.252)), 0.213, 0.415)
          const q = at(m, x - 0.51, -0.33)
          b.bar(surfaces.pier, q, q.clone().add(v(0, -12)), 0.234)
        }
        previous = a
      }
    }
    const mesh = surface(b.root, xyz, uv, index, surfaces.deck)
    mesh.name = '한강 전망쉼터'
    mesh.castShadow = true
    // Keep the sixteen independent OSM bench points. Some seats form
    // short pairs. Scale only the seat length to keep them distinct.
    const seats: { m: number; x: number; z: number }[] = []
    for (const t of track.atlas.local)
      for (const [kind, x, z] of t.features) {
        if (kind !== 'bench' || Math.hypot(x - base.x, z - base.z) > 82) continue
        let m = middle
        for (let j = 0; j < 2; j++) {
          const { p, f } = track.frame(m)
          m += (x - p.x) * f.x + (z - p.z) * f.z
        }
        if (m <= low || m >= high) continue
        const { p, right } = track.frame(m)
        const offset = (x - p.x) * right.x + (z - p.z) * right.z
        if (offset < -7 || offset > -2) continue
        seats.push({ m, x, z })
      }
    for (const { m, x, z } of seats) {
      const yaw = track.frame(m).yaw + Math.PI / 2
      const seat = v(x, track.pos(m).y + 0.013, z).sub(base)
      const spacing = Math.min(1.98, ...seats.filter((q) => q.m !== m).map((q) => Math.abs(q.m - m)))
      const span = Math.max(0.52, spacing / 1.98)
      b.model('park-bench1', seat, 0.867, yaw, 0xe8dbc9, true, span)
      b.shadow(seat, 1.86 * span, 0.65, yaw, 0.52, 0.19)
    }
    mesh.userData.seats = seats.length
    const rack = low < 28500 ? 28133.17 : 29005.4
    const lateral = low < 28500 ? 3.46 : 4.85
    for (let i = -2; i <= 2; i++) {
      const m = rack + 0.61 * i
      const p = (x: number, h: number) => at(m, x, h)
      for (const x of [lateral - 0.335, lateral + 0.335])
        b.bar(0x838784, p(x, 0.02), p(x, 0.85), 0.03, false, true)
      b.bar(0x838784, p(lateral - 0.335, 0.85), p(lateral + 0.335, 0.85), 0.03, false, true)
    }
    const yaw = track.frame(rack).yaw + Math.PI / 2
    b.model('road-bicycle2', at(rack - 0.17, lateral, 0.023), 1.08, yaw, 0xffffff, true, 1, -0.095)
    b.shadow(at(rack - 0.17, lateral, 0.017), 0.37, 1.71, yaw, 0.38)
  }
}
