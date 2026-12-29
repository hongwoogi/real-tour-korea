import * as T from 'three'
import { solid, surfaces } from './assets'
import { v, surface } from './geometry'
import { type CenterKit, ink, iron } from './center-kit'
import { cycleStand, garden, parkedCycle, sapling } from './center-fittings'

// OSM way 1341208988 in a frame with its x axis parallel to Bongchon 2-gil.
// Start at the east corner next to the cycle path. The two glazed wings
// fold towards a shared open stair court. Vertical measurements are estimates
// from the Haman county reports dated February and October 2024.
const outline = [
  [-0.38, -10.31],
  [21.19, -22.64],
  [33.88, -24.39],
  [60.73, -15.85],
  [65.26, -32.78],
  [43.32, -38.23],
  [20.92, -40.86],
  [-7.81, -25.67],
]
const curtain = solid(0x306e9a, 0.224, 0.41)
curtain.userData = { variant: 'haman-glass', glazing: 'station' }
const inox = solid(0xbabdb9, 0.31, 0.68)
const porcelain = 0xd7d9da,
  frame = 0x253949,
  metal = 0xa9b2b6
const cornice = 10.47
const glazing = 3.87
const low = -0.042

function wall(k: CenterKit, i: number) {
  const { b, d } = k
  const [x, z] = outline[i],
    [x2, z2] = outline[(i + 1) % outline.length]
  const run = Math.hypot(x2 - x, z2 - z)
  const ux = (x2 - x) / run,
    uz = (z2 - z) / run
  const yaw = -Math.atan2(uz, ux)
  const pt = (u: number, y: number, offset = 0) => v(x + u * ux - offset * uz, y, z + u * uz + offset * ux)
  const wing = i === 0 || i === 2
  const side = i === 7
  const start = side ? run * 0.48 : 0
  const finish = wing || side ? run : 0
  const sill = i === 2 ? 0.08 : glazing
  const skin = (
    a: number,
    to: number,
    mid: number,
    h: number,
    mat: number | T.Material,
    depth = 0.36,
    off = 0,
  ) => {
    b.box(mat, pt((a + to) / 2, mid, off), to - a + 0.081, h, depth, yaw)
  }
  skin(0, run, -1.23, 2.46, surfaces.formwork)
  skin(0, run, cornice * 0.5, cornice, porcelain, 0.59, -0.281)
  skin(0, run, cornice + 0.156, 0.414, 0xc6c5be, 0.89)
  skin(0, run, cornice + 0.435, 0.153, 0x7d868a, 0.903)
  for (let j = 0; j < run; j += 1.17) {
    if (i === 1 || (j > start && j < finish && sill < 1)) continue
    d.box(metal, pt(j, cornice * 0.5, 0.027), 0.023, cornice, 0.024, yaw)
  }
  if (wing || side) {
    const h = cornice - sill - 0.31
    skin(start, finish, sill + h / 2, h, curtain, 0.134, 0.154)
    skin(start, finish, cornice - 0.128, 0.344, frame, 0.28, 0.167)
    skin(start, finish, sill, 0.124, frame, 0.27, 0.156)
    const count = Math.ceil((finish - start) / 1.99)
    for (let j = 0; j <= count; j++) {
      const s = start + ((finish - start) * j) / count
      d.box(frame, pt(s, sill + h / 2, 0.243), 0.051, h, 0.065, yaw)
    }
    const rows = i === 2 ? 11 : 7
    for (let j = 1; j < rows; j++)
      d.box(frame, pt((start + finish) / 2, sill + (h * j) / rows, 0.242), finish - start, 0.039, 0.058, yaw)
    if (i === 2) {
      const spot = pt(run * 0.5, 8.01, 0.341)
      k.signs.label('K-water  창녕함안보사업소', '#ffffff', '', 724, 66)(spot, 10.61, 0.944, yaw)
      for (const frac of [0.112, 0.495, 0.755]) {
        const dx = (finish - start) / count
        const u = dx * (Math.floor(count * frac) + 0.5)
        const y = sill + (4 * h) / rows
        d.beam(curtain, pt(u, y, 0.493), pt(u, y + h / rows, 0.251), dx - 0.063, 0.063)
        d.box(frame, pt(u, y, 0.489), dx, 0.059, 0.083, yaw)
      }
    }
    if (i === 0) {
      skin(0, 9.3, 3.509, 0.283, 0xb7babe, 1.624, 0.571)
      for (const u of [1.95, 4.58, 7.36]) {
        d.box(curtain, pt(u, 1.906, 0.063), 1.914, 1.624, 0.128, yaw)
        d.box(frame, pt(u, 1.906, 0.139), 0.074, 1.624, 0.065, yaw)
      }
    }
    if (side) skin(start, finish, 3.569, 0.277, 0xb6bbbf, 1.63, 0.569)
  }
  if (i === 1) {
    skin(0, run, 5.435, 3.306, curtain, 0.19, 0.103)
    skin(0, run, 7.88, 0.651, porcelain, 4.34, 1.904)
    for (let j = 1; j <= 10; j++) d.box(metal, pt((run * j) / 11, 5.436, 0.226), 0.089, 3.31, 0.127, yaw)
    k.signs.label('함안군  홍보 전시관', '#f6eee1', '#7d7566')(pt(run / 2, 7.21, 0.292), 3.047, 0.56, yaw)
  }
}
function court(k: CenterKit) {
  const { b, d } = k
  const run = 8.721,
    edge = -11.508,
    deck = 3.947,
    width = 11.84
  const x = 27.58
  // A common landing links the two office wings. Split the climb at
  // half height. Rails have separate hand and knee bars and a kick rail.
  b.box(surfaces.formwork, v(x, (deck - 1.472) / 2, -22.591), width + 1.362, deck + 1.472, 5.192)
  const step = 0.331,
    gap = run - 22 * step
  for (let i = 0; i < 22; i++) {
    const h = ((deck - low) * (i + 1)) / 22
    const zz = edge - step * (i + 0.5) - (i > 10 ? gap : 0)
    const l = i === 10 ? gap : 0
    b.box(surfaces.pier, v(x, low + h * 0.5 - 0.497, zz - l / 2), width, h + 0.995, step + l + 0.008)
    d.box(0xd0cfcc, v(x, low + h, zz + 0.112), width, 0.017, 0.066)
    for (const s of [-1, 1])
      b.box(
        0xbbbbb9,
        v(x + s * (width * 0.5 + 0.104), low + h * 0.5, zz - l / 2),
        0.244,
        h + 0.67,
        step + l + 0.011,
      )
  }
  for (const ax of [-5.806, 0, 5.806]) {
    for (const j of [0, 1]) {
      const z = edge - j * (step * 11 + gap)
      const a = (n: number, h: number) =>
        v(x + ax, low + ((deck - low) * (j * 11 + n)) / 22 + h, z - n * step)
      for (const p of [0, 2.5, 5, 7.5, 10.82]) d.bar(inox, a(p, 0), a(p, 1.106), 0.041, false, true)
      for (const y of [1.091, 0.712, 0.491, 0.268]) {
        const r = y > 1 ? 0.065 : 0.029
        b.bar(inox, a(0, y), a(11, y), r)
        if (!j) d.bar(inox, a(11, y), a(11, y).add(v(0, 0, -gap)), r)
      }
    }
  }
  // Pair of open timber viewing shelters visible from the dam approach.
  for (const x of [41.4, 47.7]) {
    for (const dx of [-2.39, 2.39])
      for (const dz of [-1.72, 1.72]) {
        b.box(0x795442, v(x + dx, 11.883, -26.842 + dz), 0.179, 2.771, 0.181)
        d.beam(
          0x795140,
          v(x + dx, 12.592, -26.842 + dz),
          v(x + dx * 0.72, 13.258, -26.842 + dz),
          0.133,
          0.154,
        )
      }
    for (const s of [-1, 1])
      b.beam(surfaces.deck, v(x, 13.833, -26.842), v(x, 13.171, -26.842 + s * 2.487), 6.081, 0.124)
  }
}

function windowOffice(k: CenterKit) {
  const { b, d, signs } = k
  const x = -5.991,
    z = -4.124,
    w = 3.603
  const blue = 0x2872ab
  k.floor(surfaces.canalFoot, x, z + 0.348, 4.698, 3.362, low + 0.033, 2.738)
  const q = (dx: number, y: number, t = 0) => v(x + dx, low + y, z + t)
  b.box(0x858e8e, q(0, 0.671, -0.09), w, 1.257, 2.082, 0, true)
  b.box(curtain, q(0, 1.742, -0.09), w, 1.25, 2.081)
  b.box(blue, q(0, 2.376, -0.072), w + 0.114, 0.314, 2.23)
  b.box(inox, q(0, 1.093, 1.097), w + 0.157, 0.074, 0.486)
  b.beam(blue, q(0, 2.296, 0.971), q(0, 2.167, 1.482), w + 0.22, 0.037)
  d.box(inox, q(0, 2.162, 1.469), w + 0.241, 0.044, 0.08)
  for (const dx of [-1.775, -1.07, 1.07, 1.775]) d.box(inox, q(dx, 1.684, 0.986), 0.051, 1.156, 0.059)
  for (const y of [1.165, 1.764]) d.box(0xede9dc, q(0, y, 1.016), 2.168, 0.076, 0.046)
  for (const dx of [-1.053, 0, 1.053]) d.box(porcelain, q(dx, 1.46, 1.014), 0.055, 0.612, 0.063)
  signs.label('창녕·함안보 자전거 인증센터', '#ffffff', '#326fa7', 449, 49)(q(0, 2.384, 1.051), 3.53, 0.271)
  signs.print(342, 84, (c) => {
    c.fillStyle = '#256da1'
    c.fillRect(0, 0, 342, 84)
    ink(c, '자전거길 인증센터', 171, 32, 31, '#e8f3ff', 302)
    ink(c, 'CERTIFICATION CENTER', 171, 65, 15, '#e4f5ff', 262)
  })(q(0, 1.987, 1.029), 2.124, 0.401)
  for (const dx of [-1.517, 1.517]) b.box(0x454541, q(dx, 0.098), 0.137, 0.229, 2.224)
  sapling(k, -3.241, -2.633, 4.752, low, true)
  b.box(0x7d8589, v(-8.923, low + 0.358, -4.32), 0.524, 0.676, 0.265)
  b.bar(inox, v(-8.923, low, -4.33), v(-8.923, 6.83, -4.33), 0.172)
  d.beam(metal, v(-8.92, 6.82, -4.33), v(-8.92, 7.08, -3.026), 0.076, 0.082)
  b.box(iron, v(-8.92, 7.01, -2.89), 0.404, 0.123, 0.772)
}

export function hamanHall(k: CenterKit) {
  const { b, d } = k
  k.group.userData.stamp = 24
  // A clear paved route to the stairs. The outer edge follows the
  // travelling lane, leaving the ascent to the parking area unobstructed.
  k.floor(surfaces.ochre, 8.997, -9.982, 37.526, 30.776, low, 2.828)
  k.floor(surfaces.pavers, 41.174, -10.886, 26.798, 24.773, low - 0.005)
  k.apron(surfaces.ochre, -9.736, 27.728, 5.406, low, 2.828)
  k.clear(26.46, -24.65, 71.98, 28.421)
  // Short red return and low retaining wall at the uphill service road.
  k.floor(surfaces.misaCycle, -8.518, -8.234, 2.123, 13.532, low + 0.027, 2.677)
  b.box(0xd2d0c1, v(-9.604, 0.062, -9.926), 0.312, 1.194, 10.328)
  // A waist-high hedge and the trees on the uphill side of the office.
  for (const [x, z, h] of [
    [-7.31, -9.2, 5.61],
    [-5.65, -12.246, 5.3],
    [-7.152, -15.794, 6.94],
    [-9.117, -19.39, 8.827],
  ]) {
    b.model('sugar-maple2', v(x, Math.max(0, k.bed(x, z) - 0.08), z), h, x, 0xacb982, true, 0.819)
  }
  garden(k, -5.434, -7.678, 8, low, 0.634, 1.082)
  for (let j = 0; j < 12; j++) d.box(0xabae9f, v(-9.442, 0.29, -5.088 - j * 0.846), 0.019, 0.662, 0.015)
  for (let i = 0; i < outline.length; i++) wall(k, i)
  const path = outline.map(([x, z]) => new T.Vector2(x, z))
  const ix = T.ShapeUtils.triangulateShape(path, []).flat()
  // XY triangulation is inverted on the horizontal XZ plane.
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [path[ix[i]], path[ix[i + 1]], path[ix[i + 2]]]
    if ((b.x - a.x) * (c.y - a.y) > (c.x - a.x) * (b.y - a.y)) [ix[i], ix[i + 2]] = [ix[i + 2], ix[i]]
  }
  surface(
    k.group,
    outline.flatMap(([x, z]) => [x, cornice, z]),
    outline.flatMap(([x, z]) => [x / 3, z / 3]),
    ix,
    surfaces.concrete,
  )
  court(k)
  windowOffice(k)
  for (const z of [-9.69, -6.82]) garden(k, 8.774, z, 13, low, 0.586, 0.937)
  cycleStand(k, 4.489, -0.977, 6, low)
  cycleStand(k, 9.583, -0.977, 6, low)
  parkedCycle(k, 9.28, -0.702, low, 0.055)
  for (const x of [15.8, 34.624, 43.079]) {
    b.box(surfaces.concrete, v(x, 0.118, -4.511), 2.994, 0.551, 2.855)
    b.box(0x685749, v(x, 0.418, -4.511), 2.91, 0.051, 2.719)
    sapling(k, x, -4.511, 5.646, 0.423, x < 20)
  }
}
