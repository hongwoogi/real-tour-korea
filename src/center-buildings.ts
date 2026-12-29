import * as T from 'three'
import { solid, surfaces, canvasTexture } from './assets'
import { buljeong } from './center-buljeong'
import { hangangLock } from './center-lock'
import { seoulMarina } from './center-marina'
import { bmxCircuit } from './center-bmx'
import { tangeum } from './center-tangeum'
import { yangsanHall } from './center-yangsan'
import { araTower } from './center-ara'
import { yangpyeongMuseum } from './center-yangpyeong'
import { ipoLookout } from './center-ipo'
import { binaeCafe } from './center-binae'
import { yeojuHall } from './center-yeoju'
import { hamanHall } from './center-haman'
import { arcMuseum } from './center-arc'
import { galleryOrigin, gallerySpine } from './ttukseom'
import { piece, surface, v } from './geometry'
import { CenterKit, halfPi, ink, steel, tau } from './center-kit'
import type { Ground } from './terrain'

// South Han River Culture Centre. OSM way 625717428 encloses both crescent
// arches and the pavilion. The tower and the arched roof are NOT two more
// tower blocks. Dimensions inside the outline follow the K-water views.
const ceramic = 0xd5d8d7
const slate = 0x3f5158
const cyan = 0x0b8a99
const panel = new T.MeshStandardMaterial({ color: 0x246075, roughness: 0.24, metalness: 0.27 })
panel.userData = { variant: 'culture-glass', glazing: 'station' }
const zinc = solid(0xc0c8c6, 0.36, 0.52)

function riverside(k: CenterKit) {
  const { b, d, group } = k
  k.floor(surfaces.terra, 0, 0, 86.2, 39.2, -0.052, 3.5, surfaces.formwork)
  k.floor(surfaces.pier, 0, 0, 49.7, 23.8, 0.08, 2.95)
  b.box(0x8e9290, v(0, 4.34), 48.24, 8.6, 21.026)
  b.box(0xbbb8ae, v(0, 9.004), 48.61, 0.436, 22.51)
  for (const side of [-1, 1]) {
    const at = (u: number, y: number, depth = 0) => v(24.25 * u, y, side * (12.62 - 2.08 * u * u + depth))
    for (let i = 0; i < 18; i++) {
      const u = i / 9 - 1,
        w = (i + 1) / 9 - 1,
        a = at(u, 0),
        c = at(w, 0)
      const yaw = -Math.atan2(c.z - a.z, c.x - a.x)
      const span = a.distanceTo(c) + 0.04
      const course = (y: number, h: number, z: number, mat: number | T.Material, depth: number) =>
        b.box(mat, at((u + w) / 2, y, z), span, h, depth, yaw)
      course(2.15, 4.229, -0.314, Math.abs(i - 8.5) < 7 ? panel : 0xb6c4c3, 0.461)
      course(4.39, 0.419, 0, ceramic, 0.92)
      course(6.02, 2.888, -0.023, panel, 0.448)
      course(7.922, 0.935, 0, ceramic, 0.85)
      course(8.78, 0.82, 0, 0xb8c2c7, 0.87)
      course(9.296, 0.206, 0, slate, 0.98)
      d.box(0xb6c1c3, at(u, 6.07, 0.225), 0.082, 2.929, 0.097, yaw)
      d.box(0xa6acae, at(u, 2.17, -0.07), 0.083, 4.16, 0.128, yaw)
      d.box(0x637b7c, at((u + w) / 2, 5.53, 0.226), span, 0.054, 0.077, yaw)
      if (i === 0 || i === 17) b.box(ceramic, at(u, 4.59, -0.11), 0.291, 8.992, 0.79, yaw)
    }
    b.box(ceramic, v(24.341 * side, 4.691, 0), 0.407, 9.23, 21.09)
    b.box(panel, v(24.57 * side, 5.67, 0), 0.111, 3.606, 18.475)

    b.box(0x54707d, v(0, 3.813, 14.202 * side), 11.84, 0.437, 3.831)
    for (const x of [-5.47, 5.47]) {
      b.bar(zinc, v(x, 0, side * 15.56), v(x, 3.89, side * 15.56), 0.128)
      d.shadow(v(x, -0.046, side * 15.56), 0.554, 0.529)
    }
    k.signs.label(
      '한강문화관',
      '#fafaf6',
      '#185275',
      450,
      81,
    )(v(0, 4.331, side * 16.149), 7.01, 1.22, side > 0 ? 0 : Math.PI)
    b.box(0xd7dddf, v(0, 4.344, 15.924 * side), 7.482, 1.338, 0.391)
    // Twin silver skins bow away from one another in plan as in the
    // oblique K-water aerial. V-shaped props carry the inner walkways.
    const arc = (t: number, dy = 0, offset = 0) => {
      const h = 1 - t * t
      return v(t * 41.31, 1.46 + 18.92 * h + dy, side * (4.723 + 8.46 * h + offset))
    }
    for (let i = 0; i < 36; i++) {
      const a = (i - 18) / 18,
        c = (i - 17) / 18
      b.beam(zinc, arc(a), arc(c), 6.281, 1.038)
      b.beam(0xe8edec, arc(a, 0, 3.064), arc(c, 0, 3.064), 0.216, 1.34)
      b.beam(slate, arc(a, -0.532, -3.024), arc(c, -0.532, -3.024), 0.186, 0.34)
      d.beam(0xaeb8bf, arc(a, 0.538, -3.03), arc(a, 0.538, 3.03), 0.05, 0.035)
    }
    for (let i = -3; i <= 3; i++) {
      const t = i * 0.153
      for (const s of [-1, 1]) {
        const foot = arc(t, -0.4)
        foot.y = 9.391
        b.bar(ceramic, foot, arc(t + s * 0.072, -0.46), 0.172)
      }
    }
    for (const s of [-1, 1]) {
      const p = arc(s)
      b.box(0xadbbbd, v(p.x, 1.158, p.z), 1.872, 2.521, 6.1)
      b.box(0xa5abad, v(p.x, 0.08, p.z), 2.424, 0.398, 6.623)
    }
  }
  // Observatory. The cladding tapers out above the support neck.
  const cx = 5.668,
    cz = -0.439
  const drum = (y: number, low: number, high: number, h: number, color: T.Material | number) => {
    piece(group, new T.CylinderGeometry(high, low, h, 32), color, v(cx, y + h * 0.5, cz))
  }
  drum(9, 3.567, 3.567, 18.336, 0xcad1d1)
  for (let i = 0; i < 20; i++) {
    const a = (i * tau) / 20
    d.box(0xa7b6b8, v(cx + 3.563 * Math.sin(a), 18.25, cz + 3.563 * Math.cos(a)), 0.034, 18.17, 0.022, a)
  }
  drum(26.94, 3.637, 3.64, 0.332, 0xd08535)
  drum(27.253, 3.65, 4.01, 1.646, 0x2c6784)
  for (let j = 0; j < 3; j++) drum(27.337 + j * 0.52, 3.926 + j * 0.113, 3.926 + j * 0.113, 0.063, zinc)
  drum(28.712, 4.067, 5.94, 0.85, ceramic)
  drum(29.548, 5.963, 6.177, 1.331, cyan)
  drum(30.873, 6.324, 6.345, 0.326, ceramic)
  for (let i = 0; i < 32; i++) {
    const a = ((i + 0.5) * tau) / 32
    const p = (r: number, h: number) => v(cx + r * Math.sin(a), h, cz + r * Math.cos(a))
    b.box(panel, p(6.28, 33.028), 1.269, 3.701, 0.694, a)
    b.beam(steel, p(6.536, 31.11), p(6.747, 34.888), 0.056, 0.088)
    d.bar(0x425c62, p(6.62, 31.928), p(6.62, 34.682), 0.036)
  }
  drum(34.787, 6.86, 6.922, 0.388, ceramic)
  drum(35.132, 6.85, 6.84, 1.254, cyan)
  drum(36.367, 6.904, 6.92, 0.404, ceramic)
  drum(36.767, 4.376, 4.11, 1.459, slate)
  for (const s of [-1, 1]) {
    b.bar(zinc, v(cx + 3.828 * s, 37, cz), v(cx + 3.828 * s, 39.53 - s * 0.646, cz), 0.148)
  }
  b.beam(ceramic, v(cx - 4.016, 40.17, cz), v(cx + 4.018, 38.86, cz), 6.44, 0.226)

  // The K-water aerial shows a darker glass ground floor and an open
  // roof terrace with slender guard rails below the pair of silver arches.
  surface(
    group,
    [-24, 9.254, 10.6, 24, 9.254, 10.6, 24, 9.254, -10.6, -24, 9.254, -10.6],
    [0, 0, 21, 0, 21, 9, 0, 9],
    [0, 1, 2, 0, 2, 3],
    surfaces.pavers,
  )
  for (const sign of [-1, 1]) {
    for (let i = -12; i < 12; i++) {
      const p = (j: number, h: number) => v(j * 2.004, 9.249 + h, sign * (12.417 - 2.055 * (j / 12) ** 2))
      for (const h of [0.467, 1.094]) b.bar(0x89979f, p(i, h), p(i + 1, h), 0.046)
      d.bar(steel, p(i, 0), p(i, 1.092), 0.041)
    }
    for (const y of [9.747, 10.331]) b.box(steel, v(sign * 24.061, y), 0.082, 0.084, 20.804)
    for (let i = 0; i <= 10; i++)
      d.box(steel, v(sign * 24.056, 9.817, -10.454 + 2.091 * i), 0.081, 1.097, 0.072)
    b.box(panel, v(-3.14, 10.891, sign * 2.416), 6.12, 3.372, 0.441)
    if (sign === 1) b.box(0xbac9c7, v(-3.13, 10.758, 0), 5.93, 3.063, 4.862)
    if (sign === 1) b.box(0x7a8988, v(-3.136, 12.667, 0), 6.733, 0.342, 6.052)
    for (const x of [-3.92, -2, 0, 2, 3.92]) {
      d.box(steel, v(x, 1.51, sign * 12.74), 0.084, 3.018, 0.131)
      if (x !== 3.92) b.box(panel, v(x + 1, 1.507, sign * 12.644), 1.909, 3.022, 0.139)
    }
    d.box(0xd9d9cf, v(0, 3.161, sign * 12.741), 8.942, 0.214, 0.423)
    for (const x of [-0.232, 0.232])
      d.bar(steel, v(x, 0.728, sign * 12.837), v(x, 1.868, sign * 12.837), 0.04)
    for (const x of [-16.184, 16.184]) {
      b.box(0xaeaaa1, v(x, 0.092, 16.174 * sign), 14.69, 0.307, 3.64)
      b.box(0x5f573a, v(x, 0.258, 16.174 * sign), 14.36, 0.051, 3.238)
      for (let i = 0; i < 3; i++) {
        const t = x - 5.022 + i * 4.914
        b.model(
          'pruned-garden-pine1',
          v(t, 0.219, sign * (16.124 + 0.375 * Math.sin(i))),
          2.759 + 0.43 * Math.cos(i * 4.87 + x),
          t * 1.562,
          0xbcca84,
          true,
          1.127,
        )
        d.shadow(v(t, 0.263, sign * 16.19), 2.25, 1.985, 0, 0.56, 0.63)
      }
      for (let i = 0; i < 7; i++)
        d.model(
          'juniper-shrub2',
          v(x - 6.11 + i * 2.037, 0.224, sign * 17.198),
          0.68 + 0.281 * Math.sin(x + i * 1.832),
          x + i,
          0xb5ce86,
          true,
          1.43,
        )
    }
    // A gently stepped lip ties the visitor terrace to the grass below.
    for (let j = 0; j < 4; j++) {
      const z = sign * (19.873 + j * 0.551)
      const h = -0.171 - j * 0.15
      b.box(surfaces.pier, v(0, h - 1.436, z), 21.8, 2.864, 0.568)
      d.box(0x9c9e98, v(0, h - 0.01, z + sign * 0.224), 21.64, 0.023, 0.062)
    }
    for (const x of [-29.422, 29.422]) {
      const base = v(x, 0, sign * 14.381)
      b.box(surfaces.pier, base, 4.164, 0.444, 3.76)
      b.model(
        'sugar-maple2',
        base.clone().add(v(0, 0.12, 0)),
        5.482 + Math.sin(x * sign) * 0.937,
        x + sign,
        0xc0d08f,
        true,
        0.807,
      )
      for (let j = 0; j < 5; j++) {
        const t = x + 4.121 * (j - 2),
          z = sign * (25.41 + 1.168 * Math.sin(j + x)),
          base = k.bed(t, z)
        b.model(
          j % 3 ? 'scots-pine2' : 'sugar-maple2',
          v(t, base - 0.05, z),
          3.589 + 0.5 * Math.cos(t * 4.95) + j * 0.37,
          t,
          0xbacb94,
          true,
          0.912,
        )
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    const p = v(-19.834 + i * 2.476, -0.07, 19.054)
    b.bar(steel, p, p.clone().add(v(0, 9.836)), 0.062)
    b.bar(steel, p, p.clone().add(v(0, 0.371)), 0.219)
  }
}

// OSM 1493317539 is a roof, open on all sides. Control points here are
// the two rim lines in metres in the local frame of the outdoor stage.
function multang(k: CenterKit) {
  const { b, d, group } = k
  const rim = [
    [-25.78, -2.28],
    [-19.69, 3.96],
    [-13.64, 9.46],
    [-8.46, 11.38],
    [-0.95, 14.14],
    [7.42, 14.53],
    [14.44, 12.91],
    [19.76, 7.09],
    [24.7, -1],
  ]
  const inner = [
    [-4.61, -16.18],
    [-2.68, -13.75],
    [-0.75, -11.36],
    [1.4, -10.25],
    [3.77, -9.17],
    [7.08, -9.37],
    [10.15, -9.59],
    [13.14, -11.23],
    [15.56, -12.62],
  ]
  const skin = solid(0xe9ebdc, 0.774)
  skin.side = T.DoubleSide
  const pts: number[] = [],
    uv: number[] = [],
    ix: number[] = []
  const point = (a: number, t: number) => {
    const j = Math.min(7, Math.floor(a)),
      q = a - j
    const mix = (i: number) => inner[i][0] * (1 - t) + rim[i][0] * t
    const z = (i: number) => inner[i][1] * (1 - t) + rim[i][1] * t
    const lift = (1 - t) * 1.55 + 2.27 * Math.sin(t * Math.PI) - 0.535 * Math.cos(a * Math.PI)
    return v(mix(j) * (1 - q) + mix(j + 1) * q, 5.817 + lift, z(j) * (1 - q) + z(j + 1) * q)
  }
  for (let i = 0; i <= 48; i++)
    for (let j = 0; j <= 16; j++) {
      const p = point(i / 6, j / 16),
        a = pts.length / 3
      pts.push(p.x, p.y, p.z)
      uv.push(i / 6, j / 16)
      if (i && j) ix.push(a - 18, a - 17, a, a - 18, a, a - 1)
      if (j && i % 6 === 0)
        b.bar(0xb7c2be, point(i / 6, (j - 1) / 16).add(v(0, -0.124)), p.clone().add(v(0, -0.124)), 0.121)
      if (i && j % 8 === 0) b.bar(0xd7dad3, point((i - 1) / 6, j / 16), p, 0.103)
      if (i && j % 4 === 0)
        d.bar(0xb8beb5, point((i - 1) / 6, j / 16).add(v(0, -0.176)), p.clone().add(v(0, -0.176)), 0.073)
    }
  surface(group, pts, uv, ix, skin).castShadow = true
  for (let i = 0; i <= 8; i += 2) {
    const c = point(i, 0.095),
      f = point(i, 0.905)
    for (const p of [c, f]) {
      const x = p.x,
        z = p.z,
        foot = Math.min(k.bed(x, z) - 0.16, -0.321)
      b.bar(0xdcdbd4, v(x, foot, z), p, 0.174)
      b.bar(0xbac3bb, v(x, foot, z), v(x, 0.451, z), 0.327)
      for (const j of [-1, 1]) {
        const q = i + j * 0.53
        if (q < 0 || q > 8) continue
        b.bar(0xc7cfc9, v(x, 2.68, z), point(q, p === c ? 0.095 : 0.905), 0.099)
      }
      d.shadow(v(x, 0, z), 0.685, 0.652, 0, 0.58, 0.186)
    }
  }
  // Radial trusses and tension rods follow the soffit seen from the
  // cabinet. The smaller red structures are the freestanding park lights.
  for (let i = 0; i <= 8; i++) {
    for (let j = 0; j < 12; j++) {
      const a = point(i, j / 12),
        c = point(i, (j + 1) / 12)
      d.bar(0xc3cbc7, a.clone().add(v(0, -0.505)), c.clone().add(v(0, -0.505)), 0.077)
      d.bar(
        0xd7d8cf,
        a.clone().add(v(0, j % 2 ? -0.505 : -0.117)),
        c.clone().add(v(0, j % 2 ? -0.117 : -0.505)),
        0.053,
      )
      if (i % 2 && j % 3 === 2) {
        const p = a.clone().add(v(0, -0.769))
        d.bar(0x595f59, a, p, 0.018)
        d.bar(0xabb7b5, p, p.clone().add(v(0, -0.171)), 0.194)
        d.bar(0xf5f4e7, p.clone().add(v(0, -0.168)), p.clone().add(v(0, -0.206)), 0.154)
      }
    }
  }
  // Skirt the fan-shaped platform to the terrain, instead of enclosing
  // the audience below a procedurally extruded building.
  for (let i = 0; i < 8; i++) {
    const a = point(i, 1.065),
      c = point(i + 1, 1.065)
    a.y = c.y = -0.748
    b.beam(surfaces.slab, a, c, 0.444, 1.486)
  }
  const apron = [...rim.map((_, i) => point(i, 1.066)), ...inner.map((_, i) => point(8 - i, -0.11))]
  const plan = apron.map((p) => new T.Vector2(p.x, p.z))
  const faces = T.ShapeUtils.triangulateShape(plan, [])
  surface(
    group,
    apron.flatMap((p) => [p.x, 0, p.z]),
    apron.flatMap((p) => [p.x / 3, p.z / 3]),
    faces.flatMap(([a, b, c]) => [a, c, b]),
    surfaces.ochre,
  )
  k.clear(1.15, -1.23, 37.1, 28.82)
  for (const x of [-9.21, 5.88, 14.14]) {
    const z = x === 5.88 ? 10.68 : 6.183
    b.bar(0x7e4437, v(x, -0.092, z), v(x, 4.321, z), 0.101)
    b.bar(0x915547, v(x, 0.011, z), v(x, 0.504, z), 0.203)
    for (let i = 0; i < 6; i++) {
      const dx = 0.144 * Math.cos((i * tau) / 6),
        dz = 0.144 * Math.sin((i * tau) / 6)
      d.bar(0x884434, v(x + dx, 0.401, z + dz), v(x + dx, 3.717, z + dz), 0.027)
      d.bar(0x884434, v(x + dx, 3.717, z + dz), v(x + dx * 0.56, 4.225, z + dz * 0.56), 0.027)
    }
    b.bar(0x7f4132, v(x, 4.22, z), v(x, 4.345, z), 0.7)
    d.bar(0xf5edde, v(x, 4.198, z), v(x, 4.24, z), 0.482)
    d.bar(0xb1acad, v(x, 4.317, z), v(x, 4.362, z), 0.624)
  }
  b.box(0x697e86, v(5.548, 1.414, -25.761), 17.341, 5.717, 5.974)
  k.floor(surfaces.pier, 5.263, -21.748, 18.756, 14.367, 0.627)
  b.box(0x39768c, v(5.353, 2.887, -22.379), 17.92, 4.197, 0.207)
  b.box(0x2d5263, v(5.353, 5.171, -22.04), 18.07, 0.55, 3.94)
  k.signs.label('수안보온천', '#fff', '#2a6272')(v(5.3, 3.48, -22.212), 5.897, 1.27)
}

// The outline of the Iwha pass rest area (way 784986597) supplies its
// alignment. Model the one-storey facade and tiled roof from the views of
// Goesan County and MOIS. The windows, roof pitch and materials are estimates.
function lodge(k: CenterKit) {
  const { b, d, group, signs } = k
  k.floor(surfaces.concrete, 0, 4.044, 21.38, 23.51, -0.221, 3.567)
  k.floor(surfaces.pier, 0, 0.281, 20.18, 13.22, 0.108, 2.417)
  const map = canvasTexture(512, 384, (c) => {
    c.fillStyle = '#d0b9a1'
    c.fillRect(0, 0, 512, 384)
    for (let i = 0; i < 24; i++)
      for (let j = -1; j < 10; j++) {
        const tone = Math.floor(18 * Math.sin(j * 125 + i * 172.107))
        c.fillStyle = 'rgb(' + (111 + tone) + ',' + (64 + tone * 0.72) + ',' + (54 + tone * 0.65) + ')'
        const x = (j + (i % 2) * 0.5) * 64,
          y = i * 16
        c.fillRect(x + 1, y + 1, 62.5, 14.6)
        c.fillStyle = '#764534'
        c.fillRect(x + 1, y + 13.3, 62.5, 1.5)
      }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  const brick = new T.MeshStandardMaterial({ map, roughness: 0.872 })
  const wall = new T.BoxGeometry(19.76, 3.453, 10.412)
  const uv = wall.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (i < 8 ? 5.74 : 10.88), uv.getY(i) * 1.787)
  piece(group, wall, brick, v(0, 1.746, -0.107)).userData.ownedSign = brick
  const facade = 5.143
  for (const s of [-1, 1]) {
    b.box(0xc7bfb0, v(0, 3.521, s * 5.587 - 0.1), 21.72, 0.197, 1.813)
    b.box(0xebe2d4, v(0, 3.686, s * 6.517 - 0.1), 21.854, 0.198, 0.129)
  }
  b.box(0x6b716e, v(0, 0.31, 5.161), 19.83, 0.397, 0.155)
  for (const [x, w] of [
    [-7.25, 3.712],
    [-2.528, 3.815],
    [2.91, 2.553],
    [5.946, 2.682],
    [8.42, 1.418],
  ]) {
    const door = x === -2.528
    const y = door ? 1.595 : 1.808,
      h = door ? 2.924 : 2.186
    b.box(0xd1ccbc, v(x, y, facade), w + 0.116, h + 0.144, 0.147)
    b.box(panel, v(x, y, facade + 0.088), w, h, 0.049)
    for (let i = 1; i < 4; i++) {
      d.box(0xcfcfc8, v(x - w * 0.5 + (w * i) / 4, y, facade + 0.142), 0.047, h, 0.067)
    }
    d.box(steel, v(x, 2.425, facade + 0.142), w, 0.043, 0.076)
    if (door) {
      for (let s of [-1, 1])
        d.bar(steel, v(x + s * 0.136, 1.156, facade + 0.222), v(x + s * 0.136, 1.581, facade + 0.222), 0.031)
      b.box(0x292927, v(x, 2.982, facade + 0.131), w, 0.38, 0.085)
      signs.label('이화령휴게소', '#f59961', '#2a211f', 380, 60)(v(x, 2.986, facade + 0.181), 2.46, 0.324)
    }
  }
  for (let j = 0; j < 3; j++)
    b.box(surfaces.pier, v(-3.416, 0.063 - j * 0.081, 7.084 + j * 0.382), 5.476, 0.113, 0.395)
  const tile = solid(0x36404a, 0.46, 0.089)
  tile.side = T.DoubleSide
  function roof(cx: number, cz: number, w: number, l: number, lift: number, base: number, ridge: number) {
    const point = (x: number, z: number, h: number) => v(cx + x, base + h, cz + z)
    const left = point(-ridge, 0, lift),
      right = point(ridge, 0, lift)
    for (let j = 0; j < 4; j++) {
      const s = j < 2 ? -1 : 1,
        side = j % 2 === 1
      const a = side ? point(s * w, -l, 0.245) : point(-w, s * l, 0.245)
      const z = side ? point(s * w, l, 0.245) : point(w, s * l, 0.245)
      const y = side ? (s < 0 ? left : right) : left
      const e = side ? y : right
      // Each clay pan curves upward at its edges and slightly at the eave.
      const pts: number[] = [],
        colors: number[] = [],
        faces: number[] = []
      const runs = Math.ceil(a.distanceTo(z) / 0.237)
      const along = (u: number, t: number) => {
        const p = a.clone().lerp(z, u).lerp(y.clone().lerp(e, u), t)
        p.y += 0.207 * (Math.pow(2 * u - 1, 8) - 1) * (1 - t) - 0.14 * Math.sin(Math.PI * t)
        return p
      }
      for (let i = 0; i <= runs * 4; i++)
        for (let m = 0; m <= 5; m++) {
          const u = i / (runs * 4),
            t = m / 5
          const p = along(u, t)
          const rib = Math.cos(i * halfPi)
          p.y += Math.max(0, rib) * 0.057 * (side ? 1 - t : 1)
          const index = pts.length / 3
          pts.push(p.x, p.y, p.z)
          const tone = 0.81 + rib * 0.107 + 0.061 * Math.sin(Math.floor(i / 4) * 21.67)
          colors.push(tone, tone, tone)
          if (i && m) faces.push(index - 7, index - 6, index, index - 7, index, index - 1)
        }
      const ceramic = tile.clone()
      ceramic.vertexColors = true
      const mesh = surface(group, pts, [], faces, ceramic, colors)
      mesh.userData.ownedEffect = true
      mesh.castShadow = true
      for (let i = 0; i < 12; i++) b.bar(0x353e45, along(i / 12, 0), along((i + 1) / 12, 0), 0.119)
      if (!side) {
        b.bar(0x3e4750, a, left, 0.142)
        b.bar(0x3e4750, z, right, 0.142)
      }
    }
    if (ridge > 0) b.bar(0x414c57, left, right, 0.163)
  }
  roof(0, -0.078, 10.906, 6.595, 2.198, 3.724, 7.5)
  roof(1.063, 6.115, 1.526, 1.454, 1.278, 3.59, 0)
  b.box(0xede5d4, v(1.087, 3.482, 6.088), 3.081, 0.283, 2.976)
  b.box(0xd7d0bd, v(1.124, 1.803, 6.711), 0.469, 3.414, 0.455)
  signs.print(72, 394, (c) => {
    c.fillStyle = '#d6c49e'
    c.fillRect(0, 0, 72, 394)
    Array.from('이화령휴게소').forEach((a, i) => ink(c, a, 36, 32 + i * 65, 53, '#604333', 61))
  })(v(1.124, 1.818, 6.951), 0.371, 2.184)
  const glass = solid(0x586e72, 0.27, 0.418)
  for (let i = 0; i < 9; i++) {
    const x = -9.355 + i * 1.174
    b.beam(glass, v(x, 3.536, 5.819), v(x, 2.816, 8.144), 1.182, 0.066)
    b.beam(steel, v(x - 0.561, 3.576, 5.83), v(x - 0.561, 2.858, 8.165), 0.067, 0.094)
    if (i % 4 === 0) b.bar(0xaaa9a1, v(x, -0.144, 7.827), v(x, 2.861, 7.827), 0.062)
  }
  b.box(0xa5aaa3, v(-4.651, 2.821, 8.142), 10.678, 0.126, 0.159)
  for (const x of [-8.465, -6.57, 0.421, 3.343]) {
    piece(k.close, new T.CylinderGeometry(0.327, 0.168, 0.376, 10), 0x574337, v(x, 0.017, 8.976))
    d.model('wildflower-patch2', v(x, 0.143, 8.976), 0.482, x, 0xfd8e59, false)
  }
}

// Paired rim points from OSM 275617366, in the local frame of the loop.
// The photographed certification booth and this building have *different*
// map pins. Never translate the structure to sit on top of the collection pin.
function jBug(k: CenterKit) {
  const { b, d, group } = k
  const path = new T.CatmullRomCurve3(gallerySpine)
  const at = (t: number, a: number, trim = 0) => {
    const p = path.getPointAt(t)
    const f = path.getTangentAt(t)
    const w = v(-f.z, 0, f.x).normalize()
    const r = 4.38 + 5.29 * Math.exp(-((t - 0.255) ** 2) / 0.046)
    const h = 3.35 + 2.891 * Math.exp(-((t - 0.239) ** 2) / 0.052)
    return p.addScaledVector(w, (r + trim) * Math.cos(a)).add(v(0, (h + trim) * Math.sin(a)))
  }
  const shell = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.468,
    metalness: 0.326,
    side: T.DoubleSide,
  })
  const pts: number[] = [],
    colors: number[] = [],
    faces: number[] = []
  const segments = 144,
    rings = 28
  for (let i = 0; i <= segments; i++)
    for (let j = 0; j <= rings; j++) {
      const a = (j * tau) / rings,
        t = i / segments
      const panel = at(t, a),
        q = pts.length / 3
      pts.push(panel.x, panel.y, panel.z)
      const variation = 0.69 + 0.08 * Math.sin(2.651 * i + 1.364 * j)
      colors.push(variation * 0.904, variation * 0.94, variation)
      if (i && j) faces.push(q - rings - 2, q - rings - 1, q, q - rings - 2, q, q - 1)
      if (j && (i % 6 === 0 || i === 1 || i === segments - 1)) {
        const from = at(t, ((j - 1) * tau) / rings, 0.014),
          to = at(t, a, 0.014)
        if (i % 18 === 0) b.bar(0x717980, from, to, 0.062)
        else d.bar(0x919a9f, from, to, 0.041)
      }
      if (i && (j === 1 || j === 12 || j === 15 || j === 26))
        d.bar(0x7a858c, at(t - 1 / segments, a, 0.037), at(t, a, 0.037), 0.024)
    }
  const mesh = surface(group, pts, [], faces, shell, colors)
  mesh.userData.ownedEffect = true
  mesh.castShadow = true
  // Inset ovoid windows follow the skin's local curvature.
  const windows = solid(0x213a47, 0.296, 0.408)
  windows.side = T.DoubleSide
  for (const [t, ang, w, h] of [
    [0.055, 0.073, 0.018, 0.378],
    [0.117, Math.PI - 0.22, 0.04, 0.621],
    [0.208, Math.PI - 0.12, 0.029, 0.417],
    [0.144, 0.117, 0.043, 0.482],
    [0.226, 1.034, 0.035, 0.335],
    [0.371, 0.128, 0.022, 0.396],
    [0.29, 0.108, 0.036, 0.463],
    [0.35, Math.PI - 0.21, 0.036, 0.489],
    [0.441, Math.PI - 0.269, 0.019, 0.463],
    [0.574, 0.041, 0.028, 0.435],
    [0.651, Math.PI - 0.194, 0.026, 0.521],
    [0.84, 0.101, 0.017, 0.357],
  ]) {
    const p = (u: number, a: number) => at(t + w * u, ang + h * a, 0.16)
    for (let j = 0; j < 32; j++) {
      const edge = (n: number) => p(Math.cos((tau * n) / 32), Math.sin((tau * n) / 32))
      const a = edge(j),
        z = edge(j + 1)
      b.bar(steel, a, z, 0.077)
    }
    // Split the glazing into curved strips to avoid chords hidden by the shell.
    const glassPoints: number[] = [],
      panels: number[] = []
    for (let i = -12; i <= 12; i++) {
      const u = i / 12,
        m = Math.sqrt(Math.max(0, 1 - u * u))
      for (let j = -4; j <= 4; j++) {
        const point = p(u, (m * j) / 4)
        const n = glassPoints.length / 3
        glassPoints.push(point.x, point.y, point.z)
        if (j > -4 && i > -12) panels.push(n - 10, n - 9, n - 1, n - 9, n, n - 1)
        if (i % 4 === 0 && j > -4) d.bar(steel, p(u, (m * (j - 1)) / 4), point, 0.039)
        if (j === 0 && i > -12) d.bar(0x50565c, p(u - 1 / 12, 0), point, 0.026)
      }
    }
    surface(group, glassPoints, [], panels, windows)
  }
  for (const t of [0, 1]) {
    const c = path.getPointAt(t)
    const p = c.toArray() as number[],
      ix: number[] = []
    for (let i = 0; i < rings; i++) {
      const a = at(t, (i * tau) / rings)
      p.push(a.x, a.y, a.z)
      ix.push(0, i + 1, ((i + 1) % rings) + 1)
      b.bar(0xcdd1d2, a, at(t, ((i + 1) * tau) / rings), 0.363)
    }
    surface(group, p, [], ix, windows)
    b.beam(0xcccecb, at(t, 0), at(t, Math.PI), 0.423, 0.353)
  }
  for (const t of [0.041, 0.112, 0.179, 0.252, 0.334, 0.428, 0.53, 0.648, 0.762, 0.869, 0.976]) {
    const p = path.getPointAt(t)
    const bed = k.bed(p.x, p.z)
    const joint = v(p.x, Math.max(1.86, bed + 1.54), p.z)
    b.bar(0xd2d1c7, v(p.x, bed - 0.424, p.z), joint, 0.68)
    b.bar(0xa7aaa8, v(p.x, bed - 0.089, p.z), v(p.x, bed + 0.226, p.z), 0.828)
    for (const a of [-0.91, Math.PI + 0.91]) b.bar(0xe1e1d8, joint, at(t, a, -0.224), 0.467)
    k.clear(p.x, p.z, 10.62, 12.35)
  }

  // A public stair leads to the round opening. At the top the landing
  // spans the annular lip. The rails stand on the local stair treads.
  const stairStart = k.bed(54, 169.73) + 0.113
  const stairTop = 6.49
  const stairCount = 31,
    rise = (stairTop - stairStart) / stairCount
  const step = (side: number, i: number, dh: number) =>
    v(54 + side, stairStart + i * rise + dh, 169.73 + 0.42 * i)
  for (let i = 0; i <= stairCount; i++) {
    b.box(surfaces.pier, step(0, i, -0.116), 4.074, 0.231, 0.446)
    d.box(0xb9ae9a, step(0, i, 0.002).add(v(0, 0, -0.176)), 4.018, 0.008, 0.041)
  }
  b.box(0xbabdba, v(54, stairTop - 0.16, 184.287), 4.25, 0.32, 3.292)
  for (const s of [-1, 1]) {
    b.beam(0xc3c7c7, step(2 * s, 0, -0.278), step(2 * s, stairCount, -0.271), 0.289, 0.733)
    for (const h of [0.38, 0.674, 1.073]) {
      b.bar(steel, step(2 * s, 0, h), step(2 * s, stairCount, h), h > 1 ? 0.057 : 0.025)
      b.bar(steel, step(2 * s, stairCount, h), v(54 + 2 * s, stairTop + h, 185.62), 0.045)
    }
    for (let i = 0; i <= stairCount; i += 2) d.bar(steel, step(2 * s, i, 0.012), step(2 * s, i, 1.092), 0.039)
    b.bar(0xdddeda, v(54 + 2 * s, stairTop - 0.184, 184.884), v(54 + 2 * s, stairTop + 1.092, 184.884), 0.056)
  }
  // Set the recessed first door and the entrance balcony behind the lip.
  const centre = path.getPointAt(0),
    f = path.getTangentAt(0)
  const yaw = Math.atan2(-f.x, -f.z)
  const front = (x: number, y: number, z: number) =>
    v(centre.x + x * Math.cos(yaw) + z * Math.sin(yaw), y, centre.z - x * Math.sin(yaw) + z * Math.cos(yaw))
  b.box(0x969c9a, front(0, stairTop - 0.162, 0.033), 8.191, 0.344, 2.94, yaw)
  b.box(0x494c4c, front(0, stairTop + 0.371, 0.075), 8.283, 0.675, 0.364, yaw)
  b.box(0xffeedc, front(0, 9.592, 0.482), 9.992, 0.182, 1.583, yaw)
  for (let i = -4; i < 4; i++) {
    b.box(panel, front(i + 0.5, stairTop + 1.505, 0.116), 0.965, 2.923, 0.164, yaw)
    d.box(0x8c9590, front(i, stairTop + 1.491, 0.258), 0.058, 2.995, 0.051, yaw)
    if (Math.abs(i) === 1)
      d.box(0xa8b1b1, front(i * 0.113, stairTop + 1.044, 0.312), 0.054, 0.681, 0.037, yaw)
  }
  for (const s of [-1, 1]) b.bar(steel, front(2.11 * s, 7.561, 1.416), front(3.847 * s, 7.561, 1.416), 0.051)
  k.signs.label('한강플플', '#f8f9ea', '#545d59', 424, 83)(front(0, 9.104, 0.363), 3.216, 0.619, yaw)

  // The broad sweep of the flower beds and paving below the elevated
  // gallery follows the Seoul city views. Each ring hugs the park DEM.
  const centerX = 79.36,
    centerZ = 166.44
  const plaza = (angle: number, r: number, dy = 0) => {
    const x = centerX + Math.cos(angle) * r,
      z = centerZ + Math.sin(angle) * r * 0.722
    return v(x, k.bed(x, z) + dy + 0.116, z)
  }
  const ring = (inner: number, outer: number, mat: T.Material, y: number, scale: number) => {
    const xyz: number[] = [],
      uvs: number[] = [],
      tri: number[] = []
    const bands = Math.ceil((outer - inner) / 2.8)
    for (let i = 0; i <= 60; i++)
      for (let j = 0; j <= bands; j++) {
        const p = plaza((i * tau) / 60, inner + ((outer - inner) * j) / bands, y)
        const n = xyz.length / 3
        xyz.push(...p.toArray())
        uvs.push(p.x / scale, p.z / scale)
        if (i && j) tri.push(n - bands - 2, n - 1, n - bands - 1, n - 1, n, n - bands - 1)
      }
    const mesh = surface(group, xyz, uvs, tri, mat)
    mesh.name = '자벌레 앞 원형 광장'
  }
  ring(0, 14.64, surfaces.grass, 0.093, 5.441)
  ring(14.64, 21.842, surfaces.walk, 0, 2.719)
  ring(21.842, 22.223, surfaces.pier, 0.007, 2.842)
  ring(22.223, 36.41, surfaces.pavers, 0, 2.891)
  for (let i = 0; i < 60; i++) {
    const a = (i * tau) / 60,
      c = ((i + 1) * tau) / 60
    b.beam(surfaces.concrete, plaza(a, 14.658, 0.031), plaza(c, 14.658, 0.031), 0.291, 0.262)
    if (i >= 7 && i <= 48) {
      b.beam(0x42551f, plaza(a, 13.59, 0.379), plaza(c, 13.59, 0.379), 1.359, 0.604)
      if (i % 2 === 1)
        d.model(
          'juniper-shrub2',
          plaza(a, 13.59, 0.262),
          0.694 + 0.091 * Math.sin(i),
          i * 1.147,
          0xb1bf68,
          true,
          1.47,
        )
    }
  }
  for (const [x, z, height] of [
    [59, 147, 6.3],
    [77, 164, 5.57],
    [89, 167, 4.313],
    [97, 155, 6.82],
    [83, 145, 5.862],
    [39, 181, 5.922],
    [73, 193, 5.67],
    [89, 194, 6.178],
    [106, 183, 5.816],
  ]) {
    b.model('sugar-maple2', v(x, k.bed(x, z) + 0.066, z), height, z * 2.145, 0xbcc97b, true, 0.847)
  }
  k.clear(centerX, centerZ, 74, 52.81)
  for (let i = 0; i < 18; i++) {
    const t = 0.561 + i * 0.019
    b.bar(0x34414a, at(t, Math.PI + 0.232, 0.056), at(t, Math.PI + 0.232, 0.166), 0.272)
  }
}

type Building = [number, string, number, number, number, number, (kit: CenterKit) => void]
const sites: Building[] = [
  [1, '아라타워와 인천여객터미널', 303, 6.272, -102, 0.313, araTower],
  [2, '한강갑문', 17266.42, 12.217, -4517.82, 0.4009, hangangLock],
  [3, '서울마리나', 27198, 4.38, 2720.5, 0, seoulMarina],
  [4, '뚝섬 자벌레', galleryOrigin.x, galleryOrigin.y, galleryOrigin.z, 0, jBug],
  [5, 'BMX 경주로', 45442, 10.567, 1824, -0.384808, bmxCircuit],
  [7, '양평군립미술관', 77762.5, 37.678, 7072.75, 0.653, yangpyeongMuseum],
  [8, '이포보 전망대', 83055.75, 37.006, 17239.92, 0.474, ipoLookout],
  [9, '여주보 전망타워와 문화관', 88395.9, 44.564, 25880.59, -0.8737, yeojuHall],
  [10, '한강문화관', 95142.73, 50.626, 31388.07, 1.922, riverside],
  [11, '비내 자전거 쉼터', 106690.5, 61.312, 49889.1, -1.136, binaeCafe],
  [12, '팔천고혼위령탑', 114967.06, 108.553, 63466.07, -2.689, tangeum],
  [13, '수안보 물탕공원', 122814.72, 192.382, 78899.61, 2.82, multang],
  [14, '이화령휴게소', 126626.77, 546.36, 89648.76, 2.419, lodge],
  [15, '문경 구 불정역사', 136477.44, 101.398, 100254.72, 1.9708, buljeong],
  [21, '강정고령보 디아크', 166610, 25.702, 190582, 0, arcMuseum],
  [24, '창녕함안보 통합관리센터', 174630.34, 18.16, 241701.96, 2.81402838, hamanHall],
  [25, '물문화전시관', 213159.6, 9.174, 248059.34, 2.087, yangsanHall],
]

export function centerBuildings(root: T.Group, ground: Ground) {
  for (const [id, name, x, y, z, yaw, build] of sites) {
    if ((x - root.position.x) ** 2 + (z - root.position.z) ** 2 > 1260 ** 2) continue
    const group = new T.Group()
    group.name = 'landmark:' + id
    group.userData.place = name
    group.position.set(x, y, z).sub(root.position)
    group.rotation.y = yaw
    root.add(group)
    const k = new CenterKit(group, ground)
    build(k)
    k.finish(id === 4 ? 380 : id === 1 ? 275 : 143)
  }
}
