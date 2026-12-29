import * as T from 'three'
import { surfaces } from './assets'
import { piece, v } from './geometry'
import { type CenterKit, ink, iron, steel } from './center-kit'
import { cycleStand, garden, parkedCycle, photovoltaic, rail, sapling } from './center-fittings'

function westLock(k: CenterKit) {
  const { b, d, signs } = k
  const x = 1.655
  b.box(0x524136, v(x, 0.339, -0.05), 0.125, 0.996, 0.105)
  b.box(0x443933, v(x, 0.012, -0.05), 0.229, 0.053, 0.157)
  for (let i = 0; i < 5; i++) {
    const y = 0.708 + i * 0.114
    b.box(0x4b3831, v(x, y, -0.013 - i * 0.028), 1.31, 0.112, 0.056)
  }
  signs.print(504, 221, (c) => {
    ink(c, '633 km 종주길', 283, 48, 34, '#fff8df', 400)
    c.strokeStyle = '#6aaebf'
    c.lineWidth = 7
    c.beginPath()
    c.moveTo(52, 14)
    c.lineTo(104, 39)
    c.lineTo(63, 62)
    c.stroke()
    c.fillStyle = '#d2b696'
    c.fillRect(23, 85, 458, 2)
    ink(c, '인천에서 부산까지', 252, 125, 26, '#f5f1e5', 433)
    ink(c, '국토종주 자전거길의 출발점입니다', 252, 168, 26, '#f5f1e5', 457)
  })(v(x, 0.936, -0.012), 1.28, 0.56, 0, -0.242)
  d.shadow(v(x, 0, -0.05), 0.27, 0.146, 0, 0.56, 0.17)
  garden(k, 1.23, -1.467, 8, -0.148, 0.597, 0.864)
  // The start plaza already has the sea fence, shelterbelt and a bike.
  for (let i = 0; i < 4; i++) {
    const x = -0.67 + i * 1.32
    b.bar(0x8f775a, v(x, -0.52, -2.76), v(x, 2.548, -2.76), 0.047)
    d.bar(0x554e42, v(x, 2.18, -2.76), v(x, 2.262, -2.76), 0.066)
  }
  b.bar(0x876947, v(-0.94, 2.206, -2.725), v(3.46, 2.206, -2.725), 0.036)
}

function hangangLock(k: CenterKit) {
  k.floor(surfaces.terra, 0, 0.343, 1.878, 2.411)
  k.floor(surfaces.pavers, 0, 2.246, 7.42, 1.405, 0.003)
  k.apron(surfaces.pavers, -1.05, 1.052, 2.947, 0.003)
  rail(k, -4.13, -1.702, 4.028, -1.702, -0.08, 'slats')
  const { b } = k
  for (let x = -4.13; x < 4.1; x += 1.6316) b.box(0x5b4636, v(x, -0.397, -1.702), 0.118, 0.679, 0.118)
  sapling(k, 1.72, -0.89, 4.862, -0.061)
  sapling(k, -2.934, -1.028, 4.521, -0.06)
  parkedCycle(k, -1.023, 1.811, -0.024, -1.17)
}

function yeouido(k: CenterKit) {
  k.floor(surfaces.pavers, 0, 0.088, 6.28, 2.735, 0, 1.49)
  k.apron(surfaces.pavers, -3.14, 3.14, 1.455, 0, 1.49)
  // The plane tree is overlain with drooping shoots at the crown edge.
  const { b, d } = k
  const x = -1.728,
    z = -1.204
  b.model('plane-tree2', v(x, -0.34, z), 6.435, 2.502, 0xaaa877, true, 1.19)
  b.bar(0x635444, v(x, -0.24, z), v(x + 0.177, 1.459, z), 0.132)
  b.bar(0x5c4c39, v(x + 0.177, 1.374, z), v(x + 1.57, 2.972, z - 0.288), 0.074)
  for (let i = 0; i < 6; i++) {
    const a = i * 0.84
    d.model(
      'hanging-vine-curtain1',
      v(x + 2.08 * Math.cos(a), 2.05 + 0.23 * Math.sin(i * 4), z + 1.972 * Math.sin(a)),
      1.65 + 0.34 * Math.sin(i * 6.7),
      -a,
      0xccc585,
      false,
      0.64,
    )
  }
  d.shadow(v(x, 0, z), 0.55, 0.49, 0, 0.69, 0.26)
}

function ttukseom(k: CenterKit) {
  k.floor(surfaces.pavers, 0, 0.672, 12.23, 7.214, 0, 2.267)
  k.apron(surfaces.pavers, -3.3, 3.3, 4.279, 0, 2.267)
  for (let i = -4; i < 5; i++)
    for (let j = -2; j <= 3; j++) {
      if (!(i + j) || (i + j) % 3 !== 0) continue
      k.b.box(surfaces.terra, v(i * 1.219, -0.019, j * 1.201), 1.184, 0.045, 1.19)
    }
  for (let i = 0; i < 3; i++) {
    const x = -2.479 - i * 1.43
    piece(k.group, new T.CylinderGeometry(0.54, 0.289, 0.485, 16), 0xb4c3b9, v(x, 0.242, -0.851))
    k.b.bar(0x514b39, v(x, 0.478, -0.851), v(x, 0.515, -0.851), 0.495)
    k.b.model('juniper-shrub2', v(x, 0.428, -0.851), 0.439, i, 0xaed46e, true, 1.35)
    k.d.model('wildflower-patch2', v(x, 0.511, -0.851), 0.354, i, 0xffccb5, false)
    k.d.shadow(v(x, 0, -0.851), 0.74, 0.74, 0, 0.61, 0.31)
  }
  parkedCycle(k, -2.174, 0.241, 0, -1.31)
}

function gwangnaru(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.pavers, -0.27, 0.145, 5.79, 3.254, 0, 1.671)
  k.apron(surfaces.pavers, -3.165, 2.625, 1.772, 0, 1.671)
  garden(k, 1.691, -0.648, 3, 0, 0.58, 0.589)
  b.bar(steel, v(-1.944, -0.14, -0.789), v(-1.944, 4.481, -0.789), 0.055)
  b.box(0x3d464c, v(-1.944, 4.452, -0.631), 0.29, 0.106, 0.587)
  d.box(0xe6e5d8, v(-1.944, 4.39, -0.631), 0.232, 0.024, 0.519)
  d.box(0x616665, v(-1.944, 0.083, -0.789), 0.284, 0.166, 0.275)
  for (let i = 0; i < 4; i++) d.box(0xaba597, v(-2.733 + 0.247 * i, 0.003, -0.1), 0.164, 0.017, 0.084)
  b.box(0x424a4a, v(-2.99, 0.005, 0.514), 0.191, 0.016, 0.519)
  for (let i = 0; i < 11; i++) d.box(steel, v(-2.99, 0.017, 0.28 + i * 0.047), 0.172, 0.011, 0.014, 0, true)
}

function neungnae(k: CenterKit) {
  k.floor(surfaces.concrete, -0.795, 0.117, 7.23, 2.781)
  k.apron(surfaces.concrete, -4.41, 2.82, 1.507)
  photovoltaic(k, 0.696, -0.702)
  cycleStand(k, -2.407, -0.6, 5)
  parkedCycle(k, -1.832, -0.035)
  const { b, d, signs } = k
  const x = -2.414,
    z = -1.12
  b.bar(iron, v(x, 0, z), v(x, 3.222, z), 0.054)
  d.bar(0xebe8d9, v(x, 3.071, z), v(x, 3.358, z), 0.116)
  for (let i = 0; i < 4; i++) d.bar(iron, v(x, 3.082 + i * 0.062, z), v(x, 3.103 + i * 0.062, z), 0.152)
  b.bar(iron, v(x, 3.361, z), v(x, 3.413, z), 0.204)
  b.box(0x805633, v(x - 0.28, 0.961, z), 0.133, 1.922, 0.131)
  const labels = ['능내역 광장쉼터', '정약용 유적지', '팔당댐']
  labels.forEach((title, i) => {
    const q = i === 0 ? -1 : 1,
      y = 1.859 - i * 0.225,
      xx = x - 0.28 + q * 0.291
    b.box(0x503321, v(xx, y, z + 0.11), 0.961, 0.191, 0.059)
    d.beam(0x604228, v(xx + q * 0.477, y - 0.088, z + 0.105), v(xx + q * 0.563, y, z + 0.105), 0.049, 0.03)
    d.beam(0x604228, v(xx + q * 0.477, y + 0.088, z + 0.105), v(xx + q * 0.563, y, z + 0.105), 0.049, 0.03)
    signs.label(
      (q < 0 ? '←  ' : '') + title + (q > 0 ? '  →' : ''),
      '#fcf6de',
      '#503622',
      358,
      65,
    )(v(xx, y, z + 0.141), 0.951, 0.18)
  })
}

function yangpyeong(k: CenterKit) {
  const { b, d, signs } = k
  k.floor(surfaces.asphalt, 0.357, -0.518, 9.524, 5.391, 0, 2.6)
  k.apron(surfaces.asphalt, -4.4, 4.36, 2.177, 0, 2.6)
  k.floor(surfaces.deck, 0, 0, 1.44, 1.396, 0.008, 1.42)
  b.box(0x2a3537, v(2.352, 1.37, -0.452), 1.938, 1.322, 0.075)
  for (const x of [1.784, 2.921]) {
    b.box(iron, v(x, 0.398, -0.452), 0.102, 0.796, 0.103)
    b.box(steel, v(x, 0.086, -0.452), 0.355, 0.172, 0.452)
    d.shadow(v(x, 0, -0.452), 0.435, 0.55)
  }
  signs.print(489, 323, (c) => {
    c.fillStyle = '#d0d99a'
    c.fillRect(0, 0, 489, 323)
    c.strokeStyle = '#879e72'
    c.lineWidth = 1.6
    for (let i = 0; i < 14; i++) {
      c.beginPath()
      for (let j = 0; j < 20; j++) c.lineTo(j * 27, 64 + 16 * i + 31 * Math.sin(i + j * 0.72))
      c.stroke()
    }
    c.strokeStyle = '#8ebbca'
    c.lineWidth = 22
    c.beginPath()
    c.moveTo(-11, 194)
    c.bezierCurveTo(133, 36, 197, 203, 274, 167)
    c.bezierCurveTo(336, 106, 372, 135, 503, 191)
    c.stroke()
    c.lineWidth = 4
    c.strokeStyle = '#cd5a36'
    c.beginPath()
    c.moveTo(-11, 168)
    c.bezierCurveTo(133, 10, 197, 178, 274, 143)
    c.bezierCurveTo(336, 82, 372, 109, 503, 167)
    c.stroke()
    c.fillStyle = '#344a6c'
    c.fillRect(0, 0, 489, 39)
    ink(c, '남한강 자전거길 안내', 245, 21, 25, '#fff', 461)
    c.fillStyle = '#5c7d34'
    c.fillRect(0, 252, 489, 71)
    ink(c, '양평자전거쉼터', 245, 287, 32, '#fff', 462)
    for (const [i, title] of ['양수리', '양평', '이포보'].entries())
      ink(c, title, 70 + i * 172, 84 + (i % 2) * 118, 20, '#293c42', 103)
  })(v(2.352, 1.37, -0.407), 1.887, 1.261)
  const solar = 0x445569
  for (let i = 0; i < 3; i++) {
    const x = -3.857 + i * 1.962
    b.box(0xdddcd2, v(x, 1.619, -1.71), 0.128, 3.236, 0.167)
    b.box(surfaces.concrete, v(x, 0.172, -1.71), 0.399, 0.344, 0.397)
    for (const s of [-1, 1]) {
      b.beam(0xd4d8d1, v(x, 2.36, -1.71), v(x, 3.19 - s * 0.192, -1.71 + s * 1.034), 0.074, 0.074)
    }
  }
  for (let i = 0; i < 6; i++) {
    const x = -4.22 + 0.962 * i
    b.beam(steel, v(x, 3.504, -3.118), v(x, 2.88, 0.335), 0.981, 0.087)
    for (let j = 0; j < 2; j++) {
      const z = -3.088 + j * 1.71,
        y = 3.553 - j * 0.308
      d.beam(solar, v(x, y, z), v(x, y - 0.294, z + 1.641), 0.916, 0.031)
    }
    d.beam(0xebe8df, v(x, 3.442, -3.117), v(x, 2.817, 0.335), 0.093, 0.087)
  }
  b.box(steel, v(-1.81, 3.171, -1.701), 5.794, 0.083, 0.105)
  for (let i = 0; i < 6; i++) b.box(0x377442, v(0.6 + i * 0.802, 0.741, -2.273), 0.065, 1.482, 0.065)
  for (let i = 0; i < 11; i++) d.box(0x5a8251, v(2.598, 0.15 + i * 0.118, -2.28), 4.023, 0.015, 0.016)
  for (let i = 0; i < 41; i++) d.box(0x458051, v(0.6 + i * 0.1, 0.743, -2.28), 0.014, 1.38, 0.012)
}

function ipo(k: CenterKit) {
  k.floor(surfaces.ochre, 0.96, 0.341, 7.42, 3.122, 0, 2.124)
  k.apron(surfaces.ochre, -2.75, 4.67, 1.902, 0, 2.124)
  garden(k, 2.14, -1.358, 8, -0.036, 0.602, 0.643)
  sapling(k, 1.662, -1.481, 4.931, -0.012)
  rail(k, -3.078, -3.172, 5.081, -3.172, -0.072, 'wood')
  k.b.bar(steel, v(2.84, -0.163, -2.026), v(2.84, 4.669, -2.026), 0.088)
  k.d.box(0x30533d, v(2.18, 3.816, -2.026), 1.827, 0.801, 0.056)
  k.signs.label('이포보', '#fff', '#246342')(v(2.18, 3.837, -1.985), 1.554, 0.434)
}
function yeoju(k: CenterKit) {
  const { b } = k
  k.floor(surfaces.pavers, -0.846, 0.416, 5.778, 3.645, 0.014, 1.932)
  k.apron(surfaces.pavers, -3.261, 1.811, 2.239, 0.014, 1.932)
  cycleStand(k, -1.754, -0.437, 3, 0.014, 0.545)
  cycleStand(k, 1.296, -0.459, 2, 0.014, 0.487)
  garden(k, -0.796, -1.766, 9, -0.021, 0.602, 0.741)
  for (let i = 0; i < 11; i++) {
    const x = -4.525 + 0.46 * i,
      z = -3.4 + Math.cos(i * 0.878) * 0.505
    b.model(
      'hazel-shrub2',
      v(x, k.bed(x, z) - 0.08, z),
      1.59 + 0.472 * Math.cos(i * 1.526),
      x,
      0xa8b789,
      true,
      1.079,
    )
  }
  b.model('sugar-maple2', v(-5.422, k.bed(-5.422, -3.592), -3.592), 6.824, 1.74, 0xc6d090, true, 0.91)
  for (const [x, z, h] of [
    [-2.563, -2.488, 4.313],
    [1.36, -2.756, 5.202],
  ]) {
    b.model('pruned-garden-pine1', v(x, k.bed(x, z) - 0.027, z), h, x, 0x9fa77f, true, 0.897)
  }
}
function gangcheon(k: CenterKit) {
  const { b } = k
  k.floor(surfaces.slab, -0.628, 0.272, 6.128, 3.941, 0, 1.93)
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 5; j++) {
      b.box(surfaces.concrete, v(-3.298 + 0.762 * i, 0.001, -1.299 + 0.783 * j), 0.716, 0.023, 0.734)
    }
  cycleStand(k, -1.967, -0.757, 4, 0.014)
  sapling(k, -2.41, -2.728, 4.86, -0.46)
  sapling(k, 2.016, -2.582, 4.295, -0.412)
}

export const hanSites = [
  westLock,
  hangangLock,
  yeouido,
  ttukseom,
  gwangnaru,
  neungnae,
  yangpyeong,
  ipo,
  yeoju,
  gangcheon,
]
