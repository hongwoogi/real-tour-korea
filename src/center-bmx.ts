import * as T from 'three'
import { compact } from './budget'
import { canvasTexture, surfaces } from './assets'
import { surface, v } from './geometry'
import type { CenterKit } from './center-kit'

// Gwangnaru BMX. OSM way 1150654344 is the edge of the track,
// not a lane centre. Reconstruct four straights and three banked
// returns between the measured edges. The rollers are photo estimates.
export function bmxCircuit(k: CenterKit) {
  k.clear(4.83, -6.144, 115, 57.52)
  const { b, d, signs } = k
  const dirt = (colour: number) => {
    const mat = new T.MeshStandardMaterial({ roughness: 0.983, color: colour, map: aggregate })
    return mat
  }
  // Light ground, darker reddish rollers. A single small texture is
  // shared by the strips and released when the local scene is evicted.
  let state = 54
  const rand = () => (state = Math.imul(state, 16807) >>> 0) / 4294967296
  const aggregate = canvasTexture(256, 256, (c) => {
    const a = c.createImageData(256, 256)
    for (let i = 0; i < 65536; i++) {
      let col = Math.floor(176 + rand() * 74)
      if (rand() < 0.111) col -= Math.floor(rand() * 82)
      for (let k = 0; k < 3; k++) a.data[i * 4 + k] = col
      a.data[i * 4 + 3] = 255
    }
    c.putImageData(a, 0, 0)
    c.fillStyle = 'rgba(49,28,8,.072)'
    for (let i = 0; i < 42; i++) c.fillRect(rand() * 252, 0, 0.975 + rand() * 1.3, 256)
  })
  aggregate.wrapS = aggregate.wrapT = T.RepeatWrapping
  const soil = dirt(0xe19f75),
    clay = dirt(0xe8b58a),
    paved = dirt(0x816458)
  const bands = new Map<T.Material, { pos: number[]; uv: number[]; tri: number[] }>()
  const record = (mat: T.Material) => {
    if (!bands.has(mat)) bands.set(mat, { pos: [], uv: [], tri: [] })
    return bands.get(mat)!
  }
  const bed = (x: number, z: number) => k.bed(x, z)
  const width = 3.411
  const section = (x: number, z: number, a: number, h: number, bank: number) => {
    const normal = [-Math.sin(a), Math.cos(a)]
    return [-width - 1.462, -width, 0, width, width + 1.462].map((w, i) => {
      const u = x + w * normal[0],
        t = z + w * normal[1]
      const berm = Math.abs(bank) * (0.497 - ((bank * w) / width) * 0.5)
      const rise = i === 0 || i === 4 ? -0.086 : h + berm + 0.123
      return v(u, bed(u, t) + rise, t)
    })
  }
  let last: T.Vector3[] | undefined,
    m = 0
  const link = (p: T.Vector3[], finish: T.Material) => {
    if (last) {
      const dist = p[2].distanceTo(last[2])
      for (let i = 0; i < 4; i++) {
        const { pos, uv, tri } = record(i === 0 || i === 3 ? surfaces.grass : finish)
        const j = pos.length / 3
        pos.push(...last[i].toArray(), ...last[i + 1].toArray(), ...p[i].toArray(), ...p[i + 1].toArray())
        uv.push(i, m * 0.239, i + 1, m * 0.239, i, (m + dist) * 0.239, i + 1, (m + dist) * 0.239)
        tri.push(j, j + 1, j + 2, j + 2, j + 1, j + 3)
      }
      m += dist
    }
    last = p
  }
  const Z = [-23.36, -11.16, 0.94, 13.24]
  const X = [22.359, -31.63, 34.67, -39.76, 60.563]
  const wave = [
    [
      [17, 5.3, 1.329],
      [27.8, 4.76, 0.845],
      [39, 4.982, 1.113],
    ],
    [
      [16.814, 6.74, 1.348],
      [31.86, 5.592, 1.594],
      [42.53, 3.76, 0.91],
      [51.88, 4.61, 1.118],
    ],
    [
      [13, 4.93, 0.763],
      [24.17, 4.684, 0.91],
      [37.21, 6.418, 1.342],
      [55, 5.64, 0.876],
      [62.28, 3.041, 0.528],
    ],
    [
      [12, 4.32, 1.046],
      [26, 5.383, 1.771],
      [43.86, 5.28, 1.305],
      [56.873, 4.121, 0.851],
      [65.964, 4.298, 0.955],
      [78.421, 4.312, 0.664],
    ],
  ]
  const arrow = signs.label('→', '#fbfaf2', '', 290, 128)
  for (let i = 0; i < 4; i++) {
    const z = Z[i],
      s = i % 2 === 0 ? -1 : 1,
      a = s < 0 ? Math.PI : 0
    const len = Math.abs(X[i + 1] - X[i]),
      steps = Math.ceil(len / (compact ? 0.951 : 0.623))
    for (let j = 0; j <= steps; j++) {
      const u = (j * len) / steps
      const x = X[i] + u * s
      let h = i === 0 ? 3.017 * Math.cos(Math.min(1, u / 14.99) * Math.PI * 0.5) ** 2 : 0
      for (const [c, r, y] of wave[i]) {
        if (Math.abs(u - c) < r) h += y * Math.cos(((u - c) / r) * Math.PI * 0.5) ** 2
      }
      link(section(x, z, a, h, 0), h > 0.41 ? clay : soil)
    }
    if (i < 3)
      for (let j = -21; j <= 19; j++) {
        const x = j * 1.367 + rand() * 0.763,
          z0 = z + 5.34 + 1.472 * rand()
        d.model(
          'meadow-grass-patch2',
          v(x, bed(x, z0) - 0.026, z0),
          0.24 + 0.26 * rand(),
          rand() * 6.2,
          0xcdd076,
          false,
        )
      }
    const mid = s > 0 ? X[i + 1] - 5.774 : X[i + 1] + 5.864
    arrow(v(mid, bed(mid, z) + 0.179, z), 2.94, 1.621, a, -Math.PI / 2)
    if (i === 3) break
    const r = (Z[i + 1] - z) * 0.5
    const n = compact ? 18 : 29
    for (let j = 1; j <= n; j++) {
      const u = (j * Math.PI) / n
      link(
        section(
          X[i + 1] + s * r * Math.sin(u),
          z + r * (1 - Math.cos(u)),
          a + s * u,
          0,
          1.33 * s * Math.sin(u),
        ),
        paved,
      )
    }
  }
  for (const [mat, { pos, uv, tri }] of bands) {
    const mesh = surface(k.group, pos, uv, tri, mat)
    mesh.castShadow = true
    if (mat === soil) mesh.userData.ownedSign = mat
    else if (mat === clay || mat === paved) mesh.userData.ownedEffect = true
    mesh.name = '광나루 BMX 굴곡'
  }
  const x = X[0],
    z = Z[0],
    y = bed(x, z) + 3.139
  b.box(0xb7a999, v(x + 2.203, y - 0.163, z), 4.4, 0.315, 7.224)
  for (const s of [-1, 1]) {
    const side = z + s * 3.501
    for (let i = 0; i < 5; i++) {
      const p = x + i * 1.07
      b.bar(0x57635e, v(p, bed(p, side) - 0.19, side), v(p, y + 1.162, side), 0.071)
    }
    for (const h of [0.397, 0.81, 1.169]) d.bar(0x747d79, v(x, y + h, side), v(x + 4.318, y + h, side), 0.046)
  }
  for (let i = 0; i < 14; i++)
    b.box(0xc1bba9, v(x + 4.55 + i * 0.327, y - 0.169 - i * 0.221, z), 0.38, 0.259, 3.963)
  signs.label('BMX', '#e8f1f3', '#1a5598')(v(x - 0.088, y - 0.338, z), 6.256, 0.628, -Math.PI / 2)
}
