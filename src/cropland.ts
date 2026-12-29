import type { Vector3 } from 'three'
import { compact } from './budget'
import { insideField, type Field } from './fields'
import type { Tile } from './atlas'

// One local data texture for all plots. Use integral metre origins to keep
// crop lines and the subpixel field boundaries stable when the world shifts.
export const metres = 640,
  edge = compact ? 320 : 640
const scale = edge / metres
export class Cropland {
  readonly fields: Field[] = []
  readonly stats = { arcs: 0, matched: 0, extra: 0, orchard: 0 }
  readonly data?: Uint8Array
  readonly x: number
  readonly z: number
  constructor(local: Iterable<Tile>, p: Vector3) {
    this.x = Math.round(p.x / 64) * 64
    this.z = Math.round(p.z / 64) * 64
    const r = metres / 2
    for (const tile of local) {
      if (!tile.farms) continue
      for (const field of tile.farms.inBox(this.x - r, this.z - r, this.x + r, this.z + r))
        this.fields.push(field)
    }
    if (this.fields.length) this.data = new Uint8Array(edge * edge * 4)
  }
  // Only the plot shader and close vegetation need a lookup. Do not
  // retain another spatial index or tessellate individual fields for WebGL.
  at(x: number, z: number) {
    if (!this.data) return 0
    const u = Math.floor((x - this.x) * scale + edge * 0.5),
      v = Math.floor((z - this.z) * scale + edge * 0.5)
    if (u >= 0 && u < edge && v >= 0 && v < edge) return Math.round(this.data[(u + edge * v) * 4 + 2] / 51)
    return 0
  }
  exact(x: number, z: number) {
    return this.fields.find((f) => insideField(f, x, z))
  }
  *paint() {
    if (!this.data) return
    const data = this.data
    const word = new Uint32Array(data.buffer)
    const x0 = this.x - metres * 0.5,
      z0 = this.z - metres * 0.5
    const cuts: number[] = []
    let cost = 0
    for (const p of this.fields) {
      const first = Math.max(0, Math.ceil((p.z0 - z0) * scale - 0.5))
      const last = Math.min(edge, Math.ceil((p.z1 - z0) * scale - 0.5))
      const angle = Math.round((p.angle * 255) / Math.PI)
      const variant = (p.seed % 39) - 19
      // Red is reserved for canopy occlusion. The high two channels
      // carry class with a small signed tone offset, and boundary coverage.
      const fill = (angle << 8) | ((p.kind * 51 + variant) << 16) | (255 << 24)
      // Even-odd scan includes inner holes and needle-shaped fields.
      for (let j = first; j < last; j++) {
        const z = z0 + (j + 0.5) / scale
        cuts.length = 0
        for (const r of p.rings)
          for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) {
            if (r[i + 1] > z === r[k + 1] > z) continue
            const x = r[k] + ((r[i] - r[k]) * (z - r[k + 1])) / (r[i + 1] - r[k + 1])
            cuts.push((x - x0) * scale - 0.5)
          }
        cuts.sort((a, b) => a - b)
        for (let i = 0; i + 1 < cuts.length; i += 2) {
          const a = Math.max(0, Math.ceil(cuts[i])),
            b = Math.min(edge, Math.ceil(cuts[i + 1]))
          if (a < b) word.fill(fill, j * edge + a, j * edge + b)
        }
      }
      cost += last - first
      if (cost > 1100) {
        cost = 0
        yield
      }
    }
    // Keep a vegetated lip between contiguous fields. Use projected edge
    // distance at the texel centre, also for diagonal boundaries and holes.
    const r = 1.26 * scale
    for (const f of this.fields)
      for (const p of f.rings) {
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const a = (p[i] - x0) * scale - 0.5,
            b = (p[i + 1] - z0) * scale - 0.5
          const dx = (p[j] - p[i]) * scale,
            dz = (p[j + 1] - p[i + 1]) * scale
          const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 6))
          const inv = 1 / (dx * dx + dz * dz || 1)
          for (let k = 0; k < n; k++) {
            const u = a + ((k + 0.5) * dx) / n,
              v = b + ((k + 0.5) * dz) / n
            const rx = (0.5 * Math.abs(dx)) / n + r,
              rz = (0.5 * Math.abs(dz)) / n + r
            const x1 = Math.min(edge - 1, u + rx),
              z1 = Math.min(edge - 1, v + rz)
            for (let z = Math.max(0, Math.ceil(v - rz)); z <= z1; z++)
              for (let x = Math.max(0, Math.ceil(u - rx)); x <= x1; x++) {
                const t = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) * inv))
                const d = Math.sqrt((x - a - t * dx) ** 2 + (z - b - t * dz) ** 2) / r
                if (d >= 1) continue
                const index = (z * edge + x) * 4 + 3
                data[index] = Math.min(data[index], Math.round(d * d * (3 - 2 * d) * 255))
              }
          }
          cost += n
        }
        if (cost > 600) {
          cost = 0
          yield
        }
      }
  }
}
