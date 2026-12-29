import * as T from 'three'
import { solid, surfaces } from './assets'
import { piece, v } from './geometry'
import { type CenterKit, tau } from './center-kit'
import { garden } from './center-fittings'

// East end of OSM 336022341. The tourist board pin and view from the
// deck identify this lookout, distinct from the opposite 홍보관.
// Local X runs along the bridge. Zero height is the walking surface.
const panel = solid(0x265182, 0.231, 0.417)
panel.userData = { variant: 'ipo-glass', glazing: 'station' }
const metal = solid(0xafb5b4, 0.32, 0.621)
const edge = 0xc4c6c5,
  ivory = 0xe2e2d9,
  ink = 0x354556

function core(k: CenterKit) {
  const { b, d, group } = k
  k.floor(surfaces.pavers, 0, -0.271, 18.849, 20.841, -8.263, 3.395)
  b.box(0xeae7dc, v(0, -4.826), 5.705, 7.232, 6.241)
  for (const s of [-1, 1]) {
    const z = 3.1 * s
    piece(group, new T.CylinderGeometry(2.866, 2.866, 7.212, 24), ivory, v(0, -4.831, z))
    d.bar(0x969c9b, v(0, -8.332, z), v(0, -8.206, z), 5.823)
    for (const x of [-1, 1]) {
      b.box(0xb2b8b8, v(2.872 * x, -7.107, 1.466 * s), 0.051, 2.213, 1.113)
      d.box(ink, v(2.899 * x, -7.089, 1.464 * s), 0.037, 2.108, 0.993)
      if (s > 0) d.box(0xaaa79d, v(2.927 * x, -7.126, 1.442 * s), 0.043, 2.078, 0.91)
      for (let j = 0; j < 3; j++)
        d.box(0x3e4136, v(2.859 * x, -5.453 + j * 1.611, 0.597), 0.074, 0.433, 0.496)
    }
  }
  for (let j = 0; j < 3; j++) {
    for (let i = 0; i < 8; i++) {
      const a = -1.92 + i * 0.478
      const at = (theta: number, r: number) =>
        v(Math.sin(theta) * r, -5.896 + j * 1.696, -3.126 - Math.cos(theta) * r)
      b.beam(0xeae9e5, at(a, 2.962), at(a + 0.478, 2.962), 0.481, 1.179)
      b.beam(0x454842, at(a, 2.859).add(v(0, 0.811)), at(a + 0.478, 2.859).add(v(0, 0.811)), 0.321, 0.502)
    }
  }
  b.box(0x8e908d, v(0, -0.85), 8.661, 1.041, 16.083)
  k.clear(1, 1, 20, 24)
  for (const x of [-6.39, 6.39]) {
    garden(k, x, 2.047, 5, -8.26, 0.563, 0.927)
    for (const z of [-6.56, 5.606]) {
      b.bar(metal, v(x, -8.254, z), v(x, -4.173, z), 0.114)
      b.box(0x888d90, v(x, -4.016, z), 0.248, 0.391, 0.306)
      d.box(0xf4ead5, v(x, -4.089, z + 0.168), 0.216, 0.174, 0.036)
    }
  }
}

function windows(k: CenterKit) {
  const { b, d, group } = k
  const power = (u: number) => Math.sign(u) * Math.pow(Math.abs(u), 0.61)
  const n = 48
  // The elliptical ends meet nearly planar strips along the long sides.
  const point = (i: number, y: number, gap = 0) => {
    const a = tau * (i / n)
    const size = 1 + 0.014 * y
    return v(power(Math.cos(a)) * (5.935 * size + gap), y, power(Math.sin(a)) * (9.823 * size + gap))
  }
  const ring = (y: number, t: number, depth: number, mat: number | T.Material, gap = 0) => {
    for (let i = 0; i < n; i++) {
      b.beam(mat, point(i, y, gap), point(i + 1, y, gap), depth, t)
    }
  }
  ring(-0.234, 0.536, 0.568, ivory)
  ring(1.73, 3.523, 0.334, panel)
  ring(3.498, 0.201, 0.594, 0x9ea1a3)
  ring(5.201, 3.307, 0.353, panel)
  ring(6.996, 0.601, 0.459, ivory)
  for (let i = 0; i < n; i++) {
    // Upper white fairing rises at the bow.
    const crown = (j: number) => 0.962 * Math.max(0, (point(j, 0).z - 5.173) / 4.65)
    b.beam(ivory, point(i, 7.113 + crown(i)), point(i + 1, 7.113 + crown(i + 1)), 0.393, 0.636)
    const rails = (y: number) => point(i, y, 0.248)
    d.bar(ink, rails(0.04), rails(6.776), 0.057, true)
    for (const y of [1.024, 1.786, 3.441, 4.379, 5.194, 6.258]) {
      d.beam(y === 3.441 ? 0xdcd9d1 : edge, rails(y), point(i + 1, y, 0.248), 0.09, 0.066)
    }
    d.bar(metal, point(i, 7.254, -0.147), point(i, 8.124, -0.147), 0.044)
    d.bar(metal, point(i, 8.124, -0.147), point(i + 1, 8.124, -0.147), 0.051)
  }
  for (const y of [-0.34, 3.414, 7.069]) {
    const shape = new T.Shape()
    for (let i = 0; i < n; i++) {
      const a = point(i, y)
      if (!i) shape.moveTo(a.x, -a.z)
      else shape.lineTo(a.x, -a.z)
    }
    shape.closePath()
    const plate = piece(
      group,
      new T.ExtrudeGeometry(shape, { depth: 0.249, bevelEnabled: false }),
      ivory,
      v(0, y),
    )
    plate.rotateX(-Math.PI / 2)
  }
  b.box(0xd8d7cf, v(0, 7.137, 6.976), 8.703, 1.211, 5.456)
  b.box(0xdad9d3, v(0.003, 7.432, 10.859), 7.672, 0.938, 0.468)
  k.signs.label('이포보전망대', '#1f4a77', '#dedfd9', 572, 76)(v(0, 7.455, 11.103), 6.413, 0.813)
}
function mast(k: CenterKit) {
  const { b, d } = k
  b.box(0xcccdc9, v(0, 7.927, 0), 4.82, 1.691, 6.088)
  for (let i = -1; i <= 1; i++) {
    d.bar(0x576667, v(i * 1.118, 8.044, 3.051), v(i * 1.118, 8.044, 3.191), 0.422)
  }
  b.bar(metal, v(0, 7.267, 0.989), v(0, 16.737, 0.989), 0.22)
  for (const s of [-1, 1]) {
    const a = v(0.152 * s, 15.639, 1.714)
    const base = v(2.665 * s, 9.006, 1.819)
    const far = v(0.028 * s, 9.552, -4.688)
    b.bar(ivory, base, a, 0.14)
    b.bar(ivory, a, far, 0.158)
    b.bar(ivory, base, far, 0.164)
    b.bar(metal, base, v(1.745 * s, 8.262, 0.895), 0.161)
    b.bar(metal, far, v(0.972 * s, 8.052, -1.665), 0.116)
    for (let j = 1; j < 46; j++) {
      const t = j / 46
      d.bar(0xe4e4df, base.clone().lerp(a, t), far.clone().lerp(a, t), 0.061)
    }
    for (let i = 1; i < 5; i++) d.bar(metal, base.clone().lerp(far, i / 5), a, 0.073)
  }
}
export function ipoLookout(k: CenterKit) {
  core(k)
  windows(k)
  mast(k)
  const { b, d } = k
  // Short link to the deck on the south side of the pod.
  b.box(surfaces.pier, v(0.157, -0.332, 10.815), 5.795, 0.591, 4.052)
  b.box(surfaces.concrete, v(0.157, -0.038, 10.755), 5.835, 0.066, 3.932)
  for (const s of [-1, 1]) {
    const x = 0.145 + 2.795 * s
    for (let i = 0; i < 4; i++)
      b.bar(metal, v(x, -0.189, 9.571 + i * 0.707), v(x, 1.233, 9.571 + i * 0.707), 0.074)
    for (let j = 0; j < 6; j++)
      d.bar(metal, v(x, 0.227 + 0.193 * j, 9.681), v(x, 0.227 + 0.193 * j, 11.865), j === 5 ? 0.061 : 0.032)
  }
  b.box(ink, v(0.144, 1.304, 10.139), 2.381, 2.564, 0.145)
  for (let i = -1; i <= 1; i++) d.box(edge, v(0.144 + i * 1.136, 1.287, 10.241), 0.077, 2.46, 0.069)
  b.box(edge, v(0.144, 2.646, 10.26), 2.926, 0.137, 0.884)
}
