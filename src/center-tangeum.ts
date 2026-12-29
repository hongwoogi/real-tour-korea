import * as T from 'three'
import { solid, surfaces } from './assets'
import { type CenterKit, tau } from './center-kit'
import { v, piece, surface } from './geometry'

// Tangeumdae, OSM 875490654. Chungju's memorial is 15 metres
// tall on an 18-metre base. The sculptural reliefs are an outline
// study; no photograph, scan or unrelated character is used.
const granite = 0xcacbc1,
  stone = 0xb5b5ad
const bronze = solid(0x454640, 0.538, 0.46)
const silver = solid(0xdedfd5, 0.46, 0.22)
const plate = solid(0x555952, 0.756, 0.255)

export function tangeum(k: CenterKit) {
  const { b, d, signs, group } = k
  k.clear(0, 0, 21.374, 21.374)
  const disk = (x: number, z: number, r: number, y: number, h: number, color: number) => {
    b.bar(color, v(x, y - h, z), v(x, y, z), r)
  }
  disk(0, 0, 9, 0.021, 3.92, stone)
  disk(0, 0, 8.88, 0.054, 0.128, granite)
  disk(0, 0, 4.67, 0.231, 0.212, stone)
  disk(0, 0, 4.31, 0.382, 0.179, granite)
  disk(0, 0, 4.018, 0.582, 0.211, stone)
  for (let i = 0; i < 24; i++) {
    const a = (tau * i) / 24
    b.box(0x989990, v(Math.sin(a) * 6.581, 0.057, Math.cos(a) * 6.581), 0.031, 0.015, 3.797, a)
  }
  for (let i = 0; i <= 12; i++) {
    const a = (i / 12 - 0.5) * 1.542
    const x = Math.sin(a),
      z = -Math.cos(a)
    b.box(stone, v(x * 6.831, 0.829, z * 6.831), 0.918, 1.628, 0.527, -a)
    b.box(granite, v(x * 6.831, 1.67, z * 6.831), 0.942, 0.116, 0.686, -a)
    d.box(0xc8c7bd, v(x * 6.581, 0.844, z * 6.581), 0.858, 1.351, 0.131, -a)
    if (i % 12 === 0) {
      b.box(granite, v(x * 6.843, 0.913, z * 6.843), 0.935, 1.871, 0.916, -a)
      disk(x * 6.843, z * 6.843, 0.389, 2.057, 0.196, stone)
      const bud = piece(group, new T.SphereGeometry(0.267, 11, 8), silver, v(x * 6.843, 2.231, z * 6.843))
      bud.scale.y = 1.378
    }
  }
  // Sawn granite joints, vertical engraving and the line of stone flames.
  for (let j = 0; j < 10; j++) {
    const width = 1.268 - 0.025 * j
    b.box(j % 2 ? 0xd5d4c9 : 0xd4d4c8, v(0, 1.24 + 1.337 * j, -0.589), width, 1.329, width)
    if (j > 0) b.box(0x8a8a86, v(0, 0.574 + 1.337 * j, -0.589), width - 0.021, 0.026, width - 0.021)
  }
  disk(0, 0.525, 0.893, 3.528, 3.211, granite)
  disk(0, 0.525, 0.937, 3.75, 0.241, stone)
  const text = '팔천고혼위령탑'
  for (const [i, s] of Array.from(text).entries()) {
    const y = 11.175 - 0.571 * i
    const j = Math.floor((y - 0.57) / 1.337)
    signs.label(s, '#494943', '', 76, 76)(v(0, y, 0.064 - 0.0125 * j), 0.346, 0.346)
  }
  const flame = (x: number, y: number, z: number, r: number, a: number) => {
    const base = v(x, y, z),
      end = base.clone().add(v(Math.sin(a) * r * 0.592, r * 1.346, -Math.cos(a) * r * 0.651))
    const body = piece(group, new T.SphereGeometry(r, 10, 8), silver, base)
    body.scale.set(0.873, 0.96, 0.84)
    const tip = piece(
      group,
      new T.ConeGeometry(r * 0.88, r * 1.674, 10),
      silver,
      base.clone().lerp(end, 0.466),
    )
    tip.quaternion.setFromUnitVectors(v(0, 1), end.sub(base).normalize())
  }
  for (let i = 0; i < 16; i++) {
    const a = i * 0.322 - 1.714
    flame(
      0.693 * Math.sin(a),
      12.384 + i * 0.144,
      0.703 * Math.cos(a) - 0.589,
      0.243 + 0.038 * Math.sin(i),
      a + 1.65,
    )
  }
  flame(0, 14.47, -0.634, 0.364, -0.35)
  b.bar(0x74746c, v(0, 14.68, -0.642), v(0, 15.43, -0.642), 0.014)

  // The bronze group is static and small in the tour. Join its tapered
  // sections into one geometry, including the folds below the waist.
  const vertices: number[] = [],
    faces: number[] = []
  const section = (a: T.Vector3, c: T.Vector3, r: number, s: number, w = 1, fold = 0) => {
    const q = new T.Quaternion().setFromUnitVectors(v(0, 1), c.clone().sub(a).normalize())
    const n = vertices.length / 3
    for (let j = 0; j < 4; j++) {
      const t = j / 3
      const p = a.clone().lerp(c, t)
      for (let i = 0; i < 14; i++) {
        const angle = (tau * i) / 14
        const f =
          (r + (s - r) * t) * (j === 0 || j === 3 ? 0.79 : 1.121) * (1 + fold * Math.sin(angle * 5 + t))
        const u = v(Math.cos(angle) * f, 0, Math.sin(angle) * f * w)
          .applyQuaternion(q)
          .add(p)
        vertices.push(...u.toArray())
        if (!j) continue
        const h = n + (j - 1) * 14,
          l = h + i,
          m = h + ((i + 1) % 14)
        faces.push(l, l + 14, m, m, l + 14, m + 14)
      }
    }
    for (let i = 1; i < 13; i++) faces.push(n, n + i, n + i + 1, n + 42, n + i + 43, n + i + 42)
  }
  for (const [i, [x, y, z, yaw]] of [
    [0, 3.711, 0.643, 0.117],
    [-1.642, 0.537, -0.114, -0.846],
    [1.568, 0.546, -0.182, 0.884],
    [-0.351, 0.532, 1.998, 0.496],
    [0.958, 0.531, 2.197, -0.173],
  ].entries()) {
    const angle = new T.Quaternion().setFromAxisAngle(v(0, 1), yaw)
    const p = (a: number, h: number, c: number) =>
      v(a, h, c)
        .applyQuaternion(angle)
        .add(v(x, y, z))
    const crouched = i === 4,
      reach = i === 0,
      lean = i === 3 ? 0.219 : 0,
      rise = crouched ? 0.44 : 0.957
    const waist = p(0, rise, 0.012),
      neck = p(0, rise + 0.596, lean)
    section(waist, neck, 0.183, 0.251, 0.724, 0.089)
    section(p(0, rise - 0.344, 0.025), p(0, rise + 0.174, 0.037), 0.305, 0.194, 0.827, 0.12)
    section(p(0, rise + 0.579, lean), p(0, rise + 0.886, 0.051 + lean), 0.115, 0.131, 1.066)
    section(p(0, rise + 0.782, 0.031 + lean), p(0, rise + 0.944, 0.022 + lean), 0.157, 0.076, 1.092)
    for (const side of [-1, 1]) {
      const knee = p(0.16 * side, rise * 0.562, crouched ? 0.45 : side * 0.142)
      const toe = p(side * (reach ? 0.228 : 0.341), 0.043, crouched ? 0.66 : side * 0.209)
      section(waist, knee, 0.138, 0.113)
      section(knee, toe, 0.102, 0.066)
      section(toe, toe.clone().add(v(0, 0.01, 0.164)), 0.093, 0.061)
      const shoulder = p(side * 0.199, rise + 0.513, lean)
      const elbow = p(side * 0.346, rise + (reach && side < 0 ? 0.733 : 0.299), lean + 0.181)
      const hand = p(
        side * (reach ? 0.48 : 0.195),
        rise + (reach && side < 0 ? 1.017 : crouched ? 0.184 : 0.481),
        lean + 0.463,
      )
      section(shoulder, elbow, 0.113, 0.124)
      section(elbow, hand, 0.095, 0.067)
      section(hand, hand.clone().add(v(0, 0.053, 0.069)), 0.062, 0.052)
      if (side > 0 && !crouched) {
        d.bar(plate, hand.clone().add(v(-0.066, -0.752, 0.024)), hand.clone().add(v(0.152, 1.303, 0)), 0.019)
      }
    }
  }
  surface(group, vertices, [], faces, bronze).castShadow = true
  // Short approach across the clearing towards the paved park path.
  const y = k.bed(0, 16.22)
  b.beam(surfaces.walk, v(0, -0.19, 8.125), v(0, y - 0.143, 16.22), 3.576, 0.372)
}
