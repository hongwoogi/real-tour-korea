import * as T from 'three'
import { solid, surfaces } from './assets'
import { compact } from './budget'
import { piece, surface, v } from './geometry'
import { type CenterKit, steel, tau } from './center-kit'

// Gangjeong's staffed desk is in The ARC, separate from the wayside box.
// The edge samples are metres from the centre of OSM way 609715811.
// The museum aerials show a sloping shell with a recessed observation
// deck. The cushions are curved facets of one mesh, with shared seam UVs.
const rim = [
  [2, -35],
  [10, -25],
  [16, -12],
  [17, -2],
  [16, 7],
  [10, 22],
  [1, 32],
  [-7, 35],
  [-13, 30],
  [-14, 21],
  [-15, 7],
  [-15, -6],
  [-13, -20],
  [-9, -31],
  [-3, -36],
]
const arcGlass = solid(0x405965, 0.318, 0.421)
const white = 0xe8ebe9
const dark = 0x57656a
const foil = new T.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.472,
  metalness: 0.237,
  side: T.DoubleSide,
})
const roof = solid(0xe9ecef, 0.53, 0.081)
roof.side = T.DoubleSide

function grid(
  root: T.Group,
  rows: number,
  cols: number,
  mat: T.Material,
  vertex: (i: number, j: number) => T.Vector3,
  color?: (i: number, j: number) => number,
) {
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    rgb: number[] = []
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const a = xyz.length / 3,
        pos = vertex(i, j)
      xyz.push(pos.x, pos.y, pos.z)
      if (color) {
        const c = color(i, j)
        rgb.push(c * 0.823, c * 0.91, c)
      }
      uv.push(pos.x / 3.211, pos.z / 3.211)
      if (i && j) indices.push(a - cols - 2, a - cols - 1, a - 1, a - 1, a - cols - 1, a)
    }
  }
  const mesh = surface(root, xyz, uv, indices, mat, color ? rgb : undefined)
  mesh.castShadow = true
  return mesh
}

export function arcMuseum(k: CenterKit) {
  const { b, d, group } = k
  const edge = new T.CatmullRomCurve3(
    rim.map(([x, z]) => v(x, 0, z)),
    true,
  )
  const step = compact ? 2 : 4,
    cols = 56 * step,
    rows = 11 * step
  const length = edge.getLength()
  const outline = Array.from({ length: cols + 1 }, (_, i) => edge.getPointAt(i / cols))
  const eave = (pt: T.Vector3) => {
    const u = pt.z / 35
    return 15.79 + 7.114 * u * u - 2.218 * u + pt.x * 0.157
  }
  const point = (p: T.Vector3, t: number, extra = 0) => {
    const scale = 0.347 + (0.653 * Math.sin(t * 1.153)) / Math.sin(1.153) + extra
    const y = 1.013 + (eave(p) - 1.013) * (0.253 * t + 0.747 * t ** 1.754)
    return v(p.x * scale, y, p.z * scale)
  }
  const cell = (n: number) => Math.sin((Math.PI * (n % step)) / step)
  grid(
    group,
    rows,
    cols,
    foil,
    (i, j) => {
      const pad = cell(i) * cell(j)
      const p = point(outline[i], j / rows, pad * 0.007)
      p.y -= pad * 0.121
      return p
    },
    (i, j) => {
      const material = 0.612 + 0.041 * Math.sin(Math.floor(i / step) * 167.516 + Math.floor(j / step) * 1.723)
      const seam = i % step === 0 || j % step === 0
      return material * (seam ? 0.653 : 1) * (0.669 + (0.331 * j) / rows)
    },
  ).name = '디아크 곡면 외피'
  const divide = (i: number) => v(outline[i].x, eave(outline[i]), outline[i].z)
  const inset = (i: number) =>
    v(outline[i].x * 0.679 + 0.62, 16.386 + outline[i].z * 0.027, outline[i].z * 0.591 + 6.352)
  grid(group, 7, cols, roof, (i, j) => {
    const t = j / 7
    return divide(i)
      .lerp(inset(i), t)
      .add(v(0, 1.297 * Math.sin(t * Math.PI)))
  }).name = '디아크 상부 채광구'
  grid(group, 1, cols, arcGlass, (i, j) => inset(i).setY(j ? inset(i).y : 15.013))
  const deckPts = [0, 15.611, 6.352],
    faces: number[] = []
  for (let i = 0; i < cols; i++) {
    const q = inset(i)
    deckPts.push(q.x, 15.592, q.z)
    faces.push(0, ((i + 1) % cols) + 1, i + 1)
    if (i % step === 0) {
      const a = divide(i),
        c = divide(i + step)
      b.bar(white, a, c, 0.324)
      d.bar(dark, a.clone().add(v(0, -0.481)), c.clone().add(v(0, -0.481)), 0.14)
      const u = inset(i),
        w = inset(i + step)
      d.bar(steel, u, w, 0.084)
      d.bar(steel, u, u.clone().setY(15.59), 0.042)
      if (!compact) d.bar(0xa4b3bb, a.clone().add(v(0, -0.15)), c.clone().add(v(0, -0.15)), length / 3771)
    }
  }
  surface(group, deckPts, [], faces, solid(0x667e88, 0.288, 0.335))
  b.box(0xc7c6c5, v(0, 15.71, 1.658), 11.312, 0.529, 16.327)
  b.box(arcGlass, v(0, 16.062, -4.63), 8.464, 0.268, 8.425)
  for (let i = 0; i < 8; i++) d.box(steel, v(-3.71 + i * 1.054, 16.196, -4.63), 0.059, 0.054, 8.6)
  // The dark base and a south-facing entry with a shaded portico.
  const collar = piece(group, new T.CylinderGeometry(1.13, 0.847, 2.937, 44), arcGlass, v(0, 0.885, -1.566))
  collar.scale.set(7.883, 1, 16.18)
  b.box(0x626565, v(0, 1.068, 0), 11.441, 4.402, 24.432)
  b.box(0x767775, v(0, 0.704, 15.921), 15.976, 3.771, 8.681)
  b.box(0xada8a1, v(0, 2.52, 19.586), 16.561, 0.978, 4.32)
  k.signs.label('강문화관  디아크', '#fcfdf1', '#797975', 486, 94)(v(0, 2.529, 21.76), 5.301, 0.898)
  for (let j = 0; j < 6; j++) {
    const x = -4.298 + j * 1.719
    b.box(arcGlass, v(x, 0.842, 20.337), 1.692, 2.527, 0.193)
    d.box(steel, v(x - 0.852, 0.842, 20.478), 0.067, 2.538, 0.092)
  }

  // Elliptic promenade and forecourt. The outside of each path samples
  // live terrain so it follows the bank at both scenery resolutions.
  const loop = (angle: number, t: number, y: number) => {
    const x = 2.63 * t + 51.43 * t * Math.cos(angle - 0.317) + 6.87 * t * Math.sin(angle - 0.317)
    const z = -3.31 * t + 68.39 * t * Math.sin(angle - 0.317)
    return v(x, k.bed(x, z) + y, z)
  }
  const walk = (start: number, end: number, finish: T.Material) => {
    const path = grid(group, 4, 76, finish, (i, j) =>
      loop((tau * i) / 76, start + ((end - start) * j) / 4, 0.126),
    )
    path.castShadow = false
    for (let i = 0; i < 76; i++) {
      const p = loop((tau * i) / 76, end, 0.12),
        q = loop((tau * (i + 1)) / 76, end, 0.12)
      b.beam(0xb2b3a4, p, q, 0.157, 0.125)
    }
  }
  walk(0.744, 0.85, surfaces.pavers)
  walk(1.032, 1.148, surfaces.walk)
  const water = solid(0x42545a, 0.147, 0.276)
  piece(group, new T.CylinderGeometry(1, 1, 0.294, 64), water, v(0, -0.451, -2.171)).scale.set(
    22.766,
    1,
    34.79,
  )
  const plaza = (a: number, f: number) =>
    v(22.995 * f * Math.cos(a), -0.325, 35.019 * f * Math.sin(a) - 2.171)
  grid(group, 2, 64, surfaces.pier, (i, j) => plaza((i * tau) / 64, 0.98 + j * 0.055))
  for (let i = 0; i < 64; i++) {
    const a = (i * tau) / 64,
      c = ((i + 1) * tau) / 64,
      p = plaza(a, 1.077),
      q = plaza(c, 1.077)
    b.beam(0x969c94, p.clone().add(v(0, -0.974)), q.clone().add(v(0, -0.974)), 0.649, 1.983)
    if (i % 2) {
      const z = plaza(a, 0.915)
      d.bar(0xbcb9a9, z, z.clone().add(v(0, 0.111)), 0.126)
    }
  }
  k.floor(surfaces.pier, 0, 33.183, 14.82, 28.334, -0.233, 2.817)
  for (const side of [-1, 1]) {
    b.box(surfaces.formwork, v(side * 7.417, -0.151, 33.197), 0.344, 0.843, 28.47)
    b.bar(steel, v(side * 7.442, 0.878, 20.181), v(side * 7.442, 0.878, 47.351), 0.066)
    for (let j = 0; j < 18; j++)
      d.bar(
        steel,
        v(side * 7.442, 0.118, 20.181 + j * 1.591),
        v(side * 7.442, 0.878, 20.181 + j * 1.591),
        0.034,
      )
  }
  for (let i = 0; i < 30; i++) {
    const a = (tau * i) / 30
    if (Math.abs(Math.cos(a)) < 0.201) continue
    const p = loop(a, 0.942, -0.074)
    b.model(
      i % 3 === 1 ? 'sugar-maple2' : 'pruned-garden-pine1',
      p,
      3.54 + 0.694 * Math.sin(i * 2.561),
      i * 2.381,
      0xb6cd89,
      true,
      0.84,
    )
  }
  k.clear(0, 0, 87, 113)
}
