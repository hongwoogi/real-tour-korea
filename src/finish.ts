import { endArchSetback } from './arches'
import { vergeCrown } from './crown-clearance'
import * as T from 'three'
import { Batch, piece, place, v, surface } from './geometry'
import { type Route, random } from './route'
import { solid, canvasTexture, surfaces } from './assets'
import { lettering } from './landmarks'

const blue = solid(0x1e5791, 0.45, 0.48)
const cyan = solid(0x1888bd, 0.39, 0.42)
const silver = solid(0xc4c9ca, 0.32, 0.64)
const paint = new T.MeshStandardMaterial({
  map: canvasTexture(1024, 224, (c) => {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'italic 880 172px Pretendard,sans-serif'
    const ink = c.createLinearGradient(114, 0, 932, 0)
    ink.addColorStop(0, '#ffcb55')
    ink.addColorStop(0.48, '#8afaab')
    ink.addColorStop(1, '#34cbbd')
    c.lineWidth = 26
    c.strokeStyle = '#244c66'
    c.strokeText('Welcome!', 514, 124)
    c.lineWidth = 6
    c.strokeStyle = '#eafff2'
    c.strokeText('Welcome!', 514, 113)
    c.fillStyle = ink
    c.fillText('Welcome!', 514, 113)
  }),
  alphaTest: 0.47,
  side: T.DoubleSide,
  roughness: 0.43,
})
function guideMap(route: Route) {
  // Project the game centreline at one scale. The left panel follows the
  // actual Nakdong River leg, the right panel locates each stamp on it.
  const map = canvasTexture(1024, 826, (c) => {
    c.fillStyle = '#eff0e8'
    c.fillRect(0, 0, 1024, 826)
    c.fillStyle = '#154d64'
    c.fillRect(0, 0, 1024, 96)
    c.fillStyle = '#fff'
    c.textBaseline = 'middle'
    c.font = '800 45px Pretendard, sans-serif'
    c.fillText('낙동강 자전거길', 32, 49)
    c.font = '600 25px Pretendard, sans-serif'
    c.textAlign = 'right'
    c.fillText('상주상풍교  →  부산 을숙도   /   안내 324 km', 985, 51)
    const stops = route.stamps.filter((s) => s.at >= route.stations[16].at)
    const start = stops[0].at
    const points = route.points.slice(route.index(start))
    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity
    for (const [x, z] of points) {
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minZ = Math.min(minZ, z)
      maxZ = Math.max(maxZ, z)
    }
    const k = Math.min(440 / (maxX - minX), 593 / (maxZ - minZ))
    const px = (x: number) => 284 + (x - (minX + maxX) / 2) * k
    const pz = (z: number) => 448 + (z - (minZ + maxZ) / 2) * k
    c.fillStyle = '#dde5db'
    c.fillRect(28, 123, 511, 651)
    c.strokeStyle = '#c7d5cd'
    c.lineWidth = 1
    c.beginPath()
    for (let u = 43; u < 539; u += k * 20000) {
      c.moveTo(u, 123)
      c.lineTo(u, 774)
    }
    for (let v = 143; v < 774; v += k * 20000) {
      c.moveTo(28, v)
      c.lineTo(539, v)
    }
    c.stroke()
    c.beginPath()
    for (const [x, z] of points) c.lineTo(px(x), pz(z))
    c.lineCap = 'round'
    c.lineJoin = 'round'
    c.strokeStyle = '#fff'
    c.lineWidth = 11
    c.stroke()
    c.strokeStyle = '#127fa3'
    c.lineWidth = 5.3
    c.stroke()
    c.fillStyle = '#173e50'
    c.textAlign = 'center'
    c.font = '750 21px Pretendard,sans-serif'
    c.fillText('↑ N', 488, 161)
    c.textAlign = 'left'
    c.fillText('20 km', 56, 714)
    c.fillRect(56, 735, k * 20000, 5)
    for (const [i, station] of stops.entries()) {
      const { x, z } = route.pos(station.at)
      const y = 151 + i * 59.5
      const last = i === stops.length - 1
      c.fillStyle = '#23424d'
      c.textAlign = 'left'
      c.font = '730 27px Pretendard,sans-serif'
      c.fillText(station.name, 629, y, 223)
      c.textAlign = 'right'
      c.font = '600 24px Pretendard,sans-serif'
      c.fillText(Math.round(route.guide(station.at) - route.guide(start)) + ' km', 980, y)
      c.fillStyle = '#d7ddd4'
      c.fillRect(572, y + 29, 412, 2)
      for (const [u, v, r] of [
        [px(x), pz(z), 15],
        [594, y, 20],
      ]) {
        c.beginPath()
        c.arc(u, v, r, 0, 2 * Math.PI)
        c.strokeStyle = '#fafafa'
        c.lineWidth = 3
        c.stroke()
        c.fillStyle = last ? '#ab3927' : '#15546f'
        c.fill()
        c.textAlign = 'center'
        c.font = '750 ' + (r + 3) + 'px Pretendard,sans-serif'
        c.fillStyle = '#fff'
        c.fillText(String(station.stamp), u, v + 0.6)
      }
    }
    c.textAlign = 'right'
    c.font = '600 16px Pretendard,sans-serif'
    c.fillStyle = '#2a4c59'
    c.fillText('Real Tour    ·    게임 경로     © OpenStreetMap contributors', 981, 799)
  })
  return new T.MeshStandardMaterial({ map, roughness: 0.57 })
}
function entryGarden(root: T.Group, route: Route) {
  const r = random(3754),
    b = new Batch(root)
  // The plaza's approach has two small lawns, an information board and
  // distinct bands of paving. Keep the walk and the depot opening clear.
  for (const s of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const m = route.total - 19 - i * 6.44
      const f = route.frame(m)
      const u = s * (s === 1 ? 3.98 + r() * 0.47 : 5.71 + r() * 0.68)
      const tree = f.offset(u, -0.124).sub(root.position)
      if (s < 0 && i === 1) continue
      const pine = i % 3 !== 2 || s < 0
      const height = pine ? 4.34 + r() * 1.96 : 6.19 + r() * 1.58
      const crown = vergeCrown(height, 0.94, Math.abs(u) - route.half(m), 0.124)
      b.model(
        pine ? 'pruned-garden-pine1' : 'ginkgo-tree2',
        tree,
        height,
        r() * 6.28,
        pine ? 0xd9e3bb : 0xeae2c1,
        true,
        Math.min(crown.width, s > 0 ? 0.684 : 0.862),
        r() * 0.11 - 0.055,
        265,
        crown.branch,
      )
      for (let k = 0; k < 3; k++) {
        const a = tree
          .clone()
          .addScaledVector(f.f, k * 1.15 - 1.29)
          .addScaledVector(f.right, s * (r() - 0.7))
        if (s < 0 && m > route.total - 24) continue
        b.model(
          k === 2 ? 'hazel-shrub2' : 'juniper-shrub2',
          a,
          r() * 0.51 + 0.57,
          r() * 6.28,
          k === 0 ? 0xbac88e : 0x909762,
          true,
          1.15,
          0,
          113,
        )
      }
    }
    for (let k = 0; k < 55; k++) {
      const t = 17.9 + r() * 28.6
      const f = route.frame(route.total - t)
      const x = s * (2.06 + r() * (s > 0 ? 2.62 : 4.82)),
        a = f.offset(x, -0.105).sub(root.position)
      const kind = r()
      b.model(
        kind > 0.84 ? 'wildflower-patch2' : kind > 0.41 ? 'meadow-grass-patch2' : 'grazed-grass-tussock2',
        a,
        0.122 + r() * 0.17,
        6.28 * r(),
        kind > 0.34 ? 0xdedba7 : 0xc1c582,
        false,
        1.4,
        0,
        49,
      )
    }
  }
  b.finish()
}

export function finishGate(root: T.Group, route: Route, reverse: boolean) {
  entryGarden(root, route)
  const group = place(root, route.frame(route.total - endArchSetback))
  group.scale.setScalar(0.84)
  const b = new Batch(group)
  const p = (r: number, t: number, z = 0) => v(Math.sin(t) * r, Math.cos(t) * r - 0.08, z)
  // Curved steel skins and the ladder-like blue frame beside the finish arch.
  for (let j = 0; j < 10; j++) {
    const pts: number[] = [],
      uv: number[] = [],
      faces: number[] = []
    for (let i = 0; i <= 10; i++) {
      const a = ((j * 10 + i) * 0.01 - 0.5) * Math.PI * 0.981
      for (const [r, z] of [
        [3.1, 0.29],
        [3.63, 0.29],
        [3.63, -0.29],
        [3.1, -0.29],
        [3.1, 0.29],
      ]) {
        pts.push(...p(r, a, z).toArray())
        uv.push(i * 0.2, r)
      }
      if (i < 10)
        for (let k = 0; k < 4; k++) {
          const m = i * 5 + k
          faces.push(m, m + 5, m + 1, m + 1, m + 5, m + 6)
        }
    }
    const mat = [0, 9].includes(j) ? blue : [1, 8].includes(j) ? solid(0x939a9d, 0.43, 0.48) : silver
    surface(group, pts, uv, faces, mat).castShadow = true
  }
  for (let j = 0; j < 21; j++) {
    const a = -1.54 + j * 0.057
    b.bar(blue, p(3.1, a, 0.319), p(3.64, a, 0.322), 0.054, true)
    b.bar(cyan, p(3.61, a, 0.329), p(3.61, a + 0.057, 0.329), 0.064, true)
    b.bar(blue, p(3.13, a, 0.334), p(3.13, a + 0.057, 0.334), 0.043, true)
  }
  for (let j = 0; j < 12; j++) {
    const line = (k: number) => v((k - 6) * 0.292, 3.801 - 0.0039 * (k - 6) ** 2 + 0.012 * (k - 6), 0.2)
    b.bar(blue, line(j), line(j + 1), 0.086, true)
    if (j % 2 === 0) b.bar(blue, line(j), line(j).setY(3.25), 0.028, true)
  }
  for (let j = 0; j < 2; j++) {
    b.bar(j ? 0xf89a73 : cyan, v(0.89, 3.04 + j * 0.12, 0.393), v(2.04, 3.66 + j * 0.13, 0.393), 0.053, true)
    const a = 0.91 + j * 0.55
    piece(group, new T.TorusGeometry(0.183, 0.037, 6, 25), j ? cyan : 0xfab147, v(a, 3.49, 0.44))
  }
  for (const [a, t] of [
    [0.91, 1.18],
    [1.46, 1.18],
  ])
    b.bar(0xf5b031, v(a, 3.49, 0.44), v(t, 3.9, 0.44), 0.045, true)
  b.bar(0xf5b031, v(0.91, 3.49, 0.44), v(1.46, 3.49, 0.44), 0.038, true)
  b.box(blue, v(0.08, 3.087, 0.328), 3.136, 0.073, 0.073)
  piece(group, new T.PlaneGeometry(2.81, 0.613), paint, v(-0.412, 3.432, 0.452))
  if (reverse) {
    piece(group, new T.PlaneGeometry(2.81, 0.613), paint, v(-0.412, 3.432, -0.452)).rotation.y = Math.PI
  }
  for (const s of [-1, 1]) {
    b.box(0x474b49, v(3.36 * s, -0.016), 0.72, 0.17, 0.83)
    b.shadow(v(3.36 * s), 0.78, 0.9, 0, 0.73, 0.31)
  }
  b.finish()

  const plaza = place(root, route.frame(route.total))
  const h = new Batch(plaza)
  const r = random(218)
  // Ten-metre commemorative tower behind the small landscaped island.
  const mx = 2.3,
    mz = -21.6
  const q = (x: number, y: number, z = 0) => v(x + mx, y, z + mz)
  h.box(surfaces.formwork, q(0, 0.022), 8.2, 0.69, 5.9)
  for (let i = 0; i < 4; i++) h.box(surfaces.pier, q(0, 0.116 * i - 0.08, 3.9 - i * 0.38), 7.74, 0.125, 0.41)
  h.box(surfaces.pier, q(0, 0.858), 4.3, 1.05, 3.2)
  for (const s of [-1, 1]) {
    h.beam(surfaces.pier, q(1.06 * s, 1.3), q(0.77 * s, 9.88), 0.65, 1.34)
    h.beam(surfaces.formwork, q(0.96 * s, 1.41, -0.39), q(0.92 * s, 9.58, -0.65), 0.69, 0.95)
    h.beam(0xaaa99c, q(1.294 * s, 1.26, 0.647), q(1.033 * s, 9.86, 0.647), 0.08, 0.093)
  }
  h.box(0x753f37, q(0, 5.12), 1.55, 7.43, 0.87)
  for (let j = 0; j < 33; j++) h.box(0xac6656, q(0, 1.53 + j * 0.217, 0.453), 1.21, 0.145, 0.094, 0, true)
  const seal = q(0, 2.17, 1.01)
  piece(plaza, new T.TorusGeometry(0.802, 0.074, 6, 34), silver, seal)
  for (const s of [-1, 1]) h.beam(silver, q(0.1 * s, 1.54, 1.07), q(0.86 * s, 2.54, 1.07), 0.094, 0.11)
  for (let j = 0; j < 24; j++) {
    const at = (k: number, y: number) =>
      v(0.83 + 5.03 * Math.sin((k * Math.PI) / 12), y, -11.71 + 3.28 * Math.cos((k * Math.PI) / 12))
    h.beam(0xa2593f, at(j, 0.107), at(j + 1, 0.107), 0.38, 0.59)
    h.beam(0x7e4031, at(j, 0.428), at(j + 1, 0.428), 0.46, 0.079)
    for (let y = 0; y < 4; y++)
      h.beam(0xb9816d, at(j, -0.012 + 0.093 * y), at(j + 1, -0.012 + 0.093 * y), 0.399, 0.009)
  }
  const bed = piece(plaza, new T.CylinderGeometry(1, 1, 0.54, 24), surfaces.grass, v(0.83, 0.055, -11.71))
  bed.scale.set(4.97, 1, 3.2)
  for (const [x, z] of [
    [-2.27, -11.4],
    [-0.13, -12.49],
    [3.91, -11.42],
    [2.11, -10.21],
  ]) {
    h.model('pruned-garden-pine1', v(x, 0.274, z), 1.96 + r() * 0.75, r() * 6.28, 0xc0ce81, true, 1.19)
    h.model('juniper-shrub2', v(x + 0.12, 0.23, z + 0.39), 0.941, r() * 6.28, 0xb0b963)
  }
  for (let i = 0; i < 16; i++) {
    const a = (Math.PI * i) / 8
    h.model(
      'juniper-shrub2',
      v(0.83 + 3.86 * Math.cos(a), 0.247, -11.71 + 1.96 * Math.sin(a)),
      0.41 + r() * 0.4,
      6.28 * r(),
      0xa6ba75,
    )
  }
  for (const s of [-1, 1])
    h.bar(0x465c65, v(-4.68 + s * 1.56, -0.57, 22), v(-4.68 + s * 1.56, 2.53, 22), 0.134, true)
  h.box(0x677881, v(-4.68, 1.69, 22), 3.16, 2.58, 0.101)
  const tourMap = guideMap(route)
  const board = piece(plaza, new T.PlaneGeometry(3.117, 2.51), tourMap, v(-4.68, 1.69, 22.064))
  board.userData.ownedSign = tourMap
  // The rounded river origin stone is aligned to the photographed
  // cabinet, rather than floating independently of the booth position.
  const zero = piece(
    plaza,
    new T.PlaneGeometry(1.29, 0.46),
    lettering('finishKm', 'START   0 km', '#454849', '#ebe9dc', 94),
    v(-3.099, 0.009, 5.41),
  )
  zero.rotation.order = 'YXZ'
  zero.rotation.set(-Math.PI / 2, Math.PI * 0.5, 0)
  // A low granite distance plaque on the approach side of the route board.
  h.box(surfaces.slab, v(-4.82, 0.411, 25.24), 1.47, 1.11, 0.64)
  const plate = piece(plaza, new T.BoxGeometry(1.33, 0.89, 0.567), surfaces.concrete, v(-4.82, 0.72, 25.394))
  plate.rotation.x = -0.235
  piece(
    plaza,
    new T.PlaneGeometry(1.11, 0.43),
    lettering('endSlab', '낙동강  자전거길', '#494846', '#e8ece9', 92),
    v(-4.82, 0.791, 25.678),
  ).rotation.x = -0.235
  for (let j = 0; j < 4; j++) {
    const x = -4.61,
      z = 0.59 + j * 0.71
    for (const k of [-1, 1]) {
      const foot = v(x + k * 0.41, -0.08, z)
      h.bar(silver, foot, v(foot.x, 0.68, z), 0.035)
    }
    h.bar(silver, v(x - 0.41, 0.68, z), v(x + 0.41, 0.68, z), 0.035)
  }
  piece(
    plaza,
    new T.PlaneGeometry(3.27, 0.62),
    reverse
      ? lettering('busanStart', 'S T A R T     0 km', '#313638', '#edece3', 86)
      : lettering('finish', 'F I N I S H     633 km', '#313638', '#edece3', 86),
    v(0, 0.013, 2.3),
  ).rotation.set(-Math.PI / 2, 0, reverse ? Math.PI : 0)
  h.box(surfaces.formwork, v(0, -0.13, -6.44), 8, 0.22, 0.114)
  h.finish()
}
