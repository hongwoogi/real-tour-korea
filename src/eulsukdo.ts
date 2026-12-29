import { buildingMaterial } from './construction'
import * as T from 'three'
import { Batch, piece, surface, v } from './geometry'
import { random } from './route'
import { surfaces, solid } from './assets'
import type { Building } from './atlas'
import type { Ground } from './terrain'

type Sign = (key: string, label: string, paper: string, ink: string, size?: number) => T.Material
type Place = (x: number, y: number, z: number) => T.Vector3
const trim = 0xd1cfc6
const sill = 0x394846
const screen = solid(0x1e6775, 0.22, 0.48)
const mirror = solid(0x568f90, 0.17, 0.6)
const enamel = solid(0xd7dbd8, 0.31, 0.21)
const roof = solid(0x787973, 0.86)
const brick = buildingMaterial(-1)
const jade = solid(0x295959, 0.5, 0.21)

// The original shell uses half-metre vertices. Positions below are in a
// local east/south frame with its origin 211000,271000 m from Jeongseojin.
function shells(ground: Ground) {
  const found = new Map<number, Building>()
  for (const tile of ground.route.atlas.local) {
    if (tile.x !== 51 * 4096 || tile.z !== 66 * 4096) continue
    for (const b of tile.buildings) {
      const x = b[0][0] * 0.5 - 211000,
        z = b[0][1] * 0.5 - 271000
      if (x < 65 || x > 209 || z < -25 || z > 112) continue
      const p = b[0],
        bbox = new T.Box2()
      for (let j = 0; j < p.length; j += 2)
        bbox.expandByPoint(new T.Vector2(p[j] * 0.5 - 211000, p[j + 1] * 0.5 - 271000))
      const c = bbox.getCenter(new T.Vector2())
      for (const [a, d] of [
        [98, 79],
        [183, 14],
        [180, 69],
      ])
        if (Math.hypot(a - c.x, d - c.y) < 5) found.set(a, b)
    }
  }
  return found
}
function outline(record: Building) {
  const ring: T.Vector2[] = []
  for (let j = 0; j < record[0].length; j += 2)
    ring.push(new T.Vector2(record[0][j] * 0.5 - 211000, record[0][j + 1] * 0.5 - 271000))
  if (!T.ShapeUtils.isClockWise(ring)) ring.reverse()
  return ring
}
function top(root: T.Group, p: Place, path: T.Vector2[], h: number, name: string) {
  const pts = path.flatMap((a) => p(a.x, h, a.y).toArray())
  const faces = T.ShapeUtils.triangulateShape(path, []).flatMap(([i, j, k]) => [i, k, j])
  const cap = surface(root, pts, [], faces, roof)
  cap.name = name
  cap.castShadow = true
}
function label(
  root: T.Group,
  material: T.Material,
  p: T.Vector3,
  width: number,
  height: number,
  yaw: number,
) {
  const mesh = piece(root, new T.PlaneGeometry(width, height), material, p)
  mesh.rotation.y = yaw
  mesh.castShadow = false
}

// The two heights and storeys come from the building register. Entrances,
// pane spacing, colour, trim and internal divisions are inferred from views.
function gallery(root: T.Group, b: Batch, p: Place, record: Building, glass: T.Material, sign: Sign) {
  const path = outline(record)
  const h = record[3] === 4 ? record[1] * 0.1 : 10.5
  top(root, p, path, h - 0.2, '낙동강물문화관')
  const rng = random(31051)
  const vertices: number[] = [],
    uv: number[] = [],
    ids: number[] = []
  for (let j = 0; j < path.length; j++) {
    const a = path[j],
      d = path[(j + 1) % path.length],
      len = a.distanceTo(d)
    const along = d.clone().sub(a).normalize()
    const at = (s: number, y: number, offset = 0) =>
      p(a.x + along.x * s - along.y * offset, y, a.y + along.y * s + along.x * offset)
    const yaw = Math.atan2(-along.y, along.x)
    const n = Math.max(1, Math.round(len / 1.85))
    // A continuous band of darker glazing below pale ceramic-frit panels.
    const start = vertices.length / 3
    vertices.push(
      ...at(0, 0.48).toArray(),
      ...at(len, 0.48).toArray(),
      ...at(len, h - 0.11).toArray(),
      ...at(0, h - 0.11).toArray(),
    )
    uv.push(0, 0, n / 16, 0, n / 16, 3 / 16, 0, 3 / 16)
    ids.push(start, start + 1, start + 2, start, start + 2, start + 3)
    b.beam(surfaces.pier, at(0, -0.42), at(len, -0.42), 0.3, 1.84)
    b.beam(sill, at(0, h - 0.055), at(len, h - 0.055), 0.27, 0.11)
    b.beam(0xb4c9c5, at(0, 0.56), at(len, 0.56), 0.21, 0.14)
    for (let i = 0; i < n; i++) {
      const s = (i * len) / n
      b.box(0x3d5856, at(s, (h + 0.4) * 0.5, 0.066), 0.064, h - 0.45, 0.12, yaw, true)
      b.box(
        rng() < 0.33 ? mirror : enamel,
        at(s + (len / n) * 0.5, h - 1.55, 0.024),
        len / n - 0.069,
        2.81,
        0.039,
        yaw,
      )
      if (i % 3 === 1) b.box(screen, at(s + (len / n) * 0.5, 5.69, 0.022), len / n - 0.066, 2.85, 0.036, yaw)
    }
    for (const y of [4.19, h - 3.04]) b.beam(0x40574f, at(0, y, 0.078), at(len, y, 0.078), 0.073, 0.059)
    if (a.x >= 120 && d.x >= 114 && along.y < -0.45) {
      const c = len * 0.5
      for (let i = 0; i < 4; i++) {
        const t = (i + 1) * 0.147
        b.box(surfaces.timber, at(c, t - 0.32, 1.21 + i * -0.21), len + 1.18, 0.64, 3.1 - i * 0.43, yaw)
        b.box(0x5c4641, at(c, t - 0.086, 2.79 - i * 0.425), len + 1.22, 0.083, 0.047, yaw)
      }
      for (const side of [-1, 1]) {
        b.box(screen, at(c + side * 1.05, 2.21, 0.17), 2.06, 3.26, 0.12, yaw)
        for (const edge of [-1, 1])
          b.box(trim, at(c + side * 1.05 + edge * 0.99, 2.22, 0.289), 0.102, 3.29, 0.085, yaw, true)
        b.box(trim, at(c + side * 0.27, 1.96, 0.31), 0.036, 1.02, 0.053, yaw, true)
      }
      b.box(0xe6e7dd, at(c, 4.16, 0.45), 5.67, 0.86, 0.73, yaw)
      label(
        root,
        sign('eulsuk-hall', '낙동강문화관', '#e6e7dd', '#12699c', 121),
        at(c, 4.16, 0.825),
        5.44,
        0.81,
        yaw,
      )
    }
  }
  surface(root, vertices, uv, ids, glass).castShadow = true
}
function observatory(root: T.Group, b: Batch, p: Place, record: Building, sign: Sign) {
  const ring = outline(record)
  const height = record[3] === 4 ? record[1] * 0.1 : 15.9
  top(root, p, ring, height - 2.3, '낙동강하구둑 전망대 A동')
  for (let j = 0; j < ring.length; j++) {
    const a = ring[j],
      d = ring[(j + 1) % ring.length]
    const band = (lo: number, hi: number, thick: number, mat: T.Material | number) => {
      const y = (lo + hi) * 0.5
      b.beam(mat, p(a.x, y, a.y), p(d.x, y, d.y), thick, hi - lo)
    }
    band(-3, 0.81, 0.55, surfaces.pier)
    band(0.81, 3.98, 0.16, enamel)
    band(3.98, 5.2, 0.24, mirror)
    band(5.2, 6.85, 0.28, enamel)
    band(6.85, 9.83, 0.12, screen)
    band(9.83, 10.61, 0.4, enamel)
    band(10.61, height - 3.27, 0.17, mirror)
    band(height - 3.27, height - 2.15, 0.32, enamel)
    const n = Math.max(1, Math.round(a.distanceTo(d) / 1.42))
    for (let i = 0; i < n; i++) {
      const q = a.clone().lerp(d, i / n)
      b.detailBox(0xbbc7c9, p(q.x, 8.35, q.y), 0.076, 3, 0.076, 0, 142)
    }
  }
  // Circular observation floor facing the plaza, with a shaded terrace below.
  const x = 177.6,
    z = 23.2
  const disk = (y: number, r: number, h: number, mat: T.Material) => {
    piece(root, new T.CylinderGeometry(r, r, h, 44), mat, p(x, y, z))
  }
  disk(height - 0.2, 10.26, 0.4, enamel)
  disk(height - 0.56, 9.12, 0.37, roof)
  disk(height - 2.74, 8.73, 4.18, mirror)
  disk(height - 4.96, 9.3, 0.73, enamel)
  disk(height - 5.5, 9.07, 0.44, roof)
  disk(height - 6.2, 8.94, 1.1, enamel)
  for (let j = 0; j < 38; j++) {
    const angle = (j * Math.PI) / 19,
      a = Math.cos(angle),
      d = Math.sin(angle)
    b.box(trim, p(x + 8.74 * a, height - 2.7, z + 8.74 * d), 0.097, 4.21, 0.094)
    if (j % 2 === 0)
      b.bar(
        trim,
        p(x + 8.88 * a, height - 0.72, z + 8.88 * d),
        p(x + 9.51 * a, height - 0.35, z + 9.51 * d),
        0.038,
      )
  }
  const yaw = -0.47,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const at = (u: number, y: number, t: number) => p(x + u * c + t * s, y, z - u * s + t * c)
  for (const i of [-5.6, 0, 5.6]) b.bar(0xdadeda, at(i, 0.42, 7.8), at(i, height - 6, 7.8), 0.297)
  b.box(screen, at(0, 5.71, 4.3), 12.14, 10.42, 5.31, yaw)
  for (let i = 0; i < 6; i++)
    b.box(surfaces.pier, at(0.4, 0.13 + i * 0.14, 10.01 - i * 0.41), 19, 0.38, 4.6, yaw)
  b.box(0x214e84, at(0.23, 4.4, 8.58), 17.56, 0.84, 4.69, yaw)
  label(
    root,
    sign('eulsuk-obs', '낙동강하굿둑 전망대', '#204d80', '#fafbf4', 107),
    at(0.3, 4.4, 10.94),
    5.18,
    0.78,
    yaw,
  )
  for (let j = -2; j <= 2; j++) {
    b.box(0xe1dfdd, at(j * 1.92, 2.44, 7.12), 0.087, 3.2, 0.14, yaw, true)
    b.box(0x567372, at(j * 1.92, 8.33, 7.12), 0.058, 4.2, 0.11, yaw, true)
  }
  // Tall glass stairwell, horizontal louvres and an entrance under the canopy.
  for (let j = -2; j <= 2; j++) {
    b.box(j ? 0x1a4248 : 0x112e39, at(j * 1.42, 2.34, 10.165), 1.39, 3.34, 0.151, yaw, true)
    b.box(trim, at(j * 1.42 - 0.69, 2.26, 10.26), 0.084, 3.54, 0.121, yaw, true)
  }
  for (const side of [-1, 1]) {
    b.box(0xdbe1dc, at(6.12 * side, 2.37, 10.51), 0.41, 3.45, 0.47, yaw)
    b.box(0xe4e4da, at(0.52 * side, 2.41, 10.42), 0.065, 1.27, 0.073, yaw, true)
  }
  b.box(screen, at(-9.13, 7.39, 3.56), 2.95, 15.43, 3.34, yaw)
  for (let i = 0; i < 10; i++)
    b.box(0x3e6b6e, at(-9.13, 0.95 + i * 1.47, 5.29), 3.09, 0.105, 0.153, yaw, true)
  for (const s of [-1, 1]) b.box(trim, at(-9.13 + s * 1.52, 7.38, 5.28), 0.11, 15.48, 0.121, yaw, true)
  b.box(enamel, at(-9.13, 15.307, 3.48), 3.73, 0.34, 4.95, yaw)
  for (let j = 0; j < 7; j++) {
    const a = at(-11.37, 0.236, 11.43 - j * 0.34),
      d = at(11.37, 0.236, 11.43 - j * 0.34)
    a.y += j * 0.126
    d.y = a.y
    b.beam(surfaces.concrete, a, d, 0.355, 0.184)
  }
  for (const u of [-8.5, 8.5]) {
    for (let j = 0; j <= 3; j++)
      b.bar(trim, at(u, 0.13 + j * 0.25, 12.06 - j * 0.82), at(u, 1.15 + j * 0.25, 12.06 - j * 0.82), 0.037)
    b.bar(trim, at(u, 1.15, 12.06), at(u, 1.9, 9.6), 0.05)
  }
}
function pavilion(root: T.Group, b: Batch, p: Place, sign: Sign) {
  // The red brick public facilities building on the east side of the park.
  const yaw = -1.764,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const at = (u: number, y: number, w: number) => p(180.5 + u * c + w * s, y, 69.25 - u * s + w * c)
  const xyz: number[] = [],
    wall: number[] = [],
    colors: number[] = [],
    ids: number[] = []
  const tint = new T.Color(0xac674a)
  const corners = [
    [12, 5.3],
    [-12, 5.3],
    [-12, -5.3],
    [12, -5.3],
  ]
  for (let k = 0; k < 4; k++) {
    const [x, z] = corners[k],
      [u, v] = corners[(k + 1) % 4]
    const i = xyz.length / 3,
      len = Math.hypot(x - u, z - v)
    for (const [a, w, h, d] of [
      [x, z, -1, 0],
      [u, v, -1, len],
      [u, v, 3.66, len],
      [x, z, 3.66, 0],
    ]) {
      xyz.push(...at(a, h, w).toArray())
      colors.push(...tint.toArray())
      wall.push(d * 32, h * 32, 0, 128)
    }
    ids.push(i, i + 2, i + 1, i, i + 3, i + 2)
  }
  const walls = surface(root, xyz, [], ids, brick, colors)
  walls.geometry.setAttribute('shell', new T.Float32BufferAttribute(wall, 4))
  walls.castShadow = true
  b.box(surfaces.pier, at(0, 0.12, 0), 24.32, 1.01, 10.93, yaw)
  b.box(0xf3f0df, at(0, 3.65, 0), 25, 0.41, 11.6, yaw)
  for (let i = 0; i < 6; i++) {
    const u = (i - 2.5) * 3.81
    b.box(0xe0decf, at(u, 2.06, 5.33), 1.05, 2.54, 0.18, yaw)
    b.box(0x64878a, at(u, 2.06, 5.46), 0.81, 2.44, 0.105, yaw)
    for (let j = 0; j < 9; j++) b.box(0xc1cbbe, at(u, 1.1 + 0.242 * j, 5.53), 0.83, 0.028, 0.029, yaw)
  }
  for (const u of [-11.25, -4.05, 4.05, 11.25]) b.box(0x8d412e, at(u, 2.1, 5.53), 0.63, 3, 0.75, yaw)
  for (let j = 0; j < 5; j++)
    b.box(surfaces.concrete, at(0, 0.12 * j, 6.42 - j * 0.31), 7.26, 0.26, 2.41, yaw)
  b.box(sill, at(0, 1.88, 5.38), 2.55, 2.52, 0.36, yaw)
  label(
    root,
    sign('terminal-facilities', '화장실', '#eeece3', '#1c4771', 118),
    at(0, 3.31, 5.67),
    2.63,
    0.48,
    yaw,
  )
  for (const side of [-1, 1]) {
    for (let j = 0; j < 6; j++) {
      const u = j + 0.5,
        w = side * u * 1.06
      const pitch = (i: number) => 6.47 - i * 0.637 + i * i * 0.0321
      b.beam(
        jade,
        at(0, pitch(j), side * j * 1.06),
        at(0, pitch(j + 1), side * (j + 1) * 1.06),
        22.1 + u * 0.72,
        0.31,
      )
      b.box(0x34716c, at(0, pitch(j + 0.96), w + side * 0.5), 22.54 + u * 0.72, 0.19, 0.32, yaw)
    }
  }
  for (const k of [-1, 1]) {
    const x = 11.86 * k
    for (let i = 0; i < 6; i++) {
      const dx = (5.5 - i) * 0.86
      b.box(0x225354, at(x, 3.91 + i * 0.386, 0), 2.41, 0.472, dx * 2, yaw)
    }
    for (let j = -1; j <= 1; j++) {
      b.box(0xede6dc, at(k * 11.966, 2.44, j * 1.88), 0.267, 0.97, 1.83, yaw)
      b.box(sill, at(k * 12.113, 2.44, j * 1.88), 0.13, 0.8, 1.685, yaw)
      b.box(0xd0d2ca, at(k * 12.189, 2.44, j * 1.88), 0.109, 0.8, 0.07, yaw)
    }
    for (let j = 0; j < 3; j++) b.box(0xe0dfd2, at(k * 12.08, 3.49 - j * 0.139, 0), 0.24, 0.086, 10.79, yaw)
    for (let j = -35; j <= 35; j++)
      b.bar(0x345d59, at(j * 0.346, 3.86, k * 6.14), at(j * 0.346, 3.918, k * 6.53), 0.095)
  }
  b.box(jade, at(0, 5.29, 0), 24.06, 1.51, 3.2, yaw)
  b.box(0x366568, at(0, 6.6, 0), 22.4, 0.29, 0.46, yaw)
}

function forecourt(root: T.Group, b: Batch, ground: Ground, p: Place, sign: Sign) {
  const rng = random(44171)
  const origin = root.position
  const groundAt = (x: number, z: number) =>
    v(211000 + x, ground.onMesh(211000 + x, 271000 + z), 271000 + z).sub(origin)

  // Covered bicycle rest area beside the gallery. Reuse the same metal
  // members as the building and orient its opening toward the stream.
  const yaw = 1.414,
    c = Math.cos(yaw),
    s = Math.sin(yaw)
  const seat = (u: number, y: number, w: number) => p(124.25 + u * c + w * s, y, 87.3 - u * s + w * c)
  b.box(surfaces.slab, seat(0, -0.092, 0), 9.41, 0.36, 3.46, yaw)
  for (let j = -2; j <= 2; j++) {
    const u = j * 2.19
    b.bar(trim, seat(u, 0.037, -1.25), seat(u, 2.23, -1.25), 0.059)
    b.bar(trim, seat(u, 2.23, -1.25), seat(u, 2.77, -0.86), 0.059)
    b.bar(trim, seat(u, 2.77, -0.86), seat(u, 2.77, 1.45), 0.057)
    if (j % 2 === 0) {
      b.bar(trim, seat(u, 0.091, 1.33), seat(u, 2.7, 1.33), 0.073)
      b.box(sill, seat(u, 0.16, 1.33), 0.28, 0.214, 0.28, yaw)
    }
    if (j !== 2) b.model('park-bench1', seat(u + 1.08, 0.077, -0.54), 0.89, yaw, 0xded6c8, true)
  }
  b.box(0xdde1d9, seat(0, 2.84, 0.21), 8.96, 0.103, 2.78, yaw)
  b.box(0x125680, seat(0, 2.795, 1.63), 9.05, 0.224, 0.092, yaw)
  b.box(0x3c7b8c, seat(0, 1.402, -1.28), 8.82, 1.961, 0.063, yaw, true)
  label(
    root,
    sign('end-rest', '자전거 쉼터', '#114573', '#ffffff', 108),
    seat(0, 3.198, 1.62),
    3.64,
    0.721,
    yaw,
  )
  for (let i = 0; i < 3; i++) {
    const u = 3.47 - i * 1.74
    b.model(
      'road-bicycle2',
      seat(u, 0.078, 2.21),
      1.12,
      yaw + 0.91 + rng() * 0.23,
      0xe5e1db,
      true,
      1,
      0.09,
      108,
    )
    for (const t of [-0.327, 0.327]) b.bar(0x9eaaab, seat(u, 0.03, 2.39 + t), seat(u, 0.85, 2.39 + t), 0.035)
    b.bar(0x9eaaab, seat(u, 0.85, 2.063), seat(u, 0.85, 2.717), 0.035)
  }
  // A curved green hood above the equipment at the MOIS pump point.
  for (const dx of [-0.75, 0.75]) {
    b.bar(trim, p(128.6 + dx, -0.16, 57.3), p(128.6 + dx, 1.82, 57.3), 0.037)
    b.bar(trim, p(128.6 + dx, 1.82, 57.3), p(128.6 + dx, 2.22, 57.71), 0.037)
    b.bar(trim, p(128.6 + dx, 2.22, 57.71), p(128.6 + dx, 2.22, 58.83), 0.037)
  }
  b.box(0x167043, p(128.6, 0.96, 57.28), 1.51, 1.75, 0.09)
  b.beam(0x147040, p(128.6, 1.82, 57.3), p(128.6, 2.22, 57.71), 1.5, 0.05)
  b.box(0x167043, p(128.6, 2.22, 58.27), 1.51, 0.079, 1.13)

  // Small planted islands and the clipped pine grove between the water,
  // the stamp booth and the path. Sample the current terrain triangles.
  const islands = [
    [124.5, 49.4, 4.37, 7.71],
    [131.5, 78.5, 2.14, 7.84],
    [154.1, 50.8, 3.14, 4.86],
    [164.6, 62.4, 3.25, 5.21],
    [172.7, 91.1, 4.96, 6.72],
    [154, 94.23, 4.25, 5.94],
    [123.6, 102.5, 6.51, 3.42],
    [119, -2.8, 4.76, 7.34],
    [191.6, 47.8, 5.22, 7.28],
    [194.1, 74.1, 4.28, 17.22],
    [201.6, 5.6, 2.86, 17.2],
    [83.9, 2.4, 5.16, 14.61],
  ]
  for (const [x, z, rx, rz] of islands) {
    const base = groundAt(x, z)
    if (ground.basins.at(x + 211000, z + 271000) !== undefined) continue
    const wide = rx > 4
    const height = (wide ? 5.96 : 4.31) + rng() * 1.87
    b.model(
      wide && rng() < 0.31 ? 'scots-pine2' : 'pruned-garden-pine1',
      base.clone().add(v(0, -0.17)),
      height,
      rng() * Math.PI * 2,
      0xc2d4a3,
      true,
      0.87,
      rng() * 0.26 - 0.13,
      297,
    )
    b.shadow(base.clone().add(v(0, 0.026)), 1.84, 1.6, 0, 0.63, 1.31)
    for (let j = 0; j < 8; j++) {
      const a = j * Math.PI * 0.25
      const u = x + rx * Math.cos(a) * 0.72,
        w = z + rz * Math.sin(a) * 0.797
      if (ground.basins.at(211000 + u, 271000 + w) !== undefined) continue
      const pos = groundAt(u, w)
      if (ground.near(u + 211000, w + 271000).distance < 6.17) continue
      b.model(
        j % 3 === 1 ? 'hazel-shrub2' : 'juniper-shrub2',
        pos.clone().add(v(0, -0.092)),
        0.7 + rng() * 0.78,
        6.28 * rng(),
        j % 3 === 1 ? 0xadc585 : 0x9ca570,
        true,
        1.22,
        0,
        119,
      )
      if (j % 2 === 1)
        b.model('wildflower-patch2', pos, 0.23 + rng() * 0.13, 6.28 * rng(), 0xe9c69d, false, 1.28)
    }
  }
  // Trees and benches on the eastern edge of the river park soften the
  // transition between the pedestrian plaza and Nakdongnam-ro 1233beon-gil.
  for (let j = 0; j < 19; j++) {
    const x = 204.3 - j * 1.85,
      z = -60 + j * 9.1
    const a = groundAt(x, z)
    if (ground.near(211000 + x, 271000 + z).distance < 8.44) continue
    if (ground.reserved(211000 + x, 271000 + z, 2) || ground.buildings.near(211000 + x, 271000 + z, 3))
      continue
    if (x < 195 && z < 82 && z > -17) continue
    b.model(
      j % 4 === 1 ? 'sugar-maple2' : 'plane-tree2',
      a.clone().add(v(0, -0.24)),
      7.95 + rng() * 4.47,
      rng() * 6.28,
      0xc2d7b7,
      true,
      1.04,
      0,
      360,
    )
  }
  for (const [x, z, angle] of [
    [156, 48, -1.31],
    [165, 51, -1.2],
    [122, 66, 0.64],
    [126, 33, 2.1],
  ]) {
    const at = groundAt(x, z)
    b.model('park-bench1', at.clone().add(v(0, 0.034)), 0.92, angle, 0xe6dbc1, true)
    b.shadow(at.clone().add(v(0, 0.045)), 1.65, 0.46, angle, 0.67, 0.39)
  }
}

export function eulsukdo(root: T.Group, b: Batch, ground: Ground, glass: T.Material, sign: Sign) {
  const base = ground.route.elevation(ground.route.total) - 0.117
  const p: Place = (x, y, z) => v(211000 + x, base + y, 271000 + z).sub(root.position)
  const buildings = shells(ground),
    hall = buildings.get(98),
    tower = buildings.get(183)
  if (hall) gallery(root, b, p, hall, glass, sign)
  if (tower) observatory(root, b, p, tower, sign)
  if (buildings.has(180)) pavilion(root, b, p, sign)
  if (ground.centre > ground.route.total - 437) forecourt(root, b, ground, p, sign)
}
