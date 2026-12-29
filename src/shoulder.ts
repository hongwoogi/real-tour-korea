import { packGround } from './ground-patches'
import * as T from 'three'
import { type Frame, clamp, lerp } from './route'
import { type Ground, soil } from './terrain'
import { surface } from './geometry'

// One continuous cross section for the road, the grass and the roots of
// individual plants. Distance is measured outwards from the concrete lip.
export function vergeLevel(m: number, side: number, d: number, path = false) {
  const length = path ? 2.16 : 3.84
  const u = clamp(d / length)
  const edge = path ? -0.037 : -0.061
  const hollow = 0.013 * Math.sin(0.94 * m + side * 5) + 0.023 * Math.sin(0.357 * m + side * 3.9)
  return edge + u * (0.01 + hollow * 2) - u * u * (0.51 + 0.071 * Math.sin(0.111 * m + side) + hollow * 1.5)
}

const tint = new T.Color(0x576d40)
export class Shoulder {
  private xyz: number[] = []
  private uv: number[] = []
  private index: number[] = []
  private biome: number[] = []
  private color: number[] = []
  constructor(
    private root: T.Group,
    private ground: Ground,
    private start: number,
    private frame: (d: number) => Frame,
    private near: boolean,
  ) {}
  add(side: number, path: boolean, from: number, to: number) {
    if (!(to > from)) return
    const { ground, root, xyz, uv, biome, color, index } = this
    const steps = Math.ceil((to - from) / (this.near ? 1 : 2))
    const columns = 5
    const intv = path ? 0.54 : 0.96
    for (let i = 0; i <= steps; i++) {
      const d = lerp(from, to, i / steps)
      const f = this.frame(d),
        m = d + this.start
      const reach = ground.route.half(m) + 0.17 + (path ? 2.04 : 0)
      const windrow = 0.07 * Math.sin(m * 0.535 + side * 4.85) + 0.05 * Math.sin(m * 0.18)
      const first = xyz.length / 3
      for (let j = 0; j < columns; j++) {
        const u = j / (columns - 1),
          dist = intv * j * (1 + u * windrow)
        const offset = side * (dist + reach)
        const x = f.p.x + f.right.x * offset,
          z = f.p.z + f.right.z * offset
        let y = f.p.y + vergeLevel(m, side, dist, path)
        if (j >= 3) {
          const bed = ground.onMesh(x, z)
          y =
            j === 4
              ? Math.min(y, bed - 0.079)
              : lerp(y, Math.max(y - 0.51, Math.min(f.p.y - 0.24, bed + 0.13)), 0.52)
        }
        const local = ground.near(x, z)
        // Where two hairpins touch, stay beneath the lower carriageway.
        if (local.closest && Math.abs(local.closest.station - m) > 7) y = Math.min(y, local.ceiling + 0.317)
        const chm = ground.route.atlas.treeCover(x, z)
        const shade = chm < 0 ? 0.06 : (chm >> 5) / 7
        const scale = (0.88 + 0.12 * u) * (0.944 + 0.077 * Math.sin(x * 1.22 + z * 0.493))
        xyz.push(x - root.position.x, y - root.position.y, z - root.position.z)
        uv.push(x, z)
        color.push(tint.r * scale, tint.g * scale, tint.b * scale)
        biome.push(0, Math.round(255 * shade * clamp((reach + dist - 1) / 5)), 0, 0)
      }
      if (i)
        for (let j = 0; j < columns - 1; j++) {
          const a = first - columns + j + (side === 1 ? 0 : 1),
            b = a + side
          index.push(a, b, a + columns, b, b + columns, a + columns)
        }
    }
  }
  finish() {
    if (!this.index.length) return
    const mesh = surface(this.root, this.xyz, [], this.index, soil, this.color)
    mesh.geometry.setAttribute('groundData', new T.Uint8BufferAttribute(this.biome, 4, true))
    for (let i = 0; i < this.uv.length / 2; i++) {
      const j = i % 5
      if (j < 1) continue
      this.ground.blendSoil(
        this.uv[i * 2],
        this.uv[i * 2 + 1],
        mesh.geometry,
        i,
        j > 2 ? 1 : j === 2 ? 0.66 : 0.22,
      )
    }
    packGround(mesh.geometry)
    mesh.name = 'road shoulder'
    return mesh
  }
}
