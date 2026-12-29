import * as T from 'three'
import { solid, surfaces } from './assets'
import { surface, v, type Finish } from './geometry'
import { type CenterKit, steel } from './center-kit'

// Ara Incheon passenger terminal and observation tower. Coordinates are
// measured in the rotated local frame of OSM ways 456917546 and 456919343.
// The 76 m viewing floor and the outer height of the structure differ.
const pearl = 0xd9dcd6
const ceramic = 0xebe9df
const cornice = 0x737e84
const gray = 0x919798
const sea = new T.MeshStandardMaterial({ color: 0x39789c, roughness: 0.213, metalness: 0.18 })
sea.userData = { variant: 'ara-terminal', glazing: 'station' }
const silver = solid(0xb5c1c4, 0.44, 0.48)
const lowRise = [
  [-43, -9.6],
  [-50.6, 18.3],
  [28.9, 18.6],
  [45.1, 2.5],
  [45.6, -11.1],
  [44.2, -21],
  [6.5, -21.2],
  [-1.8, -20.9],
  [-18.1, -12.5],
]
const terminal = [
  [-117.8, -23.1],
  [-134.1, -17.8],
  [-154.1, -11.1],
  [-106.4, 18.7],
  [-75.8, 22.8],
  [-62, 14],
  [-57, -7.5],
  [-63.6, -18.4],
  [-101.5, -23.9],
]

export function araTower(k: CenterKit) {
  const { b, d, signs } = k
  const podium = (ring: number[][], y: number, port = false) => {
    const roof = ring.map(([x, z]) => new T.Vector2(x, z))
    const faces = T.ShapeUtils.triangulateShape(roof, [])
    const height = (x: number) => y + (port ? 0.029 * (x + 100) : 0)
    const top = surface(
      k.group,
      ring.flatMap(([x, z]) => [x, height(x), z]),
      ring.flatMap(([x, z]) => [x / 3, z / 3]),
      faces.flatMap(([a, b, c]) => [a, c, b]),
      surfaces.pier,
    )
    top.castShadow = true
    for (let i = 0; i < ring.length; i++) {
      const [x, z] = ring[i],
        [u, w] = ring[(i + 1) % ring.length]
      const dx = u - x,
        dz = w - z,
        len = Math.hypot(dx, dz)
      const normal = v(-dz / len, 0, dx / len)
      const project = (t: number, h: number, r = 0) => v(x + dx * t, h, z + dz * t).addScaledVector(normal, r)
      const at = (t: number, r = 0) => project(t, height(x + t * dx), r)
      const bays = Math.ceil(len / (port ? 3.13 : 3.876))
      const yaw = -Math.atan2(dz, dx)
      const front = port ? i === 2 || i === 3 : i === 1
      const apparent = front || i === 2 || i === 3
      const a = at(0),
        c = at(1)
      const base = Math.min(k.bed(x, z), k.bed(u, w), -0.34) - 0.875
      b.beam(surfaces.formwork, project(0, base / 2 + 0.53), project(1, base / 2 + 0.53), 0.901, 1.348 - base)
      b.beam(ceramic, a, c, 1.406, 0.698)
      b.beam(cornice, at(0, 0.17).add(v(0, -0.727)), at(1, 0.17).add(v(0, -0.727)), 0.794, 0.899)
      b.beam(pearl, at(0, 0.779).add(v(0, 0.391)), at(1, 0.779).add(v(0, 0.391)), 0.723, 0.281)
      for (let j = 0; j < bays; j++) {
        const t = (j + 0.5) / bays,
          w = len / bays + 0.079
        const h = at(t).y - 1.011
        const joint = !port && i === 1 && (j === 12 || j === 13)
        b.box(joint || !apparent ? pearl : sea, project(t, (h + 0.29) / 2), w, h - 0.289, 0.46, yaw)
        b.box(ceramic, project(t, 0.718, 0.14), w, 0.871, 0.689, yaw)
        b.box(pearl, project(t, 4.683, 0.34), w, 0.883, 0.476, yaw)
        d.box(silver, project(j / bays, h * 0.503, 0.293), 0.135, h, 0.201, yaw)
        if (apparent) {
          const rows = port ? 3 : 4
          for (let m = 1; m <= rows; m++) {
            const q = 4.83 + m * ((h - 4.83) / rows)
            d.box(i === 1 ? 0xd8deda : gray, project(t, q, 0.299), w, 0.173, 0.126, yaw)
            d.box(0x7c979e, project(t, q - 0.517, 0.268), w, 0.767, 0.045, yaw)
          }
          d.box(steel, project(t, (h + 4.76) * 0.5, 0.273), 0.07, h - 4.76, 0.103, yaw)
          if (j % 4 === 0) b.box(0xdddeda, project(j / bays, h * 0.5, 0.641), 0.419, h + 0.286, 1.14, yaw)
        } else if (j % 3 !== 2) {
          for (let q = 7.4; q < h - 1.3; q += 4.63)
            b.box(sea, project(t, q, 0.274), w * 0.683, 2.332, 0.261, yaw)
        }
      }
    }
  }
  podium(terminal, 23.991, true)
  podium(lowRise, 23.731)
  k.clear(-106.23, 0, 98, 46)
  k.clear(-2.6, -0.181, 98, 44)
  // Glazed entrance, forecourt canopy and bands of sun breakers.
  for (let j = 0; j < 17; j++) {
    const x = -42.31 + 2.055 * j,
      z = 18.413 + 2.182 * Math.sin((Math.PI * j) / 16)
    b.box(sea, v(x, 10.532, z), 2.145, 18.844, 0.318)
    d.box(0xafb8b6, v(x - 0.992, 10.534, z + 0.274), 0.128, 19.357, 0.25)
    for (let i = 0; i < 5; i++) d.box(steel, v(x, 3.327 * i + 3.37, z + 0.328), 2.127, 0.119, 0.162)
  }
  b.box(0x586875, v(-24.73, 4.701, 22.23), 25.94, 0.541, 5.134)
  b.box(0xc0cbce, v(-24.73, 5.04, 24.675), 26.14, 0.193, 0.531)
  for (let i = 0; i <= 4; i++) {
    const x = -36.918 + i * 6.072
    b.bar(silver, v(x, -1.77, 24.009), v(x, 4.814, 24.009), 0.198)
    d.bar(pearl, v(x, -1.192, 24.009), v(x, 0.562, 24.009), 0.312)
  }
  signs.label('경인항 통합운영센터', '#f8f9ff', '#365874', 484, 74)(v(-24.588, 6.25, 20.986), 10.846, 1.541)
  signs.label(
    '아라인천여객터미널',
    '#fbfdfc',
    '#28596c',
    504,
    76,
  )(v(-88.213, 6.63, 21.825), 14.582, 1.612, -0.134)
  for (let i = 0; i < 6; i++) {
    const x = 3.767 + i * 5.172
    b.box(0xaaafad, v(x, 24.323, -4.612), 4.317, 1.112, 2.272)
    d.box(0x495b62, v(x, 24.891, -4.612), 3.783, 0.103, 1.618)
  }
  const x0 = -3.783,
    z0 = -1.231
  const core = (mat: Finish, x: number, y: number, z: number, w: number, h: number, l: number) =>
    b.box(mat, v(x + x0, y, z + z0), w, h, l)
  core(pearl, 0, 46.12, 0, 15.627, 45.256, 15.668)
  core(sea, -6.979, 46.044, 5.459, 2.772, 45.394, 6.913)
  core(0xbec8c9, 6.916, 46.376, -6.91, 2.634, 46.504, 2.452)
  for (let i = 0; i < 9; i++) {
    const h = 24.676 + 5.144 * i
    for (const s of [-1, 1]) {
      core(sea, 1.146, h, 7.86 * s, 13.362, 1.188, 0.293)
      core(silver, 1.162, h + 0.756, 7.983 * s, 13.467, 0.225, 0.393)
      core(sea, s * 7.852, h, -0.208, 0.238, 1.172, 14.971)
      for (let j = 0; j < 6; j++)
        d.box(steel, v(x0 - 4.816 + j * 2.275, h, z0 + 8.027 * s), 0.078, 1.224, 0.115)
    }
    d.box(steel, v(x0 - 8.122, h + 0.489, z0 + 8.995), 2.343, 0.098, 0.103)
  }
  // Cantilevered double-height observation gallery. Its longer edges
  // bow out in plan. Cross braces are visible through the glass.
  core(0x737c7c, 0, 67.35, 0, 20.704, 1.836, 20.22)
  core(0x9aa5a2, 0, 68.363, 0, 29.832, 1.126, 23.442)
  core(ceramic, 0, 69.305, 0, 34.14, 1.056, 25.711)
  core(0x4a646e, 0, 73.571, 0, 32.381, 8.345, 24.377)
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const u = i / 8 - 1,
        w = (i + 1) / 8 - 1
      const at = (t: number, h: number, r = 0) =>
        v(x0 + 17.841 * t, h, z0 + sign * (12.195 + 2.485 * (1 - t * t) + r))
      b.beam(sea, at(u, 74.531), at(w, 74.531), 0.705, 9.412)
      b.beam(0xe8ede8, at(u, 69.863), at(w, 69.863), 1.549, 1.465)
      b.beam(silver, at(u, 76.067, 0.295), at(w, 76.067, 0.295), 0.344, 0.343)
      b.beam(ceramic, at(u, 79.441), at(w, 79.441), 1.858, 1.138)
      d.bar(silver, at(u, 70.008, 0.371), at(u, 79.073, 0.371), 0.094)
      if (i % 2 === 0) b.bar(0xa5b4b6, at(u, 70.368, 0.359), at(u + 0.25, 76.014, 0.359), 0.173)
    }
    core(sea, 17.791 * sign, 74.597, 0, 0.882, 9.625, 24.705)
    core(pearl, 17.94 * sign, 76.069, 0, 1.318, 0.386, 24.81)
    for (let j = 0; j <= 8; j++)
      d.box(0xb5bfc3, v(x0 + 18.216 * sign, 74.591, z0 - 12.235 + j * 3.066), 0.159, 9.03, 0.106)
  }
  core(0xa1aaab, 0, 79.409, 0, 36.45, 0.807, 25.057)
  core(silver, 0, 79.379, 0, 26.148, 0.825, 27.837)
  core(cornice, 0, 80.221, -1.024, 14.118, 1.346, 9.428)
  b.bar(steel, v(x0, 80.243, z0), v(x0, 83.459, z0), 0.099)
  k.clear(-1, -1, 37.292, 31.116)
}
