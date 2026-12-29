import * as T from 'three'
import { solid, surfaces } from './assets'
import { piece, surface, v } from './geometry'
import { type CenterKit, ink, steel, iron } from './center-kit'
import { cycleStand, garden, parkedCycle, photovoltaic, rail, sapling, seat } from './center-fittings'
import { certificationBadge } from './certification'

function binae(k: CenterKit) {
  const { b, d, signs } = k
  k.floor(surfaces.chipseal, -0.834, -0.146, 5.8, 3.462, -0.014)
  k.floor(surfaces.concrete, 0, 0, 1.482, 1.52)
  k.apron(surfaces.chipseal, -1.351, 1.23, 1.585, -0.014)
  cycleStand(k, -2.118, -0.232, 3, -0.014)
  parkedCycle(k, -1.838, 0.349, -0.014, -0.13)
  b.bar(0x98968d, v(0.784, -0.043, -1.348), v(0.784, 5.265, -1.348), 0.118)
  b.box(0xa6926d, v(0.788, 2.217, -1.349), 0.264, 0.143, 0.257)
  for (const x of [1.16, 1.897]) b.bar(steel, v(x, -0.329, -0.275), v(x, 2.762, -0.275), 0.028)
  b.box(0x718892, v(1.528, 1.363, -0.28), 0.753, 2.736, 0.044)
  signs.print(187, 554, (c) => {
    c.fillStyle = '#c85929'
    c.fillRect(0, 0, 187, 198)
    c.fillStyle = '#96cbec'
    c.fillRect(0, 198, 187, 356)
    ink(c, '비내쉼터', 93, 54, 43, '#fff9e7', 173)
    ink(c, '매점 · 음료', 93, 128, 31, '#fff9e7', 158)
    ink(c, 'COFFEE', 93, 169, 28, '#472d2c', 167)
    Array.from('자전거 쉼터').forEach((a, i) => ink(c, a, 94, 241 + 51 * i, 51, '#1b5084', 126))
  })(v(1.528, 1.363, -0.25), 0.74, 2.714)
  for (let i = 0; i < 18; i++) {
    const x = -4.704 + i * 0.398,
      z = -2.838
    const q = k.bed(x, z)
    b.rock(v(x, q + 0.073, z), 0.403 + 0.108 * Math.cos(i), () => 0.5 + 0.33 * Math.cos(i * 4))
    if (i % 3 !== 0) d.rock(v(x, q + 0.302, z - 0.224), 0.356, () => 0.4 + 0.192 * Math.cos(i * 7))
  }
}

// Two pierced, swept steel ribs carry the translucent canopy at Tangeumdae.
function tangeum(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.ochre, 0.052, 0.472, 8.1, 3.348, 0, 2.364)
  k.apron(surfaces.ochre, -3.621, 3.628, 2.146, 0.002, 2.364)
  cycleStand(k, -2.08, -0.621, 4)
  photovoltaic(k, 0.72, -0.568)
  sapling(k, -3.618, -0.291, 4.861, -0.041)
  const rib = () => {
    const sh = new T.Shape()
    const bend = (t: number) => 0.423 * Math.sin(t * 3.983) - t * 0.281
    for (let i = 0; i <= 24; i++) {
      const t = i / 24
      sh.lineTo(bend(t) - 0.216 + t * 0.148, t * 3.106)
    }
    for (let i = 24; i >= 0; i--) {
      const t = i / 24
      sh.lineTo(bend(t) + 0.216 - t * 0.148, t * 3.106)
    }
    sh.closePath()
    for (let i = 0; i < 6; i++) {
      const hole = new T.Path()
      const y = 0.223 + 0.342 * i
      hole.absarc(bend(y / 3.106), y, 0.121 - 0.011 * i, 0, Math.PI * 2, true)
      sh.holes.push(hole)
    }
    return new T.ExtrudeGeometry(sh, {
      depth: 0.163,
      bevelSize: 0.009,
      bevelThickness: 0.012,
      bevelSegments: 1,
      curveSegments: 9,
    })
  }
  const cloth = solid(0xe9eddf, 0.781)
  cloth.side = T.DoubleSide
  for (const x of [1.737, 3.643]) {
    piece(k.group, rib(), 0xe2e5df, v(x, 0, -0.385))
    b.box(0x777c76, v(x, 0.032, -0.293), 0.478, 0.062, 0.339)
    d.shadow(v(x, 0, -0.292), 0.524, 0.436)
    b.bar(0xd6dbd7, v(x - 0.577, 2.994, -0.329), v(x - 0.5, 2.443, 1.715), 0.035)
    b.bar(0xbfc0b9, v(x - 0.287, 2.682, -0.367), v(x - 0.31, 2.437, -1.126), 0.026)
  }
  const shape = (t: number, x: number) => v(x, 2.427 + 0.154 * Math.sin(Math.PI * t), -1.177 + 2.938 * t)
  const points: number[] = [],
    indices: number[] = []
  for (let i = 0; i <= 12; i++) {
    const a = shape(i / 12, 0.896),
      c = shape(i / 12, 4.236),
      j = 2 * i
    points.push(a.x, a.y, a.z, c.x, c.y, c.z)
    if (i) {
      indices.push(j - 2, j, j + 1, j - 2, j + 1, j - 1)
      for (const x of [0.896, 2.566, 4.236]) b.bar(0xe2e6de, shape((i - 1) / 12, x), shape(i / 12, x), 0.037)
    }
  }
  surface(k.group, points, [], indices, cloth).castShadow = true
  seat(k, 2.497, 0.792, 2.264, 0, true)
}

function suanbo(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.terra, -1.325, -0.18, 6.5, 3.066)
  // The mapped access street runs obliquely in front of the steps.
  // Terminate on its edge instead of paving through the white lane lines.
  const edge = (x: number) => v(x, -0.088, 4.64 - 1.104 * x)
  const start = (x: number) => v(x, 0, 1.322)
  const left = -1.727,
    right = 1.589
  surface(
    k.group,
    [...start(left).toArray(), ...edge(left).toArray(), ...start(right).toArray(), ...edge(right).toArray()],
    [0, 0, 0, 2.1, 1.36, 0, 1.36, 0.669],
    [0, 1, 2, 2, 1, 3],
    surfaces.terra,
  )
  k.clear(0, 2.724, 3.56, 3.74)
  cycleStand(k, -2.233, -0.684, 4)
  photovoltaic(k, 0.699, -0.561)
  // Match the level of the open stage behind the stamp cabinet.
  const level = 192.382 - k.world(0, 0).y
  const a = -0.051
  for (let i = 0; i < 6; i++) {
    const h = ((i + 1) * level) / 6
    b.box(surfaces.rock, v(1.794, h / 2 - 0.101, -1.411 - i * 0.393), 1.909, h + 0.178, 0.414, a)
    b.box(surfaces.pier, v(1.794, h - 0.034, -1.411 - i * 0.393), 1.922, 0.068, 0.424, a)
    d.shadow(v(1.79, h, -1.511 - i * 0.393), 1.89, 0.135, a, 0.42, 0.068)
  }
  k.floor(surfaces.ochre, 1, -4.584, 3.5, 2.266, level - 0.014)
  b.box(surfaces.rock, v(-1.99, 0.331, -2.298), 5.611, 1.014, 1.836)
  b.box(surfaces.grass, v(-1.99, 0.867, -2.314), 5.558, 0.133, 1.722)
  garden(k, -2.002, -2.299, 9, 0.928, 0.585, 0.442)
  for (let i = 0; i < 14; i++) {
    const x = -4.581 + i * 0.389
    for (let j = 0; j < 3; j++)
      d.rock(
        v(x + (j % 2) * 0.072, 0.126 + j * 0.243, -1.418),
        0.211,
        () => 0.5 + 0.342 * Math.sin(i * 2 + j),
      )
  }
  k.clear(-1.004, -1.944, 6.954, 4.4)
}

function pass(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.concrete, -1.83, -3.295, 6.684, 10.844, 0, 3.067)
  photovoltaic(k, -0.716, -0.726)
  garden(k, 2.727, -0.923, 4, -0.015, 0.611, 0.842)
  garden(k, -6.194, -2.225, 4, -0.037, 0.527, 0.723)
  for (let i = 0; i < 5; i++) {
    const x = 1.685 + 0.243 * i,
      z = -2.835 - i * 1.237
    piece(k.group, new T.CylinderGeometry(0.194, 0.168, 0.342, 12), 0x484540, v(x, 0.053, z))
    d.model('bilberry-bush2', v(x, 0.203, z), 0.549, 2.061 * i, 0xbfc775, true, 0.779)
    d.shadow(v(x, -0.02, z), 0.412, 0.426, 0, 0.39, 0.191)
  }
  cycleStand(k, 3.553, -2.222, 4, -0.104)
  parkedCycle(k, 3.179, -2.018, -0.093, 0.363)
  b.bar(steel, v(1.329, -0.196, -6.674), v(1.329, 2.152, -6.674), 0.036)
  certificationBadge(k, v(1.329, 2.164, -6.626), 0.854)
  for (let i = 0; i < 5; i++) {
    const x = -5.62 + i * 0.521
    b.rock(v(x, -0.08, -3.315), 0.329, () => 0.373 + 0.115 * Math.sin(i))
  }
}

function buljeong(k: CenterKit) {
  const { b, d } = k
  // Raised trackside terrace. Avoid burying its rear edge in the embankment.
  k.floor(surfaces.concrete, 0.485, 0.598, 10.75, 4.449, 0, 2.979)
  k.apron(surfaces.concrete, -1.76, 1.414, 2.822, 0, 2.979)
  photovoltaic(k, 0.786, -0.846)
  for (const x of [0.866, 3.86]) {
    for (const z of [-1.228, 1.266]) {
      b.box(surfaces.timber, v(x, 1.189, z), 0.137, 2.378, 0.136)
      b.box(iron, v(x, 0.111, z), 0.164, 0.222, 0.166)
      d.shadow(v(x, 0, z), 0.178, 0.186)
      for (const y of [0.061, 0.154]) d.bar(steel, v(x, y, z + 0.082), v(x, y, z + 0.1), 0.014)
      b.beam(0xa27951, v(x, 1.785, z), v(x + (x < 2 ? 0.432 : -0.432), 2.269, z), 0.092, 0.116)
    }
  }
  for (const z of [-1.228, 1.266]) b.box(surfaces.deck, v(2.352, 2.37, z), 3.842, 0.174, 0.147)
  for (let i = 0; i < 15; i++) {
    const x = 0.718 + i * 0.237
    b.box(surfaces.deck, v(x, 2.527), 0.104, 0.178, 3.405)
    d.box(0x7c5d38, v(x, 2.597, 1.704), 0.092, 0.036, 0.012)
  }
  seat(k, 2.32, -0.792, 2.26)
  seat(k, 2.32, 1.041, 2.26)
  b.box(surfaces.pier, v(-2.06, 0.064, -0.185), 2.257, 0.136, 2.122)
  const stone = solid(0xbcbcb2, 0.872)
  b.box(stone, v(-2.06, 0.233, -0.194), 0.79, 0.22, 0.732)
  b.box(0x95958a, v(-2.06, 0.509, -0.194), 0.43, 0.47, 0.414)
  piece(k.group, new T.CylinderGeometry(0.721, 0.484, 0.144, 8), stone, v(-2.06, 0.796, -0.194))
  piece(k.group, new T.CylinderGeometry(0.216, 0.366, 0.31, 12), stone, v(-2.06, 1.016, -0.194))
  piece(k.group, new T.SphereGeometry(0.167, 12, 8), stone, v(-2.06, 1.209, -0.194))
  d.bar(steel, v(-2.06, 0.999, -0.017), v(-2.06, 0.999, 0.201), 0.026)
  d.bar(steel, v(-2.06, 0.996, 0.201), v(-2.06, 0.953, 0.201), 0.022)
}
function sangpung(k: CenterKit) {
  k.floor(surfaces.ochre, -1.584, -0.147, 6.082, 1.996)
  k.floor(surfaces.ochre, -0.861, 1.134, 3.018, 0.574, -0.006)
  k.deck(-2.243, -3.487, 4.872, 5.106, 0.371)
  for (let i = 0; i < 2; i++) {
    const y = (i + 1) * 0.124
    k.b.box(0x695441, v(-2.39, 0.061 * i, -0.337 - 0.392 * i), 4.153, y + 0.112, 0.404)
    k.b.box(surfaces.deck, v(-2.39, y - 0.024, -0.337 - 0.392 * i), 4.161, 0.048, 0.401)
  }
  rail(k, -4.604, -5.89, 0.156, -5.89, 0.371, 'pickets')
  rail(k, 0.1, -5.89, 0.1, -1.209, 0.371, 'pickets')
  rail(k, -4.604, -5.89, -4.604, -1.209, 0.371, 'pickets')
  seat(k, -1.447, -4.992, 2.159, 0.371, true)
  k.b.box(0x797975, v(-0.875, 0.328, 0.072), 0.426, 0.656, 0.456)
  k.b.box(0x3c4343, v(-0.875, 0.694, 0.072), 0.481, 0.094, 0.482)
  k.d.box(0x292a27, v(-0.875, 0.743, 0.072), 0.318, 0.011, 0.324)
  k.signs.label('비우기', '#f7f3e2', '#757569', 157, 55)(v(-0.873, 0.476, 0.316), 0.345, 0.113)
  parkedCycle(k, -2.685, 0.591, 0.012, -1.47)
  sapling(k, 1.054, -1.415, 4.526, -0.222)
}
export const saejaeSites = [binae, tangeum, suanbo, pass, buljeong, sangpung]
