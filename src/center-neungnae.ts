import * as T from 'three'
import { type CenterKit, ink } from './center-kit'
import { random } from './route'
import { solid, surfaces } from './assets'
import { piece, v, surface } from './geometry'

// The two façades are different: small windows on the platform
// side, double timber doors and the old station sign at the back.
const plaster = 0xe2dfcd,
  grey = 0x969992,
  timber = 0x77513a,
  golden = 0xae7339
const gable = solid(0xeae7d9, 0.909),
  tile = solid(0x606560, 0.827),
  fascia = 0xd4d6cd
const panel = new T.MeshStandardMaterial({ color: 0x30464d, roughness: 0.304, metalness: 0.19 })
panel.userData = { glazing: 'station', variant: 'nungnae' }

export function nungnaeHall(k: CenterKit) {
  const { group, b, d, signs } = k
  const lift = 0.514
  const at = (x: number, y: number, z: number) => v(x, y + lift, z)
  b.box(surfaces.formwork, v(0, 0.075, 1), 44, 1.738, 10.5)
  b.box(surfaces.pier, at(0, 0.53, 1), 37, 0.21, 10.6)
  b.box(plaster, at(0, 2.206, 0), 17.275, 3.148, 6.148)
  b.box(grey, at(0, 0.89, 0), 17.336, 0.477, 6.223)
  for (const s of [-1, 1]) {
    const z = 3.103 * s
    const door = 5.306
    const single = s === 1
    const windows = single
      ? [
          [-7.551, 0.67, 0.269, 2.358],
          [-5.292, 0.882, 1.571, 2.517],
          [-0.752, 0.933, 1.531, 2.498],
          [1.476, 1.059, 1.791, 2.409],
          [4.19, 0.588, 1.744, 2.371],
          [6.433, 0.588, 1.797, 2.373],
        ]
      : [
          [7.322, 0.585, 1.752, 2.414],
          [3.264, 0.647, 1.731, 2.396],
          [1.474, 1.156, 1.366, 2.392],
          [-0.748, 1.173, 1.441, 2.421],
          [-3.364, 1.168, 1.284, 2.47],
          [-6.322, 1.093, 0.973, 2.743],
        ]
    for (const [x, w, h, y] of windows) {
      b.box(timber, at(x, y, z), w + 0.136, h + 0.132, 0.161)
      b.box(panel, at(x, y, z + 0.081 * s), w, h, 0.069)
      if (h > 0.6) {
        b.box(golden, at(x, y + h * 0.109, z + 0.14 * s), w + 0.04, 0.071, 0.057)
        d.box(golden, at(x + 0.016, y, z + 0.147 * s), 0.049, h + 0.046, 0.072)
        d.box(0xc0bcac, at(x, y - h * 0.5 - 0.084, z + 0.158 * s), w + 0.26, 0.096, 0.21)
      }
    }
    if (single) {
      b.box(timber, at(-3.179, 1.955, z), 0.959, 2.632, 0.158)
      b.box(golden, at(-3.179, 1.95, 3.197), 0.842, 2.507, 0.068)
      for (const y of [2.103, 2.841]) b.box(panel, at(-3.179, y, 3.244), 0.75, y > 2.5 ? 0.681 : 0.347, 0.052)
      d.box(0xababad, at(-3.548, 1.744, 3.284), 0.071, 0.086, 0.071, 0, true)
    }
    b.box(timber, at(door, 1.944, z), single ? 1.333 : 1.982, 2.577, 0.212)
    for (const t of [-1, 1]) {
      const w = single ? 0.449 : 0.748,
        x = door + t * (w * 0.52 + 0.024)
      b.box(golden, at(x, 1.883, z + 0.116 * s), w + 0.065, 2.292, 0.079)
      b.box(panel, at(x, 2.569, z + 0.171 * s), w - 0.046, 0.763, 0.058)
      d.box(0xdaae64, at(door + t * 0.098, 1.709, z + 0.223 * s), 0.052, 0.331, 0.066)
      for (let j = -2; j <= 2; j++)
        d.box(0x875833, at(x + (j * w) / 5, 1.478, z + 0.168 * s), 0.016, 1.353, 0.031)
    }
    const p = piece(group, new T.BoxGeometry(18.392, 0.167, 4.145), tile, at(0, 4.072, s * 1.895))
    p.rotation.x = s * 0.319
    b.box(fascia, at(0, 3.415, s * 3.871), 18.489, 0.213, 0.228)
    b.box(0x686b62, at(0, 3.459, s * 3.989), 18.523, 0.076, 0.117)
    for (let j = -37; j <= 37; j++) {
      const x = j * 0.246
      d.bar(0x343936, at(x, 4.851, 0), at(x, 3.538, s * 3.889), 0.051)
    }
    const u = s * 8.639
    surface(
      group,
      [u, 3.733 + lift, 3.144, u, 3.733 + lift, -3.144, u, 4.73 + lift, 0],
      [0, 0, 1, 0, 0.5, 1],
      s > 0 ? [0, 1, 2] : [2, 1, 0],
      gable,
    ).castShadow = true
    for (const t of [-1, 1]) {
      b.beam(fascia, at(9.19 * s, 4.709, 0), at(9.19 * s, 3.396, t * 3.912), 0.14, 0.186)
      const roof = piece(
        group,
        new T.BoxGeometry(2.624, 0.147, 3.64),
        tile,
        at(door + t * 1.202, 3.982, s * 3.619),
      )
      roof.rotation.z = -t * 0.322
      const z0 = s * 5.472
      b.beam(fascia, at(door, 4.425, z0), at(door + t * 2.511, 3.557, z0), 0.191, 0.172)
      b.box(0x918f80, at(door + t * 2.146, 2.19, z0 - s * 0.141), 0.106, 3.12, 0.12)
      d.bar(0x58594f, at(t * 7.46, 0.557, z + s * 0.261), at(t * 7.46, 3.498, z + s * 0.261), 0.069)
    }
    const u0 = s * 5.389
    surface(
      group,
      [door - 2.376, 3.534 + lift, u0, door + 2.376, 3.534 + lift, u0, door, 4.381 + lift, u0],
      [0, 0, 1, 0, 0.5, 1],
      s > 0 ? [0, 1, 2] : [2, 1, 0],
      gable,
    )
  }
  // An extended tiled apron runs under the white gable on the track side.
  b.beam(0x58605e, at(5.29, 3.619, 4.616), at(5.29, 3.193, 5.876), 6.415, 0.128)
  b.box(0x504f48, at(5.29, 3.165, 5.89), 6.466, 0.117, 0.151)
  for (let i = -13; i <= 13; i++) {
    const x = 5.29 + i * 0.238
    d.bar(0x414640, at(x, 3.69, 4.623), at(x, 3.258, 5.852), 0.044)
  }
  b.box(0xe0dfce, at(5.307, 3.931, 5.444), 1.243, 0.612, 0.069)
  signs.print(228, 109, (c) => {
    ink(c, '능  내', 114, 31, 52, '#836736', 197)
    ink(c, 'Nungnae', 114, 78, 34, '#786343', 206)
  })(at(5.307, 3.931, 5.484), 1.203, 0.557)
  b.bar(0x585f59, at(-9.338, 4.831, 0), at(9.338, 4.831, 0), 0.127)
  // Kiosk postbox and siding.
  b.box(0x165c63, at(7.427, 1.106, 3.486), 0.654, 1.018, 0.647)
  b.box(0xb6252c, at(7.427, 1.907, 3.486), 0.742, 0.855, 0.723)
  d.box(0x1b2220, at(7.427, 2.142, 3.877), 0.521, 0.087, 0.052)
  signs.label('POST', '#fcf0dc', '', 120, 47)(at(7.427, 2.013, 3.854), 0.393, 0.155)
  signs.label('능내역에서', '#252720', '', 244, 76)(at(2.98, 1.855, 3.115), 1.081, 0.347)
  for (const x of [1.451, 3.073]) {
    for (const side of [-1, 1]) b.box(grey, at(x + side * 0.661, 0.828, 3.614), 0.099, 0.402, 0.479)
    for (let j = -2; j <= 2; j++) b.box(0x905e39, at(x, 1.053, 3.616 + j * 0.093), 1.47, 0.064, 0.084)
  }
  for (const x of [-7.612, -5.273, -3.179, -0.766, 1.491, 3.713, 5.307, 6.918]) {
    d.bar(0x353a32, at(x, 3.439, 3.371), at(x, 3.216, 3.371), 0.035)
    d.bar(0x353a32, at(x, 3.219, 3.371), at(x, 3.277, 3.371), 0.148)
    d.bar(0xc9c7a5, at(x, 3.058, 3.371), at(x, 3.217, 3.371), 0.09)
    d.bar(0x383834, at(x, 3.029, 3.371), at(x, 3.064, 3.371), 0.116)
  }
  for (const x of [-1.628, -0.271]) b.bar(0x6c5346, at(x, 0.631, -4.137), at(x, 4.784, -4.137), 0.063)
  signs.print(284, 152, (c) => {
    c.fillStyle = '#dddcd1'
    c.fillRect(0, 0, 284, 152)
    c.fillStyle = '#242a29'
    c.textAlign = 'center'
    c.font = 'bold 48px Pretendard'
    c.fillText('능  내  역', 142, 51)
    c.font = '25px serif'
    c.fillText('陵 內 驛', 142, 93)
    c.font = 'bold 26px Arial'
    c.fillText('Nungnae Station', 142, 132)
  })(at(-0.95, 4.317, -4.23), 1.923, 1.044, Math.PI)
  platformFront(k)
  for (const x of [-6.611, -4.989, -3.266, -1.39, 0.413, 2.278]) {
    b.model('hazel-shrub2', at(x, 0.514, 5.642), 1.053 + Math.cos(x) * 0.164, x, 0xadba73, false, 1.516)
  }
}

// The platform photo shows the stairs beyond the right wall, a white
// direction board in front of the retaining wall and a slatted orange seat.
function platformFront({ b, d, signs }: CenterKit) {
  const rail = 0x393730
  for (let j = 0; j < 8; j++) {
    const y = -0.03 + 1.178 * ((j + 1) / 8)
    const z = 8.495 - j * 0.292
    b.box(surfaces.formwork, v(10.691, y / 2 - 0.066, z), 4.052, y + 0.132, 0.297)
    d.box(0x948775, v(10.691, y - 0.024, z + 0.146), 4.053, 0.046, 0.02)
  }
  for (const x of [8.606, 12.778]) {
    b.beam(0xaca796, v(x, 1.147, 6.262), v(x, -0.029, 8.677), 0.148, 0.368)
    d.beam(0x635745, v(x, 1.322, 6.262), v(x, 0.146, 8.677), 0.176, 0.075)
  }
  for (let i = 0; i < 5; i++) b.box(rail, v(-8.613 - i * 1.846, 1.641, 6.197), 0.075, 1.011, 0.073)
  for (const y of [1.475, 1.766, 2.065]) b.box(rail, v(-12.31, y, 6.197), 7.46, 0.06, 0.058)
  for (const x of [-7.64, -4.215, 1.437, 4.967, 8.245]) {
    b.bar(rail, v(x, -0.061, 7.347), v(x, 1.083, 7.347), 0.112)
    for (const y of [0.894, 0.984]) d.bar(0xd7dbec, v(x, y, 7.347), v(x, y + 0.072, 7.347), 0.116)
    d.shadow(v(x, -0.031, 7.347), 0.158, 0.158)
  }
  const x0 = -1.95
  for (const x of [x0 - 0.677, x0 + 0.677]) {
    b.box(0xe3e0d6, v(x, 0.875, 7.599), 0.066, 1.82, 0.073)
    d.box(0xcecabc, v(x, -0.003, 7.599), 0.139, 0.061, 0.12)
  }
  b.box(0xede9dc, v(x0, 1.262, 7.601), 1.394, 1.057, 0.078)
  signs.print(326, 239, (c) => {
    c.fillStyle = '#f6f4ea'
    c.fillRect(0, 0, 326, 239)
    const color = '#424439'
    ink(c, '능 내 역', 163, 39, 52, color, 300)
    ink(c, '陵 內', 163, 86, 24, color, 270)
    ink(c, 'Neungnae Station', 163, 116, 20, color, 291)
    c.fillStyle = '#656658'
    c.fillRect(3, 141, 320, 2)
    c.fillRect(162, 141, 2, 94)
    for (const [i, label] of ['팔 당', '양 수'].entries()) {
      ink(c, label, 81 + i * 163, 174, 30, color, 148)
      ink(c, i === 0 ? 'Paldang' : 'Yangsu', 81 + i * 163, 212, 17, color, 149)
    }
  })(v(x0, 1.266, 7.645), 1.276, 0.951)
  const seat = 0.064
  for (let i = 0; i < 5; i++) b.box(0xd58d39, v(seat, 0.393, 7.686 + 0.101 * i), 1.854, 0.042, 0.092)
  for (let j = 0; j < 3; j++)
    b.box(0xe69734, v(seat, 0.521 + j * 0.127, 7.581 - j * 0.029), 1.863, 0.109, 0.044)
  for (const u of [-0.752, 0, 0.752]) {
    const x = seat + u
    b.bar(rail, v(x, 0.374, 7.604), v(x, 0.471, 7.53), 0.04)
    b.bar(rail, v(x, 0.471, 7.53), v(x, 0.797, 7.471), 0.04)
    b.bar(rail, v(x, 0.363, 7.585), v(x, 0.363, 8.141), 0.045)
    if (!u) continue
    for (const side of [-1, 1])
      b.bar(rail, v(x, -0.048, 7.89 + side * 0.222), v(x, 0.358, 7.89 + side * 0.092), 0.05)
  }
  d.shadow(v(seat, -0.032, 7.83), 1.841, 0.569, 0, 0.342, 0.184)
  for (const x of [-6.42, -4.77])
    b.model('pruned-garden-pine1', v(x, 0.352, 6.738), 2.84, x, 0xacc18b, true, 1.04)
  for (const x of [-5.38, -3.536, -1.45, 0.207, 1.854, 3.491, 5.42, 7.283]) {
    b.model('hazel-shrub2', v(x, -0.099, 6.51), 1.39 + 0.237 * Math.sin(x), x, 0xe8da77, true, 1.05)
  }
}

// Slope the exposed western toe of the track into the sampled lower
// meadow. The top of the ballast stays level all the way to the train.
export function platformBank(k: CenterKit) {
  const points: number[] = [],
    uv: number[] = [],
    triangles: number[] = []
  const profile = [
    // lip x/y/z, foot x/z. The pedestrian path bends behind the last edge.
    [-42.47, -0.105, -2.31, -45.51, -4.3],
    [-42.47, -0.105, 1, -46.49, 0.7],
    [-42.47, -0.105, 7.63, -46.82, 6.2],
    [-42.47, -0.105, 12.51, -47.14, 8.41],
    [-45.47, 0.025, 13.19, -49.03, 10.14],
    [-45.47, 0.025, 14.39, -50.04, 13.11],
    [-45.47, 0.025, 15.86, -50.38, 15.74],
    [-45.47, 0.025, 16.75, -50.09, 16.91],
    [-42.45, -0.107, 17.35, -42.52, 17.57],
  ]
  for (const [x, y, z, fx, fz] of profile) {
    const i = points.length / 3
    points.push(x, y, z, fx, k.bed(fx, fz) - 0.22, fz)
    uv.push(x / 2, z / 2, fx / 2, fz / 2)
    if (i) triangles.push(i - 2, i - 1, i, i, i - 1, i + 1)
  }
  surface(k.group, points, uv, triangles, surfaces.verge)
  const r = random(9506)
  for (let i = 0; i < 17; i++) {
    const z = 0.23 + i * 0.963,
      x = (z < 9 ? -46.9 : -50.3) - r() * 0.91
    k.b.model('hazel-shrub2', v(x, k.bed(x, z) - 0.18, z), 0.86 + r() * 0.82, 6 * r(), 0xcbd3a4, true, 0.76)
  }
}

// Static former passenger car beside the platform. The 2026 visitor
// photographs show a turquoise body, pink lotuses and a stepped end.
// Its location along the disused track is approximate.
export function platformCar(k: CenterKit) {
  const { b, d, signs } = k
  const hand = 0x9cacab,
    blue = 0x0d7b86,
    trim = 0x33646c
  const p = (x: number, y: number, z: number) => v(29.785 + x, y, 15 + z)
  k.clear(29.785, 15, 22.2, 4.3)
  b.box(0x252c2f, p(0, 1.223, 0), 18.98, 0.421, 2.697)
  b.box(blue, p(0, 2.724, 0), 19.163, 2.946, 3.071)
  b.box(trim, p(0, 4.194, 0), 19.237, 0.157, 3.076)
  b.box(0x879894, p(0, 4.355, 0), 19.101, 0.27, 2.757)
  for (const s of [-1, 1]) {
    b.box(0x8b9593, p(s * 5.796, 4.68, 0), 2.934, 0.411, 1.694)
    b.box(0x233132, p(s * 6.596, 0.863, 0), 3.732, 0.371, 2.469)
    for (const a of [-1, 1]) {
      const x = s * 6.44 + a * 1.065
      b.bar(0x343530, p(x, 0.781, -0.907), p(x, 0.781, 0.907), 0.488)
      d.bar(grey, p(x, 0.781, -0.992), p(x, 0.781, 0.992), 0.133)
    }
    for (let j = -4; j <= 4; j++) {
      const x = j * 1.677
      b.box(trim, p(x, 3.131, s * 1.536), 1.278, 1.21, 0.099)
      b.box(panel, p(x, 3.131, s * 1.596), 1.166, 1.096, 0.051)
      d.box(hand, p(x, 3.212, s * 1.631), 1.192, 0.062, 0.037)
    }
    b.box(0xd0cfbd, p(0, 1.39, s * 1.549), 19.112, 0.104, 0.077)
    b.box(trim, p(9.596 * s, 2.521, 0), 0.151, 2.544, 1.21)
    b.box(0x284b4f, p(9.67 * s, 2.558, 0), 0.086, 2.254, 1.031)
    b.box(panel, p(9.748 * s, 3.051, 0), 0.039, 1.023, 0.72)
  }
  const flower = signs.print(222, 203, (c) => {
    c.translate(111, 168)
    for (let j = -2; j <= 2; j++) {
      c.save()
      c.rotate(j * 0.459)
      c.fillStyle = ['#df879f', '#f4c3c7', '#fee2e0'][2 - Math.abs(j)]
      c.beginPath()
      c.moveTo(0, 0)
      c.quadraticCurveTo(-61, -79, 0, -124 + 16 * Math.abs(j))
      c.quadraticCurveTo(52, -58, 0, 0)
      c.fill()
      c.restore()
    }
  })
  for (const s of [-1, 1]) {
    for (const a of [-1, 1]) flower(p(a * 8.374, 2.825, s * 1.553), 1.981, 1.81, s < 0 ? Math.PI : 0)
    signs.label(
      '안 녕  능 내',
      '#ddd398',
      '',
      396,
      90,
    )(p(0, 1.972, s * 1.55), 3.632, 0.606, s < 0 ? Math.PI : 0)
  }
  for (let j = 0; j < 7; j++)
    b.box(surfaces.deck, p(-11.744 + j * 0.311, 0.177 + j * 0.178, 0), 0.36, 0.194, 2.589)
  b.box(surfaces.deck, p(-9.786, 1.307, 0), 0.609, 0.232, 2.641)
  for (const s of [-1, 1]) {
    b.bar(hand, p(-11.838, 1.292, s * 1.187), p(-9.553, 2.563, s * 1.187), 0.043)
    for (let j = 0; j < 5; j++)
      b.bar(
        hand,
        p(-11.753 + j * 0.493, 0.177 + j * 0.277, s * 1.187),
        p(-11.753 + j * 0.493, 1.332 + j * 0.277, s * 1.187),
        0.041,
      )
  }
}
