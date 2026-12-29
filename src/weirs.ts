import * as T from 'three'
import { solid, surfaces } from './assets'
import { Batch, piece, v, up, surface } from './geometry'
import { type Ground } from './terrain'
import { type Point } from './route'
import { nakdongTower } from './center-weirs'

// Guide rails and axes were traced from the local OSM waterway polygons.
// The machinery and silhouettes are visual approximations of K-water photos.
const independent: [number, Point[], number[], number][] = [
  [
    7,
    [
      [82462, 17394],
      [82526, 17359],
      [82622, 17321],
      [82704, 17302],
      [82843, 17304],
      [82923, 17299],
      [82993, 17284],
      [83095, 17236],
    ],
    Array.from({ length: 7 }, (_, i) => 181 + 48 * i),
    8.137,
  ],
  [
    19,
    [
      [154894, 146688],
      [155459, 146377],
    ],
    [265, 310, 367],
    16.435,
  ],
  // Five inset piers on 555979607. Estimate the sixth at the
  // same spacing using the six heads in the K-water aerial view.
  [
    20,
    [
      [159907.44, 170976.97],
      [160050.06, 171004.41],
      [160293.39, 171057.69],
    ],
    [96, 140, 185, 230, 274, 318],
    13.526,
  ],
  [
    22,
    [
      [162304.8, 201921.61],
      [162299.95, 201926.29],
      [162225.14, 202028.31],
      [162134.54, 202157.13],
      [162061.36, 202260.35],
      [161988.48, 202365.31],
      [161932.85, 202443.94],
    ],
    [],
    0,
  ],
]
const parallel: [number, number[], number][] = [
  [8, Array.from({ length: 13 }, (_, i) => 130739 + 40 * i), 8.45],
  [9, Array.from({ length: 8 }, (_, i) => 142031 + i * 46), -8.6],
  [17, [311544.454, 311598.454, 311652.454], -8.66],
  [18, [328723.454, 328766.454, 328809.454, 328852.454], 10.65],
  [21, [405179.454, 405228.454, 405276.454, 405325.454], 10.5],
  [23, [459207.031, 459250.031, 459296.031, 459341.031, 459389.031, 459430.031], -12.8],
  [24, [514137.031, 514183.031, 514230.031, 514277.031], 12.15],
]

const pale = solid(0xbac2c0, 0.43, 0.31)
const pearl = solid(0xd1d7d4, 0.37, 0.46)
const iron = solid(0x627274, 0.38, 0.66)
const glass = solid(0x417282, 0.29, 0.49)
const head = solid(0x859fac, 0.41, 0.43)
const white = solid(0xe5e8dc, 0.54, 0.25)
const rope = solid(0x7c8386, 0.44, 0.41)
const bridgeLamp = new T.MeshStandardMaterial({
  color: 0xe7ede6,
  emissive: 0xfff7cf,
  emissiveIntensity: 0.46,
})
function ellipsoid(
  root: T.Group,
  p: T.Vector3,
  w: number,
  h: number,
  d: number,
  yaw: number,
  mat: T.Material,
) {
  const o = piece(root, new T.SphereGeometry(1, 22, 13), mat, p)
  o.scale.set(w * 0.5, h * 0.5, d * 0.5)
  o.rotation.y = yaw
  return o
}

// The long axis runs alongside the gated section, local Z across the river.
function tower(root: T.Group, b: Batch, index: number, base: T.Vector3, axis: T.Vector3, order: number) {
  const yaw = -Math.atan2(axis.z, axis.x)
  const at = (x: number, y: number, z = 0) => v(x, y, z).applyAxisAngle(up, yaw).add(base)
  const h = (
    {
      7: 8.4,
      8: 8,
      9: 9.5,
      21: 9.4,
      23: 8.7,
      24: 6.65,
    } as Record<number, number>
  )[index]
  if (index !== 22) {
    b.box(surfaces.formwork, at(0, -15, 1.5), 6.35, 29.7, 16.8, yaw)
    b.box(surfaces.pier, at(0, -0.67), 6.92, 1.42, 15.36, yaw)
  }
  if (nakdongTower(root, b, at, yaw, index, order)) return
  b.box(surfaces.pier, at(0, h * 0.46), 4.07, h + 0.16, 6.26, yaw)
  if (index === 7) {
    // Ipo's egg-shaped hoist houses and the wing around each of them.
    const egg = ellipsoid(root, at(0, h + 1.4), 9, 11.5, 8.68, yaw, pearl)
    egg.rotation.z = 0.14
    for (const s of [-1, 1])
      for (let i = 0; i < 9; i++) {
        const a = i / 9,
          c = (i + 1) / 9
        b.beam(
          white,
          at(20 * s * a, h - 1 + a * a * 8, -1),
          at(20 * s * c, h - 1 + c * c * 8, -1),
          3.2 * (1 - a * 0.76),
          1.52 * (1 - a * 0.72),
        )
      }
  } else if (index === 9 || index === 23) {
    b.box(pale, at(0, h - 0.67), 7.62, 2.36, 8.31, yaw)
    b.box(glass, at(0, h + 0.72), 6.74, 1.26, 8.54, yaw)
    b.box(white, at(0, h + 1.53), 7.72, 0.57, 9.38, yaw)
    // Stays and the slender mast of the sail above the navigation gate.
    const mast = index === 9 ? 10.5 : 12.6
    const mid = at(0.35, h + 1.5)
    const tip = at(1.86, h + mast, -1.08)
    b.bar(pearl, mid, tip, 0.29)
    for (const s of [-1, 1]) b.bar(rope, tip, at(0, h + 1.78, s * 4.28), 0.052)
    if (index !== 23 || order === 1 || order === 2) {
      const points: number[] = [],
        uv: number[] = [],
        faces: number[] = []
      for (let i = 0; i < 12; i++) {
        const t = i / 11
        const p = mid.clone().lerp(tip, t)
        const q = p
          .clone()
          .addScaledVector(axis, 3.5 * (1 - t) ** 0.7)
          .add(v(0, 0.93 * (1 - t), 1.31 * Math.sin(Math.PI * t)))
        points.push(...p.toArray(), ...q.toArray())
        uv.push(t, 0, t, 1)
        const j = i * 2
        if (i < 11) faces.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
      }
      surface(root, points, uv, faces, sail).castShadow = true
    }
  } else {
    b.box(iron, at(0, h - 0.46), 5.42, 1.94, 8.87, yaw)
    b.box(glass, at(0, h + 1.02), 5.36, 1.95, 8.43, yaw)
    b.box(pale, at(0, h + 2.21), 6.27, 0.57, 9.04, yaw)
    if (index === 8) {
      b.bar(head, at(0, h + 2.3), at(0, h + 4.8), 2.65)
      b.bar(white, at(0, h + 4.73), at(0, h + 5.32), 3.06)
    }
    if (index === 24) {
      for (const s of [-1, 1])
        b.beam(pearl, at(1.35 * s, h * 0.56, -2.95), at(3.8 * s, h + 3.8, -3.57), 0.83, 0.68)
    }
    if (index === 21) {
      for (let j = 0; j < 6; j++) b.box(white, at(0, 2.6 + j * 1.12), 5.06, 0.34, 7.54, yaw)
    }
  }
  // Narrow viewing panels, maintenance doors and rails provide a human scale.
  for (const s of [-1, 1]) {
    b.box(iron, at(0, 1.45, s * 3.153), 1.47, 2.63, 0.087, yaw)
    b.box(0xe1ddd1, at(0, 1.38, s * 3.211), 1.25, 2.48, 0.058, yaw)
    b.box(glass, at(0, 1.91, s * 3.247), 0.84, 0.46, 0.027, yaw)
    b.box(0xb5a477, at(0.41, 1.1, s * 3.29), 0.23, 0.048, 0.09, yaw)
    if (index !== 7)
      for (let i = -3; i <= 3; i++) b.box(iron, at(i * 0.78, h + 1.02, s * 4.247), 0.079, 2.08, 0.089, yaw)
    for (let i = 0; i < 12; i++) {
      const x = -2.91 + i * 0.53
      b.box(iron, at(x, 0.73, s * 5.31), 0.045, 1.1, 0.045, yaw)
    }
    b.box(iron, at(0, 1.25, s * 5.31), 6.21, 0.049, 0.049, yaw)
    b.box(iron, at(s * 1.7, h * 0.5, -3.18), 0.16, h, 0.13, yaw)
    b.box(pale, at(s * 2.18, 0.11), 1.77, 0.37, 11.21, yaw)
    for (const t of [-1, 1]) b.box(0x344a4c, at(1.9 * s, h - 0.47, t * 3.52), 0.38, 4.65, 0.41, yaw)
  }
}

const sail = new T.MeshStandardMaterial({ color: 0xe2dfd6, roughness: 0.65, side: T.DoubleSide })
function gates(root: T.Group, b: Batch, index: number, posts: T.Vector3[]) {
  if ([17, 18, 19, 20, 22, 23].includes(index)) {
    const anchor = new T.Group()
    anchor.name = 'landmark:' + index
    anchor.position.copy(posts[0]).lerp(posts[posts.length - 1], 0.5)
    root.add(anchor)
  }
  for (const [i, a] of posts.entries()) {
    const prev = posts[Math.max(0, i - 1)],
      next = posts[Math.min(i + 1, posts.length - 1)]
    const axis = next.clone().sub(prev).setY(0).normalize()
    tower(root, b, index, a, axis, i)
    if (!i) continue
    const edge = (y: number) => prev.clone().add(v(0, y)),
      end = (y: number) => a.clone().add(v(0, y))
    b.beam(surfaces.formwork, edge(-11.5), end(-11.5), 9.3, 11.4)
    b.beam(head, edge(-5.74), end(-5.74), 1.8, 7.3)
    for (let j = 0; j < 5; j++) b.beam(iron, edge(-2.07 - j * 1.15), end(-2.07 - j * 1.15), 2.18, 0.23)
    b.beam(surfaces.pier, edge(-1.47), end(-1.47), 3.76, 0.75)
    for (const side of [-1, 1]) {
      const offset = v(-axis.z, 0, axis.x).multiplyScalar(side * 1.72)
      b.bar(iron, prev.clone().add(offset), a.clone().add(offset), 0.07)
      for (let j = 0; j < 18; j++) {
        const pos = prev
          .clone()
          .lerp(a, j / 18)
          .add(offset)
        b.bar(rope, pos, pos.clone().add(v(0, -1.22)), 0.039)
      }
    }
  }
}

// Public route 336022341 and its west approach 1202242877. Leave the
// short east connector to Connections, which already welds it to the
// through route. Match the edge of that connector at the final bearing.
function ipoBridge(b: Batch, g: Ground, base: T.Vector3, curve: T.CatmullRomCurve3) {
  const length = curve.getLength(),
    last = curve.getPointAt(1)
  const west = v(82394.53 - base.x, g.onMesh(82394.53, 17411.27) + 0.152 - base.y, 17411.27 - base.z)
  const first = curve.getPointAt(0)
  const ramp = west.clone().sub(first).setY(0).length()
  const touch = g.onMesh(last.x + base.x, last.z + base.z) + 0.164 - base.y
  const frame = (m: number) => {
    const t = Math.min(1, Math.max(0, m / length))
    const p = m < 0 ? first.clone().lerp(west, -m / ramp) : curve.getPointAt(t)
    const a = m < 0 ? first.clone().sub(west).setY(0).normalize() : curve.getTangentAt(t)
    if (m > length - 11) p.y += ((touch - last.y) * (m - length + 11)) / 11
    const point = (side: number, y: number) => p.clone().add(v(-side * a.z, y, side * a.x))
    return { p, point }
  }
  const n = Math.ceil((length + ramp) / 3.3)
  let prev = frame(-ramp)
  for (let j = 1; j <= n; j++) {
    const m = -ramp + ((length + ramp) * j) / n
    const next = frame(m)
    const w = 3.32 - 0.67 * Math.max(0, (m - length + 14) / 14)
    b.beam(surfaces.pier, prev.point(0, -0.987), next.point(0, -0.987), w * 1.834, 1.423)
    b.beam(0xb7afa5, prev.point(0, -0.163), next.point(0, -0.163), w * 2, 0.309)
    if ((j % 12 === 0 && m < length - 9.7) || j === 2) {
      const pier = next.point(0, -1.27)
      b.bar(surfaces.pier, next.point(0, -21.84), pier, 2.255)
      b.beam(surfaces.pier, next.point(-2.784, -1.622), next.point(2.784, -1.622), 2.162, 0.646)
      for (const s of [-1, 1])
        b.beam(0xb9b9b3, next.point(0, -4.423), next.point(2.45 * s, -1.589), 1.932, 0.824)
    }
    for (const side of [-1, 1]) {
      const x = side * (w - 0.167)
      b.beam(white, prev.point(x, -0.046), next.point(x, -0.046), 0.257, 0.3)
      const u = next.p.x + base.x - 83055.75,
        t = next.p.z + base.z - 17239.92
      const link = u * 0.89 - t * 0.456
      if (side < 0 && Math.abs(link - 0.953) < 4.135 && Math.abs(u) < 18) continue
      const high = next.point(x, 1.261)
      b.bar(pearl, next.point(x, 0.104), high, 0.092, true)
      b.bar(pearl, prev.point(x, 1.221), next.point(x, 1.221), 0.068)
      b.bar(pearl, prev.point(x, 0.489), next.point(x, 0.489), 0.052)
      if (m > length - 135) {
        for (const y of [0.251, 0.731, 0.974]) b.bar(pearl, prev.point(x, y), next.point(x, y), 0.039)
      }
    }
    prev = next
  }
}

// The footway and dam crest are separate ways in OSM. Distances are
// measured along the footway. See the polygon IDs on the sources page.
function riverDeck(b: Batch, curve: T.CatmullRomCurve3, index: number) {
  const length = curve.getLength(),
    count = Math.ceil(length / 8.38)
  const at = (i: number) => {
    const p = curve.getPointAt(i / count)
    const a = curve.getTangentAt(i / count)
    return (side: number, y: number) => p.clone().add(v(-a.z * side, y, a.x * side))
  }
  const truss = index === 22,
    arc = index === 20
  const guard = arc ? 0xd38450 : truss ? 0xf2eee3 : 0x627c94
  let from = at(0)
  for (let j = 1; j <= count; j++) {
    const to = at(j)
    b.beam(
      surfaces.pier,
      from(0, truss ? -1.711 : -1.13),
      to(0, truss ? -1.711 : -1.13),
      truss ? 5.941 : 7.12,
      truss ? 2.588 : 1.49,
    )
    b.beam(arc ? 0xb6ab9c : 0xa0a5a0, from(0, -0.22), to(0, -0.22), 7.32, 0.392)
    if (j % 5 === 3) {
      b.bar(surfaces.pier, to(0, -21), to(0, -1.3), truss ? 1.638 : 2.21)
      if (truss) for (const s of [-1, 1]) b.beam(surfaces.pier, to(0, -6.83), to(2.53 * s, -2.67), 2.8, 1.37)
    }
    for (const s of [-1, 1]) {
      const r = 3.433 * s
      b.beam(pale, from(r, 0.054), to(r, 0.054), 0.311, 0.162)
      b.beam(guard, from(r, 1.293), to(r, 1.293), 0.124, 0.115)
      for (const y of arc ? [0.28, 0.48, 0.68, 0.88, 1.08] : [0.39, 0.735, 0.989]) {
        const x = r + (arc ? 0.143 * s * Math.sin((y - 0.113) * 2.6) : 0)
        b.beam(pearl, from(x, y), to(x, y), 0.039, 0.039)
      }
      const a = (t: number, x: number, y: number) => from(x, y).lerp(to(x, y), t)
      for (let k = 0; k < 4; k++) {
        if (arc) {
          const mid = a(k / 4, r + 0.157 * s, 0.702)
          b.bar(iron, a(k / 4, r, 0.106), mid, 0.103, true)
          b.bar(iron, mid, a(k / 4, r, 1.303), 0.103, true)
        } else b.bar(iron, a(k / 4, r, 0.101), a(k / 4, r, 1.309), 0.082, true)
      }
      if (truss) {
        const x = 3.048 * s
        b.beam(iron, from(x, -2.812), to(x, -2.812), 0.421, 0.272)
        for (let k = 0; k < 4; k++) {
          const u = k % 2 ? -0.372 : -2.797,
            w = k % 2 ? -2.797 : -0.372
          b.beam(0xd09f4b, a(k / 4, x, u), a((k + 1) / 4, x, w), 0.32, 0.306)
        }
      }
    }
    if (arc) b.beam(0xebe3ce, from(0, -0.015), from(0, -0.015).lerp(to(0, -0.015), 0.656), 0.144, 0.029)
    from = to
  }
}

export function barrages(root: T.Group, b: Batch, g: Ground) {
  if (g.route.excursion) return
  const track = g.route,
    m = g.centre,
    base = root.position
  for (const [index, distances, x] of parallel) {
    if (Math.abs(track.stations[index].at - m) > 1820) continue
    const posts = distances.map((d) => track.frame(d).offset(x).sub(base))
    gates(root, b, index, posts)
    for (const d of distances) {
      const f = track.frame(d)
      b.beam(surfaces.pier, f.offset(0.57 * x, -0.63).sub(base), f.offset(x, -0.63).sub(base), 3.82, 1.13)
    }
    const first = distances[0] - 55,
      last = distances[distances.length - 1] + 65
    for (let d = first; d < last; d += 21) {
      const f = track.frame(d)
      const at = (x: number, y: number) => f.offset(x, y).sub(base)
      const side = -Math.sign(x),
        r = track.half(d) + 0.57
      b.bar(iron, at(side * r, -0.1), at(side * r, 6.05), 0.087)
      b.bar(pale, at(side * r, 5.91), at(side * (r - 1.23), 6.31), 0.058)
      b.box(bridgeLamp, at(side * (r - 1.29), 6.28), 0.99, 0.11, 0.38, f.yaw)
      if (index === 17) {
        for (const z of [-0.34, 0.34]) {
          const center = f.offset(side * r, 5, z).sub(base)
          const wheel = piece(root, new T.TorusGeometry(0.287, 0.043, 5, 21), head, center)
          wheel.rotation.y = f.yaw + Math.PI / 2
        }
      }
    }
    if (index === 21) {
      const f = track.frame(405395.454)
      const p = (x: number, y: number, z: number) => f.offset(x, y, z).sub(base)
      b.bar(surfaces.pier, p(-16, -18, 0), p(-16, 0.1, 0), 12.1)
      b.beam(surfaces.formwork, p(-3, -0.4, 0), p(-16, -0.4, 0), 8.48, 0.83)
      b.bar(head, p(-16, 0.04, 0), p(-16, 8.82, 0), 2.55)
      for (let j = 0; j < 12; j++) {
        const q = p(-11 + j * 0.27, 11 + j * 0.93, -11 + j * 0.97)
        b.bar(white, p(-17.5, 0.1, -12 + j * 1.98), q, 0.096)
        b.bar(pale, q, p(-24, 0.05, 5 + j * 0.64), 0.124)
      }
      ellipsoid(root, p(-16, 9, 0), 8.4, 4.3, 8.7, 0, glass)
    }
  }
  for (const [index, points, distances, offset] of independent) {
    if (Math.abs(track.stations[index].at - m) > 1320) continue
    const level = track.elevation(track.stations[index].at) - base.y
    const curve = new T.CatmullRomCurve3(points.map(([x, z]) => v(x - base.x, level, z - base.z)))
    const length = curve.getLength()
    const at = (s: number, y = 0) => {
      const t = Math.min(1, s / length)
      const p = curve.getPointAt(t)
      p.y += y
      return p
    }
    if (index === 7) ipoBridge(b, g, base, curve)
    else riverDeck(b, curve, index)
    const posts = distances.map((d) => {
      const t = curve.getTangentAt(d / length)
      const q = at(d).add(v(-t.z * offset, 0, t.x * offset))
      b.beam(surfaces.pier, at(d, -0.657), q.clone().add(v(0, -0.657)), 4.6, 1.106)
      return q
    })
    if (index === 22) {
      const locations = [
        [162183, 202113],
        [162154, 202153],
        [162115, 202207],
        [162089, 202245],
        [162050, 202300],
        [162023, 202339],
      ]
      for (const [x, z] of locations) posts.push(v(x - base.x, level, z - base.z))
    }
    gates(root, b, index, posts)
  }
}
