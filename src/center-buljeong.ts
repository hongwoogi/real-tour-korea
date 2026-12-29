import * as T from 'three'
import { surfaces, canvasTexture, solid } from './assets'
import { type CenterKit, steel } from './center-kit'
import { surface, v } from './geometry'
import { random } from './route'

// Mungyeong's former Buljeong station. A roadside gable and a lower
// waiting room share a 74.04 m² footprint in the heritage inventory.
// Gyeongbuk's photographs show rough river cobbles above dressed stone.
// Each wall gets metric UVs. The colour atlas is shared by the gables.
const teal = 0x3f827b
const eave = 0x536769
const trim = 0xe2d6c4
const glass = solid(0x324952, 0.368, 0.288)
const pine = 0x42756a

function riverStone() {
  const rng = random(326407)
  const map = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#aaa292'
    c.fillRect(0, 0, 512, 512)
    const ochre = [
      '#857b6d',
      '#786e62',
      '#887c69',
      '#9e9179',
      '#636661',
      '#717268',
      '#62615d',
      '#858280',
      '#8a816e',
      '#777672',
    ]
    for (let row = 0; row < 14; row++)
      for (let col = 0; col < 12; col++) {
        const x = ((col + (row % 2) * 0.5) * 512) / 12,
          y = (row * 512) / 14
        const shade = ochre[Math.floor(rng() * ochre.length)]
        const seed = rng() * 11
        const corners = Array.from({ length: 8 }, (_, i) => {
          const a = ((i + 0.3 * rng() + seed) * Math.PI) / 4
          const r = 0.82 + 0.224 * rng()
          return [Math.cos(a) * 21.71 * r, Math.sin(a) * 17.938 * r]
        })
        for (const dx of x < 24 ? [0, 512] : x > 488 ? [0, -512] : [0]) {
          for (const dy of y < 24 ? [0, 512] : [0]) {
            c.save()
            c.translate(x + dx, y + dy)
            c.beginPath()
            corners.forEach(([a, b], i) => (i ? c.lineTo(a, b) : c.moveTo(a, b)))
            c.closePath()
            c.fillStyle = shade
            c.shadowBlur = 3.14
            c.shadowColor = '#343332'
            c.shadowOffsetY = 2
            c.fill()
            c.clip()
            c.shadowBlur = 0
            c.shadowColor = 'transparent'
            c.lineWidth = 3.94
            c.translate(1.35, 1.88)
            c.strokeStyle = '#fcf6dc47'
            c.stroke()
            c.restore()
          }
        }
      }
    for (let j = 0; j < 16900; j++) {
      c.fillStyle = rng() < 0.5 ? '#fff4de24' : '#1b181628'
      c.fillRect(rng() * 512, rng() * 512, 1.58, 1.183)
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  const mat = new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.022,
    roughness: 0.941,
    side: T.DoubleSide,
  })
  return mat
}

export function buljeong(k: CenterKit) {
  const { b, d, group, signs } = k
  const stone = riverStone()
  // Two transverse gables, the taller one over the entrance. The set-back
  // waiting room leaves room for the post-and-beam shelter on the platform.
  const wings = [
    [-3.847, 4.197, 7.418, 3.682, 5.773],
    [0.374, 4.25, 4.924, 3.218, 4.425],
    [4.103, 3.206, 6.857, 3.574, 5.213],
  ]
  const xyz: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  const wall = (a: T.Vector3, c: T.Vector3, h: number, peak = 0) => {
    const i = xyz.length / 3,
      len = a.distanceTo(c)
    xyz.push(...a.toArray(), ...c.toArray(), c.x, h, c.z, a.x, h, a.z)
    uv.push(0, 0, len / 3.31, 0, len / 3.31, h / 3.31, 0, h / 3.31)
    faces.push(i, i + 1, i + 2, i, i + 2, i + 3)
    if (peak) {
      xyz.push((a.x + c.x) * 0.5, peak, (a.z + c.z) * 0.5)
      uv.push(len / 6.62, peak / 3.31)
      faces.push(i + 3, i + 2, i + 4)
    }
    const count = Math.ceil(len / 0.827)
    for (let j = 0; j < count; j++) {
      const p = a.clone().lerp(c, j / count),
        q = a.clone().lerp(c, (j + 1) / count)
      for (let n = 0; n < 3; n++) {
        p.y = q.y = 0.32 + n * 0.298
        b.beam((n + j) % 3 === 2 ? 0x948f83 : 0xaaa69c, p, q, 0.127, 0.291)
      }
    }
  }
  k.floor(surfaces.pavers, -1.68, -0.63, 25.24, 17.048, -0.084, 2.6, surfaces.rock)
  k.floor(surfaces.pier, 0, 0, 14.911, 9.627, 0.18, 2.613, surfaces.rock)
  for (const [cx, w, l, h, peak] of wings) {
    const left = cx - w / 2,
      right = cx + w / 2,
      front = l / 2
    for (const s of [-1, 1]) {
      const mid = cx + s * (w / 2 + 0.261)
      wall(v(left, 0.178, s * front), v(right, 0.178, s * front), h, peak)
      wall(v(cx + (s * w) / 2, 0.178, -front), v(cx + (s * w) / 2, 0.178, front), h)
      const tip = (z: number) => v(cx, peak + 0.087, z)
      const edge = (z: number) => v(mid, h - 0.072, z)
      b.beam(0x47514f, tip(0), edge(0), l + 0.867, 0.158)
      b.box(pine, v(mid, h - 0.09, 0), 0.151, 0.237, l + 0.932)
      for (let i = 0; i < Math.ceil((l + 0.786) / 0.169); i++) {
        const z = -front - 0.369 + i * 0.169
        d.bar(0x59625c, tip(z).add(v(0, 0.092)), edge(z).add(v(0, 0.092)), 0.024)
      }
      for (const side of [-1, 1]) {
        const z = side * (front + 0.438)
        b.beam(teal, tip(z), edge(z), 0.125, 0.218)
        d.beam(trim, tip(z).add(v(0, -0.12)), edge(z).add(v(0, -0.12)), 0.113, 0.039)
      }
      d.bar(0x708685, v(mid, 0.12, front - 0.164), v(mid, h - 0.13, front - 0.164), 0.053)
      d.box(0x363a39, v(cx, h + 0.214, front * s + 0.019 * s), 0.467, 0.371, 0.103)
    }
    b.bar(pine, v(cx, peak + 0.168, -front - 0.466), v(cx, peak + 0.168, front + 0.466), 0.111)
    b.shadow(v(cx, 0.182, 0), w + 0.328, l + 0.353, 0, 0.41, 0.754)
  }
  const masonry = surface(group, xyz, uv, faces, stone)
  masonry.castShadow = true
  masonry.userData.ownedSign = stone
  const window = (x: number, z: number, yaw: number, width: number, sill = 0.962) => {
    const at = (u: number, y: number, dist: number) =>
      v(x + Math.cos(yaw) * u + Math.sin(yaw) * dist, y, z + Math.cos(yaw) * dist - Math.sin(yaw) * u)
    const height = 2.934 - sill
    b.box(trim, at(0, sill + height / 2, 0.085), width + 0.256, height + 0.273, 0.184, yaw)
    b.box(glass, at(0, sill + height / 2, 0.191), width, height, 0.096, yaw)
    for (const a of [-0.476, 0, 0.476])
      d.box(teal, at(width * a, sill + height / 2, 0.243), 0.048, height, 0.061, yaw)
    for (const y of [sill + 0.023, sill + 0.862, 2.427, 2.918])
      d.box(steel, at(0, y, 0.251), width, 0.051, 0.061, yaw)
    d.box(0xd0c9b7, at(0, sill - 0.105, 0.181), width + 0.375, 0.092, 0.319, yaw)
  }
  for (const s of [-1, 1]) {
    window(4.103, 3.43 * s, s > 0 ? 0 : Math.PI, 1.754)
    window(0.168, 2.464 * s, s > 0 ? 0 : Math.PI, 1.84, 0.938)
    window(-5.97, s * 2.462, -Math.PI / 2, 1.359)
    window(5.729, s * 1.812, Math.PI / 2, 1.507)
    const z = 3.73 * s
    b.box(trim, v(-3.847, 1.59, z), 2.459, 2.871, 0.247)
    b.box(0x232929, v(-3.847, 1.539, z + s * 0.171), 2.053, 2.728, 0.17)
    for (const t of [-1, 1]) {
      d.box(teal, v(-3.847 + t * 0.891, 1.522, z + s * 0.297), 0.38, 2.722, 0.112)
      d.box(0x72a896, v(-3.847 + t * 0.762, 1.522, z + s * 0.351), 0.041, 2.762, 0.037)
      b.box(teal, v(-3.847 + t * 1.18, 1.659, z + s * 1.024), 0.165, 2.968, 0.173)
    }
    b.beam(eave, v(-3.847, 3.496, z), v(-3.847, 3.077, z + s * 1.406), 2.961, 0.188)
    signs.label(
      '불  정    Buljeong',
      '#f6f7e6',
      '#244c4b',
      387,
      85,
    )(v(-3.847, 3.066, z + s * 1.506), 1.873, 0.408, s > 0 ? 0 : Math.PI)
    b.beam(0x565f5c, v(0.33, 3.25, 2.334 * s), v(0.33, 2.817, 4.28 * s), 4.75, 0.164)
    for (const x of [-1.504, 0.531, 2.179]) {
      b.box(0x8d9893, v(x, 1.447, 4.112 * s), 0.189, 2.644, 0.189)
      b.box(0x84897f, v(x, 0.379, 4.112 * s), 0.331, 0.384, 0.331)
    }
    for (let i = 0; i < 2; i++)
      b.box(surfaces.pier, v(-2.732, -0.062 + 0.126 * i, (5.371 - 0.368 * i) * s), 6.129, 0.222, 0.392)
  }

  // The unused Mungyeong Line (OSM 232105679) runs on the opposite
  // side from the river. The platform is a shallow cut into the hill.
  k.floor(surfaces.chipseal, 17.537, -12.193, 98.704, 3.363, -0.186, 1.91, surfaces.rock)
  k.floor(surfaces.pavers, 18.44, -9.888, 85.031, 1.241, -0.079, 2.482)
  for (const z of [-12.911, -11.475]) {
    b.box(0x674b3d, v(17.537, -0.073, z), 98.64, 0.127, 0.087)
    b.box(0x93918b, v(17.537, 0.009, z), 98.65, 0.045, 0.105)
  }
  for (let i = 0; i < 154; i++) {
    const x = -31.468 + i * 0.639
    b.box(0x72533e, v(x, -0.142, -12.193), 0.201, 0.105, 2.372)
    for (const z of [-12.911, -11.475]) d.box(0x494340, v(x, -0.086, z), 0.162, 0.038, 0.281)
  }
  for (const x of [-11.607, 9.741]) {
    b.model('sugar-maple2', v(x, -0.215, 3.681), 7.02 + x * 0.08, x, 0xb2bd74, true, 0.83)
    d.box(0x524339, v(x, -0.077, 3.681), 2.143, 0.045, 1.512)
  }
  // The former platform tapers down towards the stamping plaza. Close
  // the exposed front of the platform with the steps and sloped verge.
  const walkway = (x: number) => -0.094 - Math.min(1, (x - 10.94) / 28) * 0.542
  const lane = surface(
    group,
    [
      10.94,
      -0.094,
      -0.24,
      40.89,
      walkway(40.89),
      -0.24,
      40.89,
      walkway(40.89),
      -9.333,
      10.94,
      -0.094,
      -9.333,
    ],
    [0, 0, 10, 0, 10, 3, 0, 3],
    [0, 1, 2, 0, 2, 3],
    surfaces.pavers,
  )
  lane.name = '불정역 승강장'
  k.clear(25.83, -4.721, 30.553, 9.261)
  for (const z of [-0.31, -9.343])
    b.beam(surfaces.pier, v(10.932, -0.858, z), v(40.88, -1.395, z), 0.168, 1.548)
  const south = 7.889
  for (let i = 0; i < 9; i++) {
    const h = -0.099 - i * 0.177
    b.box(surfaces.pier, v(-1.982, h - 0.783, south + i * 0.38), 7.702, 1.556, 0.39)
    d.box(0xb8b1a3, v(-1.982, h, south + 0.166 + i * 0.38), 7.677, 0.029, 0.064)
  }
  for (const s of [-1, 1]) {
    const x = -1.983 + s * 3.953
    b.beam(surfaces.rock, v(x, -0.698, 7.689), v(x, -2.263, 11.192), 0.262, 1.594)
    b.beam(surfaces.pier, v(x, 0.134, 7.689), v(x, -1.431, 11.192), 0.328, 0.151)
    for (let i = 0; i < 6; i++) {
      const u = x + s * (0.571 + i * 0.908)
      b.model(
        'juniper-shrub2',
        v(u, k.bed(u, 8.463) - 0.122, 8.463),
        1.514 + 0.186 * Math.sin(i * 2.23),
        i + s,
        0xaebe73,
        true,
        1.19,
      )
    }
  }
  for (const s of [-1, 1])
    b.bar(steel, v(8.265 + s * 1.514, -0.258, 6.326), v(8.265 + s * 1.514, 6.132, 6.326), 0.043)
  k.clear(0, 1, 26.785, 17.67)
}
