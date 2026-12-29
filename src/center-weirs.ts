import * as T from 'three'
import { solid, surfaces, canvasTexture } from './assets'
import { type Batch, piece, surface, v } from './geometry'

// Hoist houses along the Nakdong. The functions take a horizontal local
// frame per gate so that a tower can follow a curved dam crest. Repeated
// parts join the neighbourhood's instance batches. Ribbons share one mesh.
type Frame = (x: number, y: number, z?: number) => T.Vector3
const tau = 2 * Math.PI
const pearl = solid(0xc2caca, 0.332, 0.51)
const white = 0xe2e1d9
const blue = solid(0x1b667b, 0.22, 0.459)
const silver = solid(0xb9bfc0, 0.304, 0.588)
const dark = 0x364c51
const ribbonMat = new T.MeshStandardMaterial({
  color: 0xc7c7bf,
  roughness: 0.321,
  metalness: 0.538,
  side: T.DoubleSide,
})
const gridGlass = solid(0x467680, 0.271, 0.326)
// Reuse the timed-lamp shader (dusk and low visibility). No point
// lights, additional shadow maps or separate night scenes per house.
function illuminated(color: number, emissive: number, emissiveIntensity: number, roughness = 0.614) {
  const m = new T.MeshStandardMaterial({ color, emissive, emissiveIntensity, roughness })
  m.userData.timedLamp = true
  return m
}
const nakdanLight = illuminated(0x467680, 0xc6ddff, 1.44, 0.263)
const paper = illuminated(0xe3e3d8, 0xfff5db, 1.75)
const lowerLight = illuminated(0xb6b3a5, 0xffb571, 0.21)
const moonlight = illuminated(0xa4a49f, 0x4548fb, 0.63)
const porcelain = illuminated(0xb7b8b1, 0xffdc4e, 0.8)
let tiles: T.MeshStandardMaterial | undefined
function moonTile() {
  if (tiles) return tiles
  // One mipmapped face replaces hundreds of subpixel grout lines that
  // would otherwise interfere with the symbol in distant views.
  const map = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#dcdcd5'
    c.fillRect(0, 0, 256, 256)
    for (let j = 0; j < 14; j++)
      for (let i = 0; i < 14; i++) {
        const x = (i * 256) / 14,
          y = (j * 256) / 14
        c.fillStyle = 'rgba(60,59,52,' + 0.052 * Math.sin(i * 23 + j * 87) ** 2 + ')'
        c.fillRect(x, y, 19, 19)
        c.fillStyle = '#aaa9a3'
        c.fillRect(x, y, 0.98, 19)
        c.fillRect(x, y, 19, 0.98)
      }
    c.fillStyle = '#205c92'
    c.beginPath()
    c.moveTo(25, 119)
    c.bezierCurveTo(42, 239, 201, 251, 228, 144)
    c.bezierCurveTo(244, 65, 178, 22, 144, 22)
    c.bezierCurveTo(218, 59, 187, 195, 93, 179)
    c.quadraticCurveTo(42, 175, 25, 119)
    c.fill()
  })
  tiles = illuminated(0xffffff, 0xffea6a, 1.27)
  tiles.map = tiles.emissiveMap = map
  return tiles
}

function sangju(root: T.Group, b: Batch, at: Frame) {
  // Three lenticular drums with stacked, tilted bands encircling a
  // blue window. The folded bands replace the former petal silhouette.
  const h = 12.083
  const drum = piece(
    root,
    new T.CylinderGeometry(4.218, 4.236, h + 0.669, 44),
    surfaces.pier,
    at(0, (h - 0.669) * 0.5),
  )
  drum.castShadow = true
  b.bar(surfaces.pier, at(0, -0.319), at(0, 0.159), 4.561)
  for (let i = 0; i < 44; i++) {
    const a = (i * tau) / 44,
      x = 4.273 * Math.sin(a),
      z = 4.273 * Math.cos(a)
    b.bar(i % 2 === 0 ? 0xa9aaa5 : 0xcbc8c0, at(x, 0.125, z), at(x, h, z), 0.243, true)
  }
  const centre = at(0, h + 2.304)
  piece(root, new T.CylinderGeometry(5.764, 5.242, 5.519, 40), blue, centre)
  const crown = piece(root, new T.SphereGeometry(1, 32, 12), pearl, at(0, h + 5.091))
  crown.scale.set(5.969, 0.834, 5.969)
  const pos: number[] = [],
    uv: number[] = [],
    ix: number[] = []
  const m = 56
  const p = (i: number, j: number, a: number, d: number) => {
    const t = (tau * i) / m,
      phi = 1.967 * j
    const r = 6.051 + 0.281 * Math.sin(t * 2 + phi) + 0.201 * Math.cos(t * 3 - phi) + d
    const y = h + 0.174 + 1.508 * j + 0.579 * Math.cos(t + phi) + a
    pos.push(...at(Math.cos(t) * r, y, Math.sin(t) * r).toArray())
    uv.push(i / m, j / 4)
  }
  for (let j = 0; j < 4; j++)
    for (let i = 0; i <= m; i++) {
      const start = pos.length / 3
      p(i, j, -0.624, -0.805)
      p(i, j, -0.374, 0.011)
      p(i, j, 0.38, 0.051)
      p(i, j, 0.577, -0.744)
      if (i === 0) continue
      for (let f = 0; f < 3; f++) {
        const q = start + f
        ix.push(q - 4, q - 3, q, q - 3, q + 1, q)
      }
    }
  const mesh = surface(root, pos, uv, ix, ribbonMat)
  mesh.name = '상주보 곡면 띠'
  mesh.castShadow = true
  b.bar(silver, at(0, h - 0.461), at(0, h + 0.085), 5.265)
  b.bar(dark, at(0, h - 0.507), at(0, h - 0.419), 5.22)
}

function nakdan(b: Batch, at: Frame, yaw: number) {
  const y = 7.987
  for (const side of [-1, 1]) {
    b.box(lowerLight, at(0, y * 0.437, side * 3.108), 4.623, y + 1.196, 1.66, yaw)
    b.box(0x6b5040, at(0, 3.945, side * 0.622), 0.271, 8.639, 0.254, yaw)
    b.box(0x54483f, at(0, 5.976, side * 1.981), 2.971, 0.852, 2.842, yaw)
    b.box(0x514440, at(0, 1.271, side * 3.981), 1.527, 2.514, 0.085, yaw)
    b.box(nakdanLight, at(0, 1.861, side * 4.032), 1.268, 0.66, 0.052, yaw)
  }
  b.box(surfaces.pier, at(0, y - 0.26), 7.553, 0.819, 9.712, yaw)
  b.box(0x55473e, at(0, y + 2.079), 7.163, 3.92, 9.563, yaw)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 2.191
      b.box(nakdanLight, at(s * 3.626, y + 2.1, z), 0.124, 3.101, 1.801, yaw)
      for (let j = -2; j <= 2; j++)
        b.box(0x66574f, at(s * 3.708, y + 2.096, z + j * 0.293), 0.061, 3.137, 0.044, yaw)
    }
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 2.131
      b.box(nakdanLight, at(x, y + 2.111, s * 4.826), 1.778, 3.148, 0.118, yaw)
      for (let j = -2; j <= 2; j++)
        b.box(0x70665e, at(x + 0.285 * j, y + 2.112, s * 4.909), 0.038, 3.144, 0.055, yaw)
    }
    for (let i = -3; i <= 3; i++) {
      b.box(0x625953, at(3.721 * s, y + 2.091 + 0.378 * i), 0.062, 0.061, 9.672, yaw)
      b.box(0x625953, at(0, y + 2.091 + 0.378 * i, 4.923 * s), 7.523, 0.061, 0.061, yaw)
    }
  }
  for (let i = -8; i <= 8; i++) b.box(white, at(0, y + 4.124, i * 0.679), 9.813, 0.314, 0.123, yaw)
  b.box(paper, at(0, y + 4.463), 10.299, 0.497, 11.639, yaw)
  b.box(0x5a534a, at(0, y + 4.767), 10.567, 0.171, 11.823, yaw)
  b.box(0x807567, at(0, y + 4.934), 8.923, 0.207, 10.489, yaw)
}

function gumi(root: T.Group, b: Batch, at: Frame, yaw: number, order: number) {
  const centre = order === 1
  const h = centre ? 8.86 : 9.217,
    w = centre ? 8.54 : 5.34,
    d = centre ? 7.94 : 5.771
  b.box(surfaces.pier, at(0, (h - 1.051) * 0.5), 5.983, h + 1.369, 6.993, yaw)
  b.box(surfaces.pier, at(0, h), w * 2.007, 0.706, d * 2.035, yaw)
  if (centre) b.box(gridGlass, at(0, h - 2.862, 3.564), 5.714, 4.562, 0.22, yaw)
  const rise = centre ? 8.927 : 5.253
  const box = (x: number, y: number, z: number, l: number, h: number, d: number, mat: number | T.Material) =>
    b.box(mat, at(x, y, z), l, h, d, yaw)
  box(0, h + rise * 0.48, 0, w * 1.923, rise * 0.949, d * 1.931, blue)
  for (const s of [-1, 1]) {
    const r0 = w * s,
      r1 = d * s
    for (let i = -6; i <= 6; i++) {
      const a = i / 6
      const slope = centre ? 1.157 : 0
      b.bar(pearl, at(a * w, h + 0.218, r1), at(a * (w + slope), h + rise, r1 + s * slope), 0.108)
      b.bar(pearl, at(r0, h + 0.232, a * d), at(r0 + s * slope, h + rise, a * (d + slope)), 0.105)
    }
    for (let i = 1; i <= 3; i++) {
      const t = i * 0.25,
        delta = centre ? 1.149 * t : 0
      box(0, h + t * rise, r1 + s * delta, (w + delta) * 2, 0.107, 0.124, white)
      box(r0 + s * delta, h + t * rise, 0, 0.139, 0.107, (d + delta) * 2, white)
    }
  }
  if (centre) {
    const dome = piece(root, new T.SphereGeometry(1, 32, 12), pearl, at(0, h + rise - 0.031))
    dome.scale.set(10.603, 3.98, 9.979)
    dome.rotation.y = yaw
    for (const s of [-1, 1])
      for (const t of [-1, 1])
        b.beam(
          white,
          at(0, h + rise + 2.138, s * 10.21),
          at(t * 9.944, h + rise - 0.147, s * 8.731),
          0.747,
          0.588,
        )
  } else {
    b.beam(white, at(0, h + rise - 0.169, -d - 1.445), at(0, h + rise + 2.138, d + 1.48), 2 * w + 2.71, 0.497)
    box(0, h + rise + 0.089, 0, 2 * w - 0.175, 0.539, 2 * d, blue)
  }
}
function chilgok(b: Batch, at: Frame, yaw: number) {
  // Six rectangular hoist houses. The blue crescent faces the length
  // of the bridge, set within a pale, finely jointed tiled shell.
  const y = 10.56
  for (const side of [-1, 1]) {
    b.bar(moonlight, at(0, -0.959, side * 3.016), at(0, y, side * 3.016), 0.973)
    b.bar(dark, at(0, -0.451, side * 0.522), at(0, y, side * 0.522), 0.134)
  }
  for (let j = 0; j < 5; j++) b.box(0x6e898c, at(0, 1.602 + j * 1.817), 0.373, 0.188, 6.129, yaw)
  b.box(0xb7b7af, at(0, y + 3.902), 8.32, 7.944, 8.11, yaw)
  b.box(0x92958f, at(0, y + 7.885), 8.391, 0.264, 8.564, yaw)
  b.box(0xcac9bd, at(0, y + 8.196), 7.852, 0.414, 7.713, yaw)
  for (const side of [-1, 1]) {
    const x = side * 4.169
    b.box(moonTile(), at(x, y + 3.927), 0.159, 7.767, 7.981, yaw)
    b.box(porcelain, at(0, y + 3.821, side * 4.078), 7.8, 7.126, 0.109, yaw)
  }
}

function dalseong(b: Batch, at: Frame, yaw: number) {
  // Dalseong has broad low piers with blue glazing at the ends of
  // the yellow service trusses.
  const brass = 0xbc9344
  b.box(surfaces.pier, at(0, -7.912), 9.064, 13.41, 24.114, yaw)
  b.beam(surfaces.pier, at(0, -6.119, -8), at(0, -1.429, -22.51), 8.782, 3.857)
  b.box(0x5b777c, at(0, -0.451, -5.019), 9.179, 0.553, 36.144, yaw)
  for (const side of [-1, 1]) {
    const x = side * 4.262
    b.box(dark, at(x, 1.892, -4.662), 0.449, 0.24, 36.668, yaw)
    for (let j = 0; j < 10; j++) {
      const z = -22.953 + 3.613 * j
      b.bar(brass, at(x, -0.295, z), at(x, 1.83, z + 1.802), 0.228, true)
      b.bar(brass, at(x, 1.83, z + 1.802), at(x, -0.295, z + 3.608), 0.228, true)
    }
  }
  b.box(0xd6d9d7, at(0, 2.009, -5.063), 9.114, 0.343, 36.832, yaw)
  b.box(blue, at(0, 2.944, -17.488), 8.869, 2.381, 12.002, yaw)
  for (let i = -4; i <= 4; i++) b.box(0xa7a8a0, at(i, 2.911, -23.516), 0.058, 2.493, 0.114, yaw)
  b.beam(pearl, at(0, 5.089, -23.959), at(0, 3.749, -11.027), 9.453, 0.545)
  b.beam(white, at(0, 2.137, -10.743), at(0, 5.952, -15.933), 0.146, 0.166)
}

export function nakdongTower(root: T.Group, b: Batch, at: Frame, yaw: number, id: number, order: number) {
  switch (id) {
    case 17:
      sangju(root, b, at)
      break
    case 18:
      nakdan(b, at, yaw)
      break
    case 19:
      gumi(root, b, at, yaw, order)
      break
    case 20:
      chilgok(b, at, yaw)
      break
    case 22:
      dalseong(b, at, yaw)
      break
    default:
      return false
  }
  return true
}
