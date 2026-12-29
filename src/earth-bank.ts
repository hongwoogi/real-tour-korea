import { packGround } from './ground-patches'
import * as T from 'three'
import { surface } from './geometry'
import { type Ground, soil } from './terrain'
import { clamp, lerp } from './route'

// Keep the projected verge narrow on flat roads. Where a road leaves a
// bridge, extend its fill down to the actual triangles of the lower bank.
// The hillside type fills behind a retaining wall, away from the rider.
const olive = new T.Color(0x637239),
  earth = new T.Color(0x726445)
const basalt = new T.Color(0x494946)
const columns = [0, 0.16, 0.54, 1]
export class EarthBank {
  private positions: number[] = []
  private indices: number[] = []
  private colors: number[] = []
  private mix: number[] = []
  constructor(
    private root: T.Group,
    private ground: Ground,
  ) {}
  row(
    previous: number | undefined,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    side: number,
    wall = 0,
  ) {
    const { ground, positions, indices, colors } = this
    const base = this.root.position,
      first = positions.length / 3,
      n = columns.length
    const h = y - ground.onMesh(x, z)
    const width = wall ? clamp(5.6 + h * 2.6, 5.6, 13.2) : clamp(0.49 + h * 2.85, 0.64, 3.96)
    for (let c = 0; c < n; c++) {
      const t = columns[c],
        u = x + dx * t * width,
        v = z + dz * t * width
      const floor = ground.onMesh(u, v)
      // Keep a narrow crest just under the lip. A little vertical overlap
      // at the toe closes cracks over uneven ground.
      const drop = wall ? t * t : t * (1.18 - 0.18 * t)
      let elevation = lerp(y - 0.041, floor - 0.125, drop)
      if (wall) elevation += wall * Math.sin(Math.PI * t) * 0.75
      else {
        const { closest, distance, ceiling } = ground.near(u, v)
        if (closest) {
          const d = distance - ground.route.half(closest.station)
          if (d < 1.46) elevation = Math.min(elevation, ceiling + 0.216 + Math.max(0, d - 0.4) * 0.15)
        }
      }
      positions.push(u - base.x, elevation - base.y, v - base.z)
      const color = c === 0 && !wall ? earth : olive
      colors.push(color.r, color.g, color.b)
      this.mix.push([0.08, 0.22, 0.68, 1][c])
      if (previous !== undefined && c > 0) {
        const a = previous + c - 1,
          b = first + c - 1
        if (side > 0) indices.push(a, a + 1, b, b, a + 1, b + 1)
        else indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
    return first
  }
  // A narrow road cutting occupies less than a DEM cell. Keep the toe
  // attached to the wall and blend the exposed face into the actual coarse
  // mesh, with its height and aspect determined by the uphill DSM sample.
  cutting(
    previous: number | undefined,
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    side: number,
    weight: number,
    canal = false,
  ) {
    const { ground, positions, indices, colors } = this
    const base = this.root.position,
      first = positions.length / 3
    const reach = canal ? 23.5 : 18.8
    const high = ground.route.atlas.sample(x + dx * reach, z + dz * reach).bed
    const rise = clamp(high - y, 0, canal ? 19 : 23)
    const slope = canal ? 1.03 : 1.73
    const rough =
      Math.sin(x * 0.52 - z * 0.16) * 0.26 +
      Math.cos(x * 0.33 + z * 0.54) * 0.19 +
      Math.sin(x * 2.8 + z * 0.54) * 0.12
    const run = canal ? [0, 0.39, 2.38, 6.83, 12, 18, 24, 28] : [0, 0.45, 1.21, 3.6, 7.09, 10.51, 16.88, 23]
    for (let i = 0; i < run.length; i++) {
      const d = run[i],
        u = x + dx * d,
        v = z + dz * d
      const floor = ground.onMesh(u, v)
      const tail = clamp((d - reach * 0.54) / (run.at(-1)! - reach * 0.54))
      const face = y - 0.065 + Math.min(Math.max(0, d - 0.45) * slope, rise) * (0.99 + rough * 0.092)
      const amount = weight * (1 - tail * tail * (3 - 2 * tail))
      const elevation = lerp(floor - 0.125, Math.max(face, floor + 0.16), amount)
      positions.push(u - base.x, elevation - base.y, v - base.z)
      const c = canal ? olive : basalt
      colors.push(c.r, c.g, c.b)
      this.mix.push(Math.max(0.033, tail * tail, 1 - weight))
      if (previous !== undefined && i) {
        const a = previous + i - 1,
          b = first + i - 1
        if (side > 0) indices.push(a, a + 1, b, b, a + 1, b + 1)
        else indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }
    return first
  }
  // Barycentric interpolation over the exact two triangles of a bank
  // cell, so plants follow the close-up cutting instead of the coarse DEM.
  rootAt(a: number, b: number, col: number, u: number, t: number) {
    const f = a + col,
      g = b + col,
      ps = this.positions
    const first = u + t < 1
    const p = first ? f : g + 1
    const sample = (n: number) =>
      ps[p * 3 + n] * Math.abs(1 - u - t) +
      ps[(f + 1) * 3 + n] * (first ? u : 1 - t) +
      ps[g * 3 + n] * (first ? t : 1 - u)
    return new T.Vector3(sample(0), sample(1), sample(2))
  }
  finish() {
    if (!this.indices.length) return
    const mesh = surface(this.root, this.positions, [], this.indices, soil, this.colors)
    mesh.name = 'embankment'
    const g = mesh.geometry,
      base = this.root.position
    g.setAttribute('groundData', new T.Uint8BufferAttribute(new Uint8Array(this.mix.length * 4), 4, true))
    for (let i = 0; i < this.mix.length; i++) {
      const k = i * 3
      this.ground.blendSoil(this.positions[k] + base.x, this.positions[k + 2] + base.z, g, i, this.mix[i])
    }
    packGround(g)
  }
}
