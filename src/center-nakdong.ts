import * as T from 'three'
import { solid, surfaces } from './assets'
import { piece, v } from './geometry'
import { type CenterKit, halfPi, ink, iron, steel, tau } from './center-kit'
import { cycleStand, rail, sapling, seat } from './center-fittings'

function sangju(k: CenterKit) {
  k.floor(surfaces.terra, -0.917, 0.356, 4.196, 2.94)
  cycleStand(k, -1.677, -0.609, 3)
  rail(k, -3.017, -0.981, 0.758, -0.981, 0.08, 'aluminium')
  k.b.box(surfaces.concrete, v(-1.114, 0.128, -1.08), 3.895, 0.257, 0.232)
  k.deck(2.46, -0.105, 2.695, 2.246, 0.442)
  for (let j = 0; j < 2; j++) {
    const c = 0.146 * (j + 1)
    k.b.box(surfaces.deck, v(2.458, c * 0.49, 1.501 - 0.347 * j), 2.695, c, 0.379)
    k.d.box(0xe0d1b2, v(2.464, c, 1.673 - 0.347 * j), 2.677, 0.017, 0.049)
  }
  rail(k, 1.193, -1.023, 3.728, -1.023, 0.441, 'aluminium')
  rail(k, 3.712, -1.025, 3.712, 0.879, 0.441, 'aluminium')
}
function nakdan(k: CenterKit) {
  const { b, d, signs } = k
  k.floor(surfaces.pavers, -0.81, 0.437, 6.362, 2.182)
  k.apron(surfaces.pavers, -2.914, 1.112, 1.528)
  // Two flights on the embankment. Pale stone coping continues through
  // the inter-flight landing and the upper flight turns into the slope.
  const granite = solid(0xafaead, 0.88)
  const cap = solid(0xbebdb9, 0.77)
  const flight = (height: number, z: number, count: number, rise: number, tread: number) => {
    for (let j = 0; j < count; j++) {
      const y = height + (j + 1) * rise,
        centre = z - j * tread
      const base = Math.min(y - 0.25, k.bed(-2.16, centre) - 0.22)
      b.box(granite, v(-2.159, (y + base) / 2, centre), 2.435, y - base, tread + 0.016)
      b.box(cap, v(-2.159, y - 0.022, centre + 0.014), 2.465, 0.044, tread + 0.014)
      d.box(0xa3a299, v(-2.159, y - 0.004, centre + tread * 0.4), 2.402, 0.016, 0.028)
      d.shadow(v(-2.159, y, centre - tread * 0.439), 2.449, 0.093, 0, 0.291, 0.064)
    }
    const end = z - (count - 1) * tread
    for (const x of [-3.543, -0.797]) {
      b.box(granite, v(x, height + 0.193, z + 0.066), 0.289, 0.666, 0.441)
      b.beam(
        cap,
        v(x, height + 0.36, z + tread * 0.5),
        v(x, height + 0.36 + count * rise, end - tread * 0.5),
        0.321,
        0.125,
      )
      b.beam(
        granite,
        v(x, height - 0.203, z + tread * 0.5),
        v(x, height + count * rise - 0.203, end - tread * 0.5),
        0.291,
        1.096,
      )
    }
    k.clear(-2.159, (z + end) * 0.5, 3.224, count * tread)
  }
  flight(0, -0.123, 13, 0.18, 0.367)
  k.floor(surfaces.pavers, -2.156, -5.374, 3.143, 1.36, 2.342)
  for (const x of [-3.543, -0.797]) b.box(granite, v(x, 2.37, -5.361), 0.319, 0.718, 1.461)
  flight(2.34, -6.21, 18, 0.169, 0.322)
  k.floor(surfaces.pavers, -2.156, -12.574, 3.244, 1.566, 5.383)
  for (const x of [0.784, 1.566]) {
    b.bar(steel, v(x, -0.012, -0.431), v(x, 1.823, -0.431), 0.024)
    d.box(steel, v(x, 0.049, -0.431), 0.054, 0.083, 0.481)
  }
  b.box(steel, v(1.178, 1.051, -0.431), 0.799, 1.515, 0.05)
  signs.print(185, 361, (c) => {
    c.fillStyle = '#f7faed'
    c.fillRect(0, 0, 185, 361)
    ink(c, '↰', 92, 77, 114, '#d94842', 148)
    ink(c, '50 m', 92, 153, 39, '#2c4662', 153)
    c.fillStyle = '#90c4e0'
    c.fillRect(0, 187, 185, 24)
    ink(c, '마애불', 93, 254, 47, '#2c5687', 156)
    ink(c, '낙단보', 92, 318, 28, '#347580', 157)
  })(v(1.178, 1.059, -0.4), 0.774, 1.483)
  b.box(0xecbe42, v(-2.723, 2.537, -4.994), 0.374, 0.41, 0.076)
  signs.label('매점', '#35291d', '#edc34b', 130, 63)(v(-2.723, 2.599, -4.945), 0.327, 0.171)
}
function gumi(k: CenterKit) {
  k.deck(0.969, 0.161, 5.689, 3.707)
  k.apron(surfaces.deck, -1.802, 3.734, 2.014)
  rail(k, -1.772, -1.591, 3.71, -1.591)
  rail(k, -1.769, -1.591, -1.769, 1.842)
  for (let j = 0; j < 3; j++) {
    const x = 1.103 + j * 0.852
    k.b.box(steel, v(x, 0.053, -0.496), 0.817, 0.098, 0.721, 0, true)
    for (const s of [-1, 1]) k.b.box(iron, v(x + s * 0.378, 0.436, -0.795), 0.063, 0.792, 0.118, 0, true)
    for (let i = 0; i < 7; i++)
      k.d.box(0x5a6265, v(x, 0.173 + i * 0.091, -0.798), 0.773, 0.05, 0.064, 0, true)
    for (const t of [-1, 1]) {
      k.b.box(0x858f92, v(x + t * 0.086, 0.279, -0.519), 0.055, 0.434, 0.533, 0, true)
      k.d.box(steel, v(x + t * 0.086, 0.522, -0.519), 0.075, 0.061, 0.534, 0, true)
    }
    k.d.shadow(v(x, 0.007, -0.491), 0.852, 0.734, 0, 0.48, 0.19)
  }
}

function chilgok(k: CenterKit) {
  const { b, d } = k
  k.deck(-3.528, 0.244, 10.68, 3.331)
  k.apron(surfaces.deck, -5.559, 1.659, 1.906)
  const wall = solid(0xb3b5b2, 0.488, 0.11)
  b.box(wall, v(-3.606, 1.601, -1.471), 10.793, 3.622, 0.229)
  b.box(0xd8d6c9, v(-3.554, 3.411, 0.081), 11.001, 0.547, 4.091)
  b.box(0x949895, v(-3.546, 3.378, 2.131), 11.043, 0.426, 0.086)
  for (const x of [-8.679, -4.972, 1.471]) {
    b.bar(0xe4e3d9, v(x, 0, 1.615), v(x, 3.229, 1.615), 0.186)
    b.bar(0x818686, v(x, 0, 1.615), v(x, 0.131, 1.615), 0.192)
    d.shadow(v(x, 0, 1.615), 0.421, 0.415)
  }
  for (let i = 0; i < 10; i++) {
    const x = -8.303 + i * 1.039
    d.box(0x888982, v(x, 1.52, -1.342), 0.021, 3.178, 0.034)
    for (let j = 0; j < 4; j++) {
      d.box(0xb6b8b2, v(x, 3.142, -1.279 + j * 0.936), 0.989, 0.037, 0.861)
      if (i % 3 === 0 && j === 2) d.bar(0xebe7da, v(x, 3.102, 0.612), v(x, 3.136, 0.612), 0.134)
    }
  }
  for (const y of [0.38, 1.233, 2.086, 2.939]) d.box(0x8e908a, v(-3.553, y, -1.337), 10.627, 0.017, 0.031)
  for (const x of [-6.524, -4.37, -2.219]) seat(k, x, -0.861, 1.944)
  for (let i = 0; i < 17; i++) {
    const x = -8.79 - i * 0.292
    b.box(surfaces.deck, v(x, 0.184 + i * 0.186, 0.755), 0.307, 0.074, 1.467)
  }
  for (const z of [0.065, 1.444]) {
    b.beam(iron, v(-8.666, 0.066, z), v(-13.65, 3.249, z), 0.125, 0.232)
    b.bar(steel, v(-8.666, 1.106, z), v(-13.65, 4.259, z), 0.047)
    for (let i = 0; i <= 8; i++)
      d.bar(
        steel,
        v(-8.792 - i * 0.588, 0.166 + i * 0.37, z),
        v(-8.792 - i * 0.588, 1.156 + i * 0.37, z),
        0.031,
      )
  }
}

function gangjeong(k: CenterKit) {
  const { b, d, signs } = k
  k.floor(surfaces.pavers, 1.264, 0.158, 8.002, 4.602, 0.001, 2.164)
  k.apron(surfaces.pavers, -2.653, 4.956, 2.459, 0.001, 2.164)
  for (let i = 0; i < 19; i++)
    for (let j = 0; j < 9; j++) {
      if ((i + 2 * j) % 4 !== 1) continue
      d.box(0xd6d4bf, v(-2.428 + i * 0.406, 0.004, -1.806 + j * 0.481), 0.331, 0.008, 0.119)
    }
  const wall = 0xc3c2b6
  b.box(0x525250, v(2.429, 0.079, -0.232), 3.284, 0.146, 1.811)
  b.box(wall, v(2.429, 1.173, -0.269), 3.263, 2.117, 1.674)
  b.box(0xe5e3d6, v(2.429, 2.194, -0.229), 3.421, 0.284, 1.878)
  b.box(0x284581, v(2.429, 2.388, -0.214), 3.432, 0.361, 1.926)
  b.shadow(v(2.467, 0.004, -0.076), 3.326, 1.808, 0, 0.716, 0.191)
  signs.print(748, 83, (c) => {
    const grad = c.createLinearGradient(0, 0, 748, 60)
    grad.addColorStop(0, '#1b3981')
    grad.addColorStop(1, '#3768a8')
    c.fillStyle = grad
    c.fillRect(0, 0, 748, 83)
    c.fillStyle = '#d69743'
    c.beginPath()
    c.moveTo(369, 83)
    c.quadraticCurveTo(516, 3, 606, 7)
    c.lineTo(468, 83)
    c.fill()
    ink(c, '강정고령보', 112, 42, 43, '#fff', 198)
    ink(c, '종합안내소', 617, 29, 36, '#fff', 207)
    ink(c, 'INFORMATION', 618, 61, 17, '#ddf5ff', 196)
  })(v(2.429, 2.387, 0.755), 3.403, 0.355)
  for (const [x, w, h] of [
    [2.597, 1.641, 1.023],
    [3.731, 0.522, 1.34],
  ]) {
    b.box(0xe3e5df, v(x, 1.646, 0.624), w + 0.08, h + 0.057, 0.116)
    b.box(0x495c65, v(x, 1.636, 0.7), w, h, 0.055)
    d.box(0x939da0, v(x, 1.746, 0.749), w, 0.043, 0.041)
  }
  b.box(0xd9dacc, v(2.572, 1.549, 0.734), 0.064, 0.966, 0.073)
  b.box(steel, v(2.774, 1.177, 0.794), 1.833, 0.069, 0.413)
  d.box(0xb0b9b7, v(2.621, 1.957, 0.737), 1.551, 0.26, 0.054)
  signs.label('국토종주 자전거길', '#3a5564', '#d1d7d0', 351, 62)(v(2.616, 1.955, 0.768), 1.503, 0.211)
  signs.label('안내', '#2f5074', '#f5f0de', 126, 76)(v(3.72, 1.586, 0.737), 0.366, 0.233)
  // The wheel is a three-quarter metal screen with four genuine tapered
  // openings in front of a dark backing, not an image of the kiosk.
  const cx = 1.735,
    cy = 1.129,
    r = 1.094
  const wheel = new T.Shape()
  wheel.moveTo(0, 0)
  wheel.lineTo(0, r)
  wheel.absarc(0, 0, r, halfPi, tau, false)
  wheel.closePath()
  const window = solid(0x26323a, 0.297, 0.46)
  const back = piece(
    k.group,
    new T.CircleGeometry(1.032, 36, halfPi, 1.5 * Math.PI),
    window,
    v(cx, cy, 0.732),
  )
  back.castShadow = false
  const rim = (a: number, r: number, z = 0.858) => v(cx + r * Math.cos(a), cy + r * Math.sin(a), z)
  for (let i = 0; i < 4; i++) {
    const a = 2.41 + 1.006 * i
    const aperture = new T.Path()
    const pts = [rim(a - 0.197, 0.825), rim(a - 0.232, 0.331), rim(a + 0.232, 0.331), rim(a + 0.197, 0.825)]
    pts.forEach((q, j) => {
      if (!j) aperture.moveTo(q.x - cx, q.y - cy)
      else aperture.lineTo(q.x - cx, q.y - cy)
      d.bar(0xd6d3c9, q, pts[(j + 1) % 4], 0.017)
    })
    aperture.closePath()
    wheel.holes.push(aperture)
  }
  piece(
    k.group,
    new T.ExtrudeGeometry(wheel, {
      depth: 0.072,
      bevelSize: 0.006,
      bevelThickness: 0.008,
      bevelSegments: 1,
      curveSegments: 28,
    }),
    0xb98456,
    v(cx, cy, 0.784),
  )
  for (let i = 0; i < 48; i++) {
    const a = halfPi + (i * tau) / 64
    b.bar(0xe1d9c9, rim(a, 1.028), rim(a + tau / 64, 1.028), 0.029)
  }
  b.bar(steel, v(cx, cy, 0.853), v(cx, cy, 0.887), 0.168)
  d.bar(0xe1e4dd, v(cx, cy, 0.882), v(cx, cy, 0.908), 0.142)
  d.bar(0x327392, v(cx, cy, 0.9), v(cx, cy, 0.917), 0.053)
  // The return bend runs just behind the information office. Keep even
  // the outer leaves and timber stays on the island inside the turn.
  for (let i = 0; i < 5; i++) {
    const x = -1.874 + i * 1.893,
      z = -3.87 + 0.23 * Math.sin(8 * i)
    sapling(k, x, z, 4.12 + 0.48 * Math.sin(i), k.bed(x, z), i % 2 === 0)
  }
}
function dalseong(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.concrete, -1.014, 0.067, 3.821, 1.966)
  k.apron(surfaces.concrete, -2.93, 0.9, 1.05, 0)
  cycleStand(k, -1.797, -0.143, 3)
  sapling(k, -3.697, -2.343, 5.514, k.bed(-3.697, -2.343))
  const x = 2.47,
    z = -10.48
  const h = k.bed(x, z) + 0.107
  k.floor(surfaces.ochre, x, z, 12.77, 7.14, h)
  b.box(0x67665c, v(x, h + 0.393, z), 1.208, 0.786, 1.19)
  b.box(0x65645d, v(x, h + 4.142, z), 0.797, 7.103, 0.786)
  for (let i = -3; i <= 3; i++)
    for (const s of [-1, 1]) {
      d.box(steel, v(x + 0.121 * i, h + 4.142, z + s * 0.427), 0.026, 7.067, 0.041, 0, true)
      d.box(steel, v(x + s * 0.427, h + 4.142, z + 0.121 * i), 0.045, 7.067, 0.023, 0, true)
    }
  for (let i = 0; i < 49; i++) {
    d.box(i % 3 === 0 ? 0x99755a : 0x95948b, v(x, h + 0.795 + i * 0.14, z), 0.856, 0.021, 0.855, 0, true)
  }
  b.box(0x8d8d80, v(x, h + 7.762, z), 1.122, 0.181, 1.056, 0, true)
  b.bar(0xcdd5ce, v(x, h + 5.197, z + 0.436), v(x, h + 5.197, z + 0.512), 0.254)
  for (let j = 0; j < 3; j++)
    d.bar(
      0xb7bfb7,
      v(x - 0.262 + j * 0.231, h + 5.284, z + 0.489),
      v(x + j * 0.231, h + 4.756, z + 0.489),
      0.043,
    )
}

function hapcheon(k: CenterKit) {
  const { b, d } = k
  k.floor(surfaces.ochre, -1.145, 0.306, 4.662, 2.921, 0, 1.963)
  cycleStand(k, -2.352, -0.532, 3)
  // A single folding visitor chair beside the rail, with the tubular
  // scissor legs, backrest and warm ochre seat in the site photograph.
  const x = -1.23,
    z = 0.479
  for (const s of [-1, 1]) {
    const a = x + s * 0.221
    for (const t of [-1, 1])
      d.bar(steel, v(a, 0.052, z + t * 0.248), v(a, 0.491, z - t * 0.157), 0.016, false, true)
    b.bar(steel, v(a, 0.482, z - 0.143), v(a, 0.971, z - 0.235), 0.017, false, true)
    b.bar(steel, v(a, 0.039, z - 0.224), v(a, 0.04, z + 0.228), 0.017, false, true)
    d.bar(iron, v(a, 0.042, z + 0.212), v(a, 0.042, z + 0.277), 0.021)
  }
  b.box(0xa37856, v(x, 0.491, z), 0.463, 0.059, 0.413)
  b.beam(0xa77d62, v(x, 0.611, z - 0.16), v(x, 0.952, z - 0.244), 0.448, 0.057)
  d.shadow(v(x, 0.004, z), 0.491, 0.48, 0, 0.482, 0.141)
}

function haman(k: CenterKit) {
  const { b, d } = k
  // Two inclined roofs share a valley. The backless steel-ended benches
  // and ash bin follow the two views published by Haman county.
  k.floor(surfaces.ochre, -1.692, 0.357, 7.411, 3.814, 0, 2.744)
  const stand = 0x85878a
  for (let i = 0; i < 3; i++) {
    const x = -4.747 + i * 1.924
    for (const t of [-1, 1]) {
      const z = 0.074 + t * 1.156
      b.box(stand, v(x, 1.286, z), 0.146, 2.572, 0.174)
      d.box(iron, v(x, 0.042, z), 0.261, 0.084, 0.286)
      b.beam(stand, v(x, 2.616, 0.074), v(x, 2.492, 0.074 + t * 1.519), 0.154, 0.179)
      b.beam(0x777778, v(x, 2.403, z), v(x, 2.594, 0.074), 0.109, 0.081)
      d.shadow(v(x, 0, z), 0.229, 0.238)
    }
  }
  for (const x of [-3.785, -1.861]) {
    for (const t of [-1, 1]) {
      b.beam(0xa1a5a4, v(x, 2.592, 0.074), v(x, 2.469, 0.074 + t * 1.498), 1.827, 0.062)
      d.box(iron, v(x, 2.465, 0.074 + t * 1.482), 1.923, 0.083, 0.072)
      d.box(0xe6e2d7, v(x, 2.491, 0.074 + t * 0.491), 1.203, 0.036, 0.097)
    }
  }
  for (const z of [-0.737, 0.941]) {
    seat(k, -2.843, z, 3.36)
    for (const x of [-4.447, -1.252]) b.box(0x686b6c, v(x, 0.204, z), 0.123, 0.407, 0.455)
  }
  b.bar(steel, v(-3.67, 0, 0.078), v(-3.67, 0.682, 0.078), 0.334, false, true)
  d.bar(iron, v(-3.67, 0.68, 0.078), v(-3.67, 0.692, 0.078), 0.27)
  for (let i = 0; i < 9; i++) {
    const z = -1.343 + i * 0.263
    b.box(0x885b48, v(1.752, 0.665, z), 0.093, 1.315, 0.218)
    d.box(0x452c21, v(1.692, 0.645, z), 0.015, 1.206, 0.018)
  }
  b.box(0x542d22, v(1.783, 0.204, -0.292), 0.107, 0.066, 2.355)
  b.box(0x542d22, v(1.783, 1.14, -0.292), 0.107, 0.066, 2.355)
  d.shadow(v(1.769, 0, -0.287), 0.217, 2.37)
  for (const x of [-3.91, -3.12]) d.box(steel, v(x, 0.843, -1.488), 0.058, 1.673, 0.064)
  b.box(0x454b63, v(-3.512, 1.32, -1.497), 0.862, 1.351, 0.031)
  k.signs.print(211, 336, (c) => {
    c.fillStyle = '#233e85'
    c.fillRect(0, 0, 211, 336)
    ink(c, '안전하게 자전거 타기', 106, 32, 18, '#fff', 178)
    ink(c, '다섯 가지 약속', 106, 55, 21, '#fdce65', 174)
    ;['안전모 착용', '우측 통행', '보행자 보호', '신호 준수', '야간 안전등'].forEach((txt, i) => {
      ink(c, i + 1 + '    ' + txt, 104, 97 + i * 44, 18, '#e9f3ff', 159)
    })
  })(v(-3.512, 1.32, -1.472), 0.847, 1.335)
}
function yangsan(k: CenterKit) {
  k.deck(-1.912, -0.529, 5.856, 3.287)
  k.deck(-6.358, -0.126, 3.032, 2.473)
  k.apron(surfaces.deck, -7.87, 1.018, 1.11)
  rail(k, -4.748, -2.039, 0.919, -2.039)
  rail(k, 0.921, -2.03, 0.921, 0.875)
  cycleStand(k, -2.662, -1.393, 7, 0, 0.573)
}

export const nakdongSites = [sangju, nakdan, gumi, chilgok, gangjeong, dalseong, hapcheon, haman, yangsan]
