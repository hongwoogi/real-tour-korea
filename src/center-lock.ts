import * as T from 'three'
import { surfaces, solid } from './assets'
import { type CenterKit } from './center-kit'
import { surface, v, type Finish } from './geometry'

// OSM 1126026680/1 give the outer gate bearings. Inside that
// envelope K-water lists a clear 22 m by 150 m lock chamber.
const pane = new T.MeshStandardMaterial({ color: 0x39968e, roughness: 0.206, metalness: 0.24 })
pane.userData = { variant: 'ara-lock-control', glazing: 'station' }
const stone = 0xc4c5c0,
  ivory = 0xe4e4dc,
  frame = 0x56686a
const rail = solid(0x9da9a7, 0.44, 0.38)
const fender = 0x393e3d

export function hangangLock(k: CenterKit) {
  const { b, d, signs, group } = k
  const curb = surfaces.formwork
  k.clear(0, 0, 204, 61.8)
  for (const side of [-1, 1]) {
    // The pair of long faces and the thicker ends with mitre recesses.
    b.box(curb, v(0, -8.347, side * 18.653), 150.002, 16.368, 15.306)
    b.box(surfaces.pier, v(0, -0.197, side * 20.418), 151.979, 0.359, 19.242)
    b.box(0x9c9c94, v(0, -0.016, side * 18.41), 149.99, 0.056, 7.655)
    b.box(0x65716d, v(0, -6.817, side * 10.953), 150, 1.29, 0.143)
    b.box(rail, v(0, 0.054, side * 11.148), 150, 0.214, 0.514)
    for (let i = 0; i < 25; i++) {
      const x = -72 + 6 * i
      b.box(fender, v(x, -4.776, side * 10.959), 0.391, 8.915, 0.305)
      d.box(0xe4b543, v(x, -0.598, side * 10.791), 0.393, 0.648, 0.075)
      if (i % 2 === 0) {
        d.bar(0x171d1e, v(x, -0.093, side * 12.006), v(x, 0.489, side * 12.006), 0.166)
        d.bar(fender, v(x, 0.461, side * 12.006), v(x, 0.612, side * 12.006), 0.282)
      }
      if (i % 3 === 0) {
        const z = side * 22.3
        b.bar(rail, v(x, 0, z), v(x, 5.34, z), 0.081)
        b.box(ivory, v(x, 5.35, z - side * 0.582), 0.406, 0.228, 1.617)
      }
      d.box(rail, v(x, 0.547, side * 13.214), 0.073, 1.199, 0.073)
    }
    for (const h of [1.117, 0.639]) b.box(rail, v(0, h, side * 13.214), 149.913, 0.068, 0.061)
    for (const tip of [-1, 1]) {
      const x = tip * 84.75
      b.box(curb, v(x, -8.236, side * 21.384), 19.496, 16.468, 17.233)
      b.box(0x8d9690, v(x, -0.051, side * 21.603), 19.657, 0.198, 17.124)
      b.box(surfaces.formwork, v(tip * 93.193, -8.692, side * 15.301), 1.684, 17.382, 8.621)
      b.box(0x616558, v(tip * 94.125, -0.441, side * 20.076), 0.197, 0.507, 18.202)
      for (let i = 0; i < 15; i++) {
        d.box(0xe7bf46, v(tip * 94.24, -0.438, side * (11.316 + i * 1.211)), 0.055, 0.474, 0.491)
      }
      // Folded steel leaves, hinges and black rubbing strips.
      b.box(0x6f7779, v(tip * 83.344, -8.107, side * 12.075), 14.291, 16.397, 1.117)
      for (let i = 0; i < 5; i++)
        b.box(0x444c4a, v(tip * (76.844 + i * 3.312), -5.371, side * 11.437), 0.262, 11.014, 0.216)
      b.box(0xd3b24f, v(tip * 91.736, -5.221, side * 11.041), 1.29, 10.437, 0.381)
      b.bar(fender, v(tip * 90.32, 0.039, side * 13.025), v(tip * 90.32, 0.606, side * 13.025), 0.433)
      d.box(rail, v(tip * 93.157, 1.39, side * 11.997), 0.165, 2.986, 0.165)
      d.box(0xffd35b, v(tip * 93.157, 3.143, side * 11.997), 0.347, 0.513, 0.338)
      d.box(0x716d65, v(tip * 92.759, 0.379, side * 23.8), 0.096, 1.021, 12.098)
      if (side < 0 || tip > 0) {
        const u = x + tip * 0.131,
          z = side * 18
        b.box(stone, v(u, 1.565, z), 6.152, 3.064, 5.529)
        b.box(ivory, v(u, 3.165, z), 6.564, 0.318, 5.717)
        b.box(frame, v(u + tip * 3.086, 1.364, z), 0.077, 2.51, 3.996)
        for (let i = 0; i < 5; i++) d.box(rail, v(u + tip * 3.15, 0.417 + 0.452 * i, z), 0.073, 0.061, 3.788)
      }
    }
  }
  // Elevator centres and the crossing follow ways 954965156–159.
  for (const s of [-1, 1]) {
    b.box(stone, v(67.39, 3.153, 23.66 * s), 5.086, 6.418, 5.082)
    b.box(pane, v(67.39, 3.394, 23.66 * s), 5.178, 4.363, 5.137)
    b.box(ivory, v(67.39, 6.41, 23.66 * s), 5.402, 0.391, 5.435)
    for (const t of [-1, 1]) b.box(0xa9b2ad, v(67.39 + t * 2.573, 3.55, 23.66 * s), 0.166, 4.621, 5.27)
    b.box(stone, v(67.39, 4.238, s * 11.244), 4.583, 8.628, 0.777)
    for (let i = 1; i < 7; i++) {
      for (const z of [-1, 1])
        d.bar(
          rail,
          v(67.39 + z * 2.102, 4.693 + 0.58 * i, s * 11.244),
          v(67.39 + z * 2.102, 1.868, s * (11.244 - 1.7 * i)),
          0.038,
        )
    }
  }
  b.box(surfaces.pier, v(67.39, 1.506, 0), 4.67, 0.779, 46.853)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 19; i++)
      d.box(rail, v(67.39 + 2.115 * s, 2.483, -20.76 + i * 2.305), 0.076, 1.194, 0.087)
    b.box(rail, v(67.39 + 2.115 * s, 3.046), 0.113, 0.133, 42)
  }

  // The green curtain wall leans over the water. The column and side
  // stair remain plumb, with a separate, narrower glazed watch room on top.
  const x = -79
  const box = (material: Finish, z: number, y: number, w: number, h: number, l: number, dx = 0) =>
    b.box(material, v(x + dx, y, z), w, h, l)
  box(0x97664c, 25.546, 3.122, 9.383, 6.399, 6.878)
  box(surfaces.pier, 26.262, 1.558, 14.22, 3.165, 8.182)
  box(pane, 26.399, 1.691, 14.343, 2.263, 8.384)
  box(ivory, 26.37, 3.19, 14.857, 0.319, 8.891)
  for (const dx of [-6.12, 6.12]) {
    b.bar(rail, v(x + dx, 0.02, 18.837), v(x + dx, 5.565, 18.837), 0.46)
    b.beam(ivory, v(x + dx, 0, 19.051), v(x + dx, 3.092, 25.947), 1.973, 0.415)
    for (let i = 0; i < 14; i++) {
      d.box(0xc5c4ba, v(x + dx, 0.241 + 0.22 * i, 19.079 + 0.499 * i), 1.877, 0.22, 0.513)
      d.bar(
        rail,
        v(x + dx - 0.898, 0.225 + 0.22 * i, 19.079 + 0.499 * i),
        v(x + dx - 0.898, 1.313 + 0.22 * i, 19.079 + 0.499 * i),
        0.038,
      )
    }
    b.bar(rail, v(x + dx - 0.898, 1.215, 19.079), v(x + dx - 0.898, 4.314, 26.033), 0.063)
  }
  const pos: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  const corners = [
    [-7.87, -9.397],
    [7.87, -9.397],
    [7.87, 9.397],
    [-7.87, 9.397],
  ]
  for (let i = 0; i < 4; i++) {
    const at = (u: number, f: number) => {
      const [a, b] = corners[i],
        [c, d] = corners[(i + 1) % 4]
      return v(x + a + (c - a) * u, 5.453 + 14.761 * f, 24.714 + b + (d - b) * u - 7.825 * f)
    }
    const n = pos.length / 3
    for (const [u, t] of [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]) {
      pos.push(...at(u, t).toArray())
      uv.push(u * 9, t * 4)
    }
    idx.push(n, n + 3, n + 1, n + 1, n + 3, n + 2)
    for (let j = 0; j <= 12; j++) {
      const t = j / 12
      b.beam(j % 3 === 0 ? rail : frame, at(0, t), at(1, t), 0.101, j % 3 === 0 ? 0.139 : 0.061)
    }
    for (let j = 0; j < 9; j++)
      b.bar(j === 0 ? ivory : frame, at(j / 9, 0), at(j / 9, 1), j === 0 ? 0.226 : 0.089, true)
  }
  surface(group, pos, uv, idx, pane).castShadow = true
  box(stone, 24.711, 5.297, 15.865, 0.393, 18.973)
  box(0xbcc3bf, 16.88, 20.363, 16.191, 0.452, 19.341)
  box(0x52676e, 16.901, 21.476, 12.838, 1.895, 14.734)
  for (let j = -3; j <= 3; j++) box(ivory, 16.88 + j * 2.077, 21.473, 12.971, 2.017, 0.099)
  box(0xe1e4df, 16.107, 22.76, 14.334, 0.692, 16.833)
  for (let i = 0; i < 3; i++) {
    const z = 19.345 + i * 1.878
    d.bar(rail, v(x, 23, z), v(x, 25 + i * 1.273, z), 0.062)
    d.box(0x4b5356, v(x, 24.859 + i * 1.103, z), 0.221, 0.191, 2.747)
  }
  signs.label(
    '아라한강갑문',
    '#12323b',
    '',
    424,
    88,
  )(v(x - 7.982, 18.794, 13.061), 8.602, 1.469, -Math.PI / 2)
}
