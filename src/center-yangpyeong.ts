import { solid, surfaces } from './assets'
import { v } from './geometry'
import { type CenterKit } from './center-kit'
import { garden, seat } from './center-fittings'

// Yangpyeong County Museum. The 17.2 m registered height and outline
// 1042815926 align the glazed end block and the low, recessed gallery.
// Rust-coloured bands, flags and the glass gable follow the entrance
// views. The moving exhibition banners and works are not part of the facade.
const blue = solid(0x306a83, 0.264, 0.382)
blue.userData = { variant: 'yangpyeong-lobby', glazing: 'station' }
const mist = solid(0xa3bbbb, 0.272, 0.408)
mist.userData = { variant: 'yangpyeong-corner', glazing: 'station' }
const rust = 0x663938,
  dark = 0x2e2927,
  sill = 0x615551,
  glassFrame = 0x354343
function cladding(k: CenterKit, x: number, z: number, w: number, h: number, a = 0) {
  const { d } = k
  const count = Math.ceil(w / 0.848)
  const u = Math.cos(a),
    t = Math.sin(a)
  const pt = (dx: number, y: number, dz = 0) => v(x + dx * u + dz * t, y, z - dx * t + dz * u)
  const colors = [0x6a3e36, 0x694337, 0x774139, 0x693730, 0x703c35, 0x633b34]
  for (let i = 0; i < count; i++) {
    const at = ((i + 0.5) * w) / count - w * 0.5
    d.box(colors[(i * 37 + Math.floor(i * 0.347)) % 6], pt(at, h / 2, 0.041), w / count - 0.018, h, 0.081, a)
    for (let j = 0; j < 3; j++) {
      const len = h * (0.31 + 0.228 * Math.sin(163.63 * i + j * 4.63))
      d.box(
        j === 0 ? 0x71493e : 0x6b3833,
        pt(at + (0.217 - j * 0.219), h - 0.5 * len, 0.087),
        0.059 + j * 0.051,
        len,
        0.022,
        a,
      )
    }
  }
  for (let i = 1; i < h / 3.082; i++) d.box(dark, pt(0, 3.076 * i, 0.092), w, 0.041, 0.041, a)
}
function atrium(k: CenterKit) {
  const { b, d, signs } = k
  const cx = -13.948
  b.box(rust, v(cx, 8.493, -4.284), 20.21, 16.985, 25.437)
  b.box(rust, v(cx, 8.479, 10.291), 15.587, 16.976, 4.761)
  cladding(k, cx, -17.064, 20.174, 16.964, Math.PI)
  for (const side of [-1, 1]) cladding(k, cx + side * 10.116, -4.273, 25.402, 16.943, (side * Math.PI) / 2)
  // Inclined corner panes on the two clipped edges frame the taller
  // street-facing glazing. All frames are instanced in the local batch.
  const front = (x: number, z: number, len: number, yaw: number, side = false) => {
    const u = Math.cos(yaw),
      w = Math.sin(yaw)
    const p = (a: number, y: number, dz = 0) => v(x + a * u + dz * w, y, z - a * w + dz * u)
    b.box(side ? mist : blue, p(0, 8.562), len, 16.813, 0.234, yaw)
    const n = side ? 4 : 14
    for (let i = 0; i <= n; i++) {
      const q = len * (i / n - 0.5)
      d.box(
        i === n || !i ? rust : glassFrame,
        p(q, 8.54, 0.128),
        i === n || !i ? 0.214 : 0.044,
        16.981,
        0.109,
        yaw,
      )
    }
    for (let j = 1; j < 9; j++)
      d.box(side ? 0x768887 : glassFrame, p(0, 1.893 * j, 0.122), len, 0.059, 0.083, yaw)
    b.box(rust, p(0, 16.831, 0.027), len + 0.412, 0.512, 0.67, yaw)
    b.box(sill, p(0, 0.148), len, 0.281, 0.355, yaw)
  }
  front(cx, 12.843, 15.487, 0)
  for (const s of [-1, 1]) {
    front(cx + s * 8.941, 10.571, 5.207, s * 1.091, true)
    b.box(rust, v(cx + s * 10.087, 8.516, 8.38), 0.502, 17.03, 0.52)
  }
  b.box(0x888580, v(cx, 16.981, -4), 19.924, 0.193, 25.205)
  b.box(0x9d9586, v(cx, 16.975, 10.244), 15.562, 0.256, 4.889)
  for (const x of [-1, 1]) {
    b.box(dark, v(cx + x * 3.971, 2.139, 14.046), 0.577, 4.33, 2.492)
    d.box(0xb4ab9d, v(cx + x * 3.966, 1.512, 15.323), 0.294, 2.887, 0.154)
  }
  b.box(0x27292b, v(cx, 4.615, 14.044), 8.546, 0.703, 2.878)
  b.box(0x212f32, v(cx, 2.107, 13.429), 7.598, 4.221, 0.301)
  for (let j = -3; j <= 3; j++) d.box(0x5d615f, v(cx + j * 1.149, 2.067, 13.602), 0.073, 4.082, 0.081)
  d.box(0x8c9292, v(cx, 2.826, 13.612), 7.592, 0.067, 0.084)
  signs.label('양평군립미술관', '#eee9de', '', 448, 73)(v(cx, 4.608, 15.527), 4.286, 0.559)
  k.floor(surfaces.concrete, cx, 16.584, 9.81, 7.393, 0.011, 2.881)
  for (let i = 0; i < 37; i++) d.box(0xb7b3ac, v(cx - 4.9 + i * 0.272, 0.016, 18.299), 0.01, 0.012, 3.819)
  b.box(0xcbaa55, v(cx, 0.022, 17.091), 0.318, 0.024, 6.351)
  for (let i = 0; i < 4; i++) {
    const x = -23.104 + i * 1.306
    const z = 17.009 + i * 0.578
    b.bar(0x919a9a, v(x, -0.077, z), v(x, 5.563, z), 0.078)
    b.box(0xe1dbce, v(x, 0.126, z), 0.577, 0.317, 0.573)
    d.bar(0xe1e4df, v(x, 5.467, z), v(x + 0.827, 5.467, z), 0.034)
    b.box([0x345d84, 0xb64144, 0xce9f37, 0x337867][i], v(x + 0.396, 3.649, z), 0.694, 3.548, 0.031)
    signs.label('Y', '#f6f4dc', '', 80, 100)(v(x + 0.402, 4.898, z + 0.027), 0.539, 0.597)
  }
}

function wing(k: CenterKit) {
  const { b, d, signs } = k
  b.box(rust, v(10.943, 4.612, -4.061), 29.086, 9.227, 17.804)
  b.box(0x774039, v(29.227, 4.591, 1.122), 8.27, 9.211, 6.924)
  b.box(0x685453, v(10.916, 9.289, -4.054), 29.742, 0.264, 18.033)
  b.box(0x685453, v(29.204, 9.283, 1.168), 8.563, 0.279, 7.226)
  cladding(k, 10.921, 4.869, 28.883, 9.226)
  cladding(k, 10.947, -12.991, 29.084, 9.136, Math.PI)
  cladding(k, 29.512, 4.61, 7.961, 9.185)
  cladding(k, 33.392, 1.135, 6.741, 9.248, Math.PI / 2)
  cladding(k, 25.493, -7.623, 10.658, 9.098, Math.PI / 2)
  signs.label('양평군립미술관', '#eeeadd', '', 429, 58)(v(21.205, 7.929, 5.072), 7.113, 0.824)
  // Small white gables enclose sloping glass at the base of the wing.
  for (const x of [6.8, 23.692]) {
    const floor = 0.13
    b.box(blue, v(x, 1.122, 5.838), 7.011, 2.239, 2.166)
    for (let i = -4; i <= 4; i++) {
      const dx = i * 0.74
      d.box(0x808e8d, v(x + dx, 1.25, 6.942), 0.064, 2.324, 0.106)
    }
    for (let i = 0; i < 20; i++) {
      const u = (i + 0.5) / 20
      const h = 2.26 + 2.247 * (1 - Math.abs(u * 2 - 1))
      b.box(blue, v(x + (u - 0.5) * 7.064, h * 0.5 + floor, 6.797), 0.369, h, 0.226)
    }
    for (const s of [-1, 1]) {
      b.beam(0xe5e2d7, v(x + s * 3.802, 2.246, 6.07), v(x, 4.799, 6.07), 3.082, 0.259)
      b.box(0xdddcd5, v(x + s * 3.519, 1.243, 6.155), 0.365, 2.512, 2.947)
    }
  }
  garden(k, 12.432, 9.452, 17, -0.035, 0.681, 1.076)
  for (const x of [-1.813, 2.195, 9.806, 17.731, 28.853])
    b.model('pruned-garden-pine1', v(x, -0.1, 10.496), 3.481 + Math.cos(x), x * 0.482, 0xa2af8c, true, 0.933)
  seat(k, 19.193, 12.539, 2.421, -0.039)
}
export function yangpyeongMuseum(k: CenterKit) {
  k.floor(surfaces.ochre, -13.44, 1.323, 23.872, 39.865, -0.038, 3.382)
  k.floor(surfaces.pavers, 15.877, 0.114, 34.762, 28.059, -0.039, 3.512)
  atrium(k)
  wing(k)
}
