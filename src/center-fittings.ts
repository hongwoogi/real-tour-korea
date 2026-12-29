import { solid, surfaces } from './assets'
import { type CenterKit, iron, steel, tau } from './center-kit'
import { v } from './geometry'

const inox = solid(0xb4b6b1, 0.345, 0.7)
export function cycleStand(k: CenterKit, x: number, z: number, n: number, y = 0, step = 0.56) {
  const { b, d } = k
  const length = n * step
  for (const q of [-0.262, 0.262]) {
    b.box(0x555759, v(x, y + 0.035, z + q), length, 0.058, 0.036, 0, true)
    d.shadow(v(x, y, z + q), length, 0.066, 0, 0.47, 0.066)
    for (const s of [-1, 1])
      d.bar(
        inox,
        v(x + s * (length / 2 - 0.086), y + 0.058, z + q),
        v(x + s * (length / 2 - 0.086), y + 0.074, z + q),
        0.012,
      )
  }
  const arc = [
    [0.262, 0.051],
    [0.262, 0.144],
    [0.209, 0.197],
    [-0.043, 0.222],
    [-0.228, 0.553],
    [-0.267, 0.59],
    [-0.33, 0.599],
    [-0.373, 0.566],
    [-0.39, 0.533],
    [-0.39, 0.475],
    [-0.262, 0.183],
    [-0.262, 0.042],
  ]
  for (let i = 0; i < n; i++) {
    const a = x + (i - (n - 1) * 0.5) * step
    for (const q of [-0.051, 0.051]) {
      for (let j = 1; j < arc.length; j++) {
        const p = (m: number) => v(a + q, y + arc[m][1], z + arc[m][0])
        d.bar(inox, p(j - 1), p(j), 0.014)
      }
    }
    b.bar(inox, v(a, y + 0.07, z - 0.265), v(a, y + 0.533, z - 0.318), 0.017)
  }
}
export function parkedCycle(k: CenterKit, x: number, z: number, y = 0, yaw = -0.14) {
  k.d.model('road-bicycle2', v(x, y, z), 1.036, yaw, 0xeaf1f0, true, 1, -0.084)
  k.d.shadow(v(x, y, z), 0.28, 1.6, yaw, 0.52, 0.23)
}
export function seat(k: CenterKit, x: number, z: number, length: number, y = 0, stone = false) {
  const { b, d } = k
  for (let i = -2; i <= 2; i++) b.box(surfaces.deck, v(x, y + 0.428, z + i * 0.093), length, 0.062, 0.086)
  for (const s of [-1, 1]) {
    const a = x + s * (length / 2 - 0.16)
    b.box(stone ? surfaces.concrete : iron, v(a, y + 0.2, z), stone ? 0.217 : 0.079, 0.41, 0.425)
    if (!stone) {
      d.box(steel, v(a, y + 0.022, z), 0.117, 0.044, 0.542, 0, true)
      for (const j of [-1, 1])
        d.bar(steel, v(a, y + 0.05, z + j * 0.183), v(a, y + 0.38, z - j * 0.183), 0.015, false, true)
    }
    d.shadow(v(a, y, z), 0.157, 0.45, 0, 0.56, 0.11)
  }
  d.shadow(v(x, y, z), length, 0.42, 0, 0.25, 0.38)
}
export function photovoltaic(k: CenterKit, x: number, z: number, y = 0) {
  const { b, d } = k
  b.box(0x4f5357, v(x, y + 1.327, z), 0.083, 2.654, 0.093)
  b.box(0x393c40, v(x, y + 0.02, z), 0.29, 0.036, 0.22)
  b.box(0x454a53, v(x, y + 2.363, z + 0.06), 0.21, 0.266, 0.195)
  b.beam(0xdee2da, v(x, y + 2.78, z - 0.241), v(x, y + 2.622, z + 0.241), 0.491, 0.044)
  for (let i = 0; i < 8; i++) {
    const q = x - 0.197 + i * 0.056
    d.beam(0x41556b, v(q, y + 2.799, z - 0.211), v(q, y + 2.664, z + 0.207), 0.052, 0.016)
  }
  for (let i = -3; i <= 3; i++) d.box(steel, v(x, y + 2.741 - i * 0.019, z + i * 0.061), 0.46, 0.005, 0.009)
}

export function garden(k: CenterKit, x: number, z: number, n: number, y = 0, step = 0.59, h = 0.79) {
  const { b, d } = k
  const w = n * step
  b.box(0x5c523f, v(x, y - 0.112, z), w, 0.218, 0.675)
  d.box(surfaces.concrete, v(x, y + 0.011, z + 0.361), w + 0.046, 0.102, 0.079)
  for (let i = 0; i < n; i++) {
    const u = x + (i - (n - 1) / 2) * step
    b.model(
      i % 3 === 1 ? 'juniper-shrub2' : 'bilberry-bush2',
      v(u, y - 0.041, z + 0.091 * Math.sin(i * 11)),
      h * (0.91 + 0.12 * Math.cos(i * 9)),
      i * 2.49,
      i % 2 ? 0xb9be8c : 0xa6bd7e,
      true,
      1.04,
    )
    d.shadow(v(u, y, z), 0.56, 0.49, 0, 0.51, 0.38)
  }
  k.clear(x, z, w, 0.85)
}

export function sapling(k: CenterKit, x: number, z: number, h: number, y = 0, green = false) {
  const { b, d } = k
  k.clear(x, z, 1.3, 1.3)
  b.model(
    green ? 'sugar-maple2' : 'ginkgo-tree2',
    v(x, y - 0.153, z),
    h,
    0.54 * x,
    green ? 0xadc482 : 0xc2ce96,
    true,
    green ? 0.57 : 0.74,
  )
  for (let i = 0; i < 3; i++) {
    const a = (tau * i) / 3,
      u = Math.cos(a),
      w = Math.sin(a)
    b.bar(
      0x856748,
      v(x + u * 0.76, y - 0.067, z + w * 0.76),
      v(x + u * 0.052, y + 1.53, z + w * 0.052),
      0.031,
    )
    d.bar(
      0x574939,
      v(x + u * 0.11, y + 1.354, z + w * 0.11),
      v(x + u * 0.078, y + 1.44, z + w * 0.078),
      0.042,
    )
  }
  d.bar(0x5b5042, v(x, y + 1.353, z), v(x, y + 1.471, z), 0.118)
  d.shadow(v(x, y, z), 0.42, 0.44, 0, 0.37, 0.36)
}
export function rail(
  k: CenterKit,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  y = 0,
  style: 'wood' | 'slats' | 'pickets' | 'aluminium' | 'white' = 'wood',
) {
  const { b, d } = k
  const metal = style === 'aluminium' || style === 'white',
    c = metal ? inox : 0x544132
  const width = Math.hypot(bx - ax, bz - az)
  const at = (f: number, h: number) => v(ax + (bx - ax) * f, y + h, az + (bz - az) * f)
  const n = Math.ceil(width / (metal ? 1.52 : 1.88))
  for (let i = 0; i <= n; i++) {
    b.bar(c, at(i / n, -0.031), at(i / n, 1.123), metal ? 0.064 : 0.123, true)
    d.box(c, at(i / n, 1.104), 0.15, 0.058, 0.15)
    d.box(inox, at(i / n, 0.073), 0.136, 0.146, 0.136)
    d.shadow(at(i / n, 0), 0.156, 0.156, 0, 0.58, 0.108)
  }
  if (style === 'slats') {
    for (let i = 0; i < 6; i++)
      b.beam(0x69492f, at(0, 0.11 + i * 0.177), at(1, 0.11 + i * 0.177), 0.052, 0.124)
  } else if (style === 'pickets' || style === 'white') {
    b.beam(c, at(0, 1.072), at(1, 1.072), 0.123, 0.073)
    b.beam(c, at(0, 0.22), at(1, 0.22), 0.064, 0.061)
    const m = Math.ceil(width / (style === 'white' ? 0.124 : 0.217))
    for (let i = 1; i < m; i++)
      d.bar(c, at(i / m, 0.202), at(i / m, style === 'white' ? 1.199 : 1.06), metal ? 0.018 : 0.038, !metal)
  } else {
    for (const cy of [1.063, 0.731, 0.342]) {
      b.bar(c, at(0, cy), at(1, cy), cy === 1.063 ? 0.056 : 0.044)
      for (let i = 0; i <= n; i++)
        d.bar(c, at(i / n - 0.09 / width, cy), at(i / n + 0.09 / width, cy), cy === 1.063 ? 0.066 : 0.053)
    }
  }
}
