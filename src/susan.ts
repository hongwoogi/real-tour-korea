import { Batch, v } from './geometry'
import { solid, surfaces } from './assets'
import type { Ground } from './terrain'
import type { StreetInfo } from './atlas'
import type { Streets } from './streets'
import type { SusanAxis } from './susan-axis'

// One steel box-girder bridge. Two centreline ways per direction share
// record 033505. Rendering four independently graded cylinders or decks at
// these coordinates would put parapets across both access ramps.
const zinc = solid(0xaebebb, 0.49, 0.52),
  steel = solid(0x749092, 0.55, 0.4)
const bumper = solid(0x829595, 0.4, 0.63),
  brown = solid(0x79503d, 0.86, 0.04)
const shadowRail = solid(0x384c55, 0.49, 0.68)
export function* susanBridge(axis: SusanAxis, b: Batch, ground: Ground, roads: Streets) {
  const base = b.root.position,
    n = axis.record
  const p = (d: number, x = 0, h = 0) => axis.point(d, x, h).sub(base)
  const l = axis.length,
    w = n.width / 2,
    road = n.road / 2
  const yaw = Math.atan2(axis.forward.x, axis.forward.z)
  const along = axis.forward.dot(base.clone().sub(axis.origin))
  if (p(Math.min(l, Math.max(0, along))).length() > 1630) return
  const info = (way: number, dir: number): StreetInfo => [
    way,
    '진산대로',
    'trunk',
    2,
    dir,
    0,
    [way, 1, 0, Math.round(l * 10), 52],
  ]
  const forward = info(784097963, 1),
    back = info(784097962, -1)
  const across = axis.right
  const pieces = Math.ceil(l / 5)
  const clear = (d: number) => (d > n.u - 2.7 && d < n.u + 6.46) || (d > n.v - 5.42 && d < n.v + 2.82)
  for (let i = 0; i < pieces; i++) {
    if (i % 14 === 0) yield
    const a = (i * l) / pieces,
      c = ((i + 1) * l) / pieces,
      m = (a + c) * 0.5
    const distance = p(m).length()
    if (distance > 1630) continue
    const line = (
      x: number,
      y: number,
      finish: Parameters<Batch['beam']>[0],
      width: number,
      height: number,
    ) => b.beam(finish, p(a, x, y), p(c, x, y), width, height)
    line(0, -0.35, surfaces.formwork, n.width, 0.61)
    if (distance < 610) {
      ground.overhead(p(a), p(c), w, base, 2.46)
      if (distance < 399) ground.drives.deck(p(a), p(c), w)
      for (const x of [-7.81, -2.63, 2.63, 7.81]) {
        line(x, -1.42, steel, 3.24, 1.65)
        if (distance < 182) line(x, -2.23, shadowRail, 3.58, 0.143)
      }
    }
    for (const side of [-1, 1]) {
      if (distance < 782) {
        const x = side * road * 0.5
        roads.deck(
          p(a, x),
          p(c, x),
          across,
          across,
          road,
          a,
          c - a,
          false,
          true,
          distance,
          side > 0 ? forward : back,
        )
      }
      const opening = side > 0 && ((a < n.u + 6.46 && c > n.u - 2.7) || (a < n.v + 2.82 && c > n.v - 5.42))
      line(side * (w - 0.13), opening ? -0.51 : -0.321, surfaces.formwork, 0.285, 0.887)
      if (distance > 756) continue
      const barrier = side * (road + 0.02)
      // Raised edge and backing beneath the streamed pavers. Leave a small
      // recess through each turn where the path changes grade with the ramp.
      const join = side > 0 && (Math.abs(m - n.u) < 13 || Math.abs(m - n.v) < 13)
      line(side * n.path, join ? -0.075 : 0.008, surfaces.concrete, w - road, 0.194)
      line(barrier, 0.148, surfaces.formwork, 0.267, 0.343)
      line(barrier, 0.679, bumper, 0.154, 0.313)
      if (distance < 101) {
        for (const h of [0.575, 0.781]) line(barrier, h, zinc, 0.212, 0.06)
        for (const f of [0.02, 0.52]) {
          const at = a + (c - a) * f
          b.box(steel, p(at, barrier, 0.47), 0.122, 0.621, 0.105, yaw)
          if (i % 2 === 0 && f < 0.1) b.box(0xe9d6a5, p(at, barrier, 0.87), 0.113, 0.093, 0.041, yaw)
        }
      }
      if (!opening && (side < 0 || distance > 160)) {
        const x = side * (w - 0.096)
        line(x, 1.283, zinc, 0.1, 0.102)
        line(x, 0.49, steel, 0.117, 0.277)
        if (distance < 255) b.box(steel, p(a, x, 0.72), 0.096, 1.159, 0.128, yaw)
      }
    }
    if (distance < 721) {
      line(0, 0.287, surfaces.formwork, 0.644, 0.623)
      line(0, 0.692, steel, 0.204, 0.271)
      if (distance < 88) {
        line(0.405, 0.017, 0xdca843, 0.132, 0.017)
        line(-0.405, 0.017, 0xdca843, 0.132, 0.017)
        b.box(zinc, p(a, 0, 0.625), 0.16, 0.531, 0.135, yaw)
      }
    }
  }
  // Vertical balusters, a round top rail and the timber end fences are
  // clipped in metres, independently of the spacing of the deck samples.
  const spaces = Math.round(l / 2.4)
  for (let i = 0; i < spaces; i++) {
    const a = (l * i) / spaces,
      bm = (l * (i + 1)) / spaces,
      mid = (a + bm) * 0.5
    const distance = p(mid).length()
    if (distance > 161 || clear(mid)) continue
    if (i % 12 === 0) yield
    const timber = mid < n.u || mid > n.v
    const x = w - 0.076,
      mat = timber ? brown : steel
    b.box(mat, p(a, x, 0.729), 0.118, 1.2, 0.128, yaw)
    b.box(0x495157, p(a, x, 0.18), 0.18, 0.08, 0.21, yaw)
    b.beam(timber ? brown : zinc, p(a, x, 1.337), p(bm, x, 1.337), 0.104, 0.092)
    for (const h of timber ? [0.45, 0.74, 1.064] : [0.377, 1.205])
      b.beam(mat, p(a, x, h), p(bm, x, h), 0.068, 0.061)
    const bars = distance < 48 ? 14 : distance < 84 ? 9 : 5
    if (!timber)
      for (let j = 1; j < bars; j++) {
        const t = a + (j / bars) * (bm - a)
        b.box(zinc, p(t, x, 0.795), 0.036, 0.821, 0.031, yaw)
      }
  }
  // KICT publishes the count and the longest span, but not the locations
  // of individual piers. Place longer spans above the lower bicycle path.
  for (const d of axis.piers) {
    const mid = p(d)
    if (mid.length() > 1460) continue
    b.beam(surfaces.formwork, p(d, -9.5, -2.87), p(d, 9.5, -2.87), 2.24, 1.42)
    for (const side of [-1, 1]) {
      const hi = p(d, side * 6, -3.47),
        foot = hi.clone()
      foot.y = Math.min(hi.y - 1, ground.onMesh(hi.x + base.x, hi.z + base.z) - base.y - 3)
      b.bar(surfaces.pier, foot, hi, 1.303)
      if (mid.length() < 220) {
        const head = hi.clone().add(v(0, -0.67))
        b.beam(
          surfaces.formwork,
          head.clone().addScaledVector(across, -1.52),
          head.clone().addScaledVector(across, 1.52),
          2.05,
          1.549,
        )
      }
    }
  }
  for (let i = 0; i < l / 42; i++)
    for (const side of [-1, 1]) {
      const d = i * 42 + 14
      if (d > l || clear(d) || p(d).length() > 485) continue
      const x = side * (road + 0.04)
      b.bar(zinc, p(d, x), p(d, x, 8.96), 0.081)
      b.bar(steel, p(d, x, 0.14), p(d, x, 2.59), 0.123)
      b.bar(zinc, p(d, x, 8.91), p(d, x - side * 2.32, 9.08), 0.047)
      b.box(0x596462, p(d, x - side * 2.33, 9.048), 0.89, 0.168, 0.328, yaw)
      b.box(0xe5e2cb, p(d, x - side * 2.33, 8.96), 0.722, 0.029, 0.269, yaw)
    }
}
