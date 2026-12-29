import { Vector3 } from 'three'
import type { Ground } from './terrain'
import type { Batch } from './geometry'
import type { Tile, WireInfo } from './atlas'

type NodeKind = WireInfo[3][number]
type Vertex = {
  x: number
  z: number
  tx: number
  tz: number
  kind: NodeKind
  cables: number
  lift: number
  foot?: Vector3
}
type Span = [Vertex, Vertex, number]
const cell = (x: number, z: number) => Math.round(x * 2) * 1048576 + Math.round(z * 2)
const tolerance2 = 0.37 ** 2
const terminal = (kind: NodeKind) => kind === 1 || kind === 2
export const armLength = (band: number) => (band === 1 ? 7.25 : 6.21)
export const gantryHeight = (kind: NodeKind) => (kind === 2 ? 19 : 14)

// The public data describes voltage, number of conductors and plan position.
// Attachment heights, spacing and sag are estimates. Keep attachment points
// shared with the tower renderer, even where a line crosses two map tiles.
function contact(n: Vertex, scale: number, band: number, index: number, circuits: number) {
  const cross = terminal(n.kind)
  const side = circuits === 1 ? (band === 1 ? 1 : -1) : [-1, 1, -0.56, 0.56][index]
  const offset =
    scale * (cross ? ((band * circuits + index + 0.5) / (circuits * 3) - 0.5) * 15 : side * armLength(band))
  return new Vector3(
    n.tz * offset,
    cross ? gantryHeight(n.kind) + 1.15 : 24.79 + band * 6 + n.lift,
    -n.tx * offset,
  )
}
export class PowerLines {
  private readonly nodes = new Map<number, Vertex>()
  private readonly edges: Span[] = []
  constructor(tiles: readonly Pick<Tile, 'boundaries' | 'features'>[]) {
    const placed = new Set<string>()
    const point = (x: number, z: number, kind: NodeKind) => {
      const k = cell(x, z)
      if (!this.nodes.has(k)) this.nodes.set(k, { x, z, tx: 0, tz: 0, kind, cables: 0, lift: 0 })
      return this.nodes.get(k)!
    }
    for (const tile of tiles) {
      for (const [path, kind, meta] of tile.boundaries) {
        if (kind !== 'wire') continue
        const kv = meta?.[1] ?? 0,
          cables = meta?.[2] || 6
        let a = point(path[0] * 0.5, path[1] * 0.5, meta?.[3][0] ?? 0)
        for (let i = 2; i < path.length; i += 2) {
          const b = point(path[i] * 0.5, path[i + 1] * 0.5, meta?.[3][i / 2] ?? 0)
          const c = cell(a.x, a.z),
            d = cell(b.x, b.z),
            key = c < d ? c + ':' + d : d + ':' + c
          if (!placed.has(key) && a !== b) {
            placed.add(key)
            this.edges.push([a, b, cables])
            const length = Math.hypot(b.x - a.x, b.z - a.z)
            const tx = (b.x - a.x) / length,
              tz = (b.z - a.z) / length
            for (const n of [a, b]) {
              const sign = n.tx * tx + n.tz * tz < 0 ? -1 : 1
              n.tx += tx * sign
              n.tz += tz * sign
              n.cables = Math.max(n.cables, cables)
              n.lift = Math.max(
                n.lift,
                kv >= 765 ? 16 : kv >= 345 ? 8 : 0,
                Math.min(10, Math.max(0, (length - 545) * 0.018)),
              )
            }
          }
          a = b
        }
      }
    }
    for (const p of this.nodes.values()) {
      const h = Math.hypot(p.tx, p.tz) || 1
      p.tx /= h
      p.tz /= h
    }
    for (const tile of tiles)
      for (const [kind, x, z] of tile.features) {
        if (kind !== 'tower') continue
        const p = this.support(x, z)
        if (p) {
          p.x = x
          p.z = z
        }
      }
  }
  get size() {
    return this.edges.length
  }
  *terminals() {
    for (const p of this.nodes.values()) if (p.kind !== 0) yield p
  }
  support(x: number, z: number) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const p = this.nodes.get(cell(x, z) + i * 1048576 + j)
        if (p && (p.x - x) ** 2 + (p.z - z) ** 2 < tolerance2) return p
      }
  }
  orientation(x: number, z: number) {
    const p = this.support(x, z)
    return p ? Math.atan2(p.tx, p.tz) : 0
  }

  *draw(batch: Batch, g: Ground, high: boolean) {
    const base = batch.root.position
    const foot = (n: Vertex) => (n.foot ??= new Vector3(n.x, g.onMesh(n.x, n.z) - 0.09, n.z).sub(base))
    let count = 0
    for (const [a, b, cables] of this.edges) {
      const dx = b.x - a.x,
        dz = b.z - a.z
      const t = Math.min(1, Math.max(0, ((base.x - a.x) * dx + (base.z - a.z) * dz) / (dx * dx + dz * dz)))
      const reach = Math.hypot(base.x - (a.x + t * dx), base.z - (a.z + t * dz))
      if (reach > 664) continue
      const begin = foot(a),
        end = foot(b),
        length = Math.hypot(dx, dz)
      const align = a.tx * b.tx + a.tz * b.tz < 0 ? -1 : 1
      const close = reach < (high ? 340 : 240)
      const circuits = Math.min(4, Math.max(1, Math.round(cables / 3)))
      const n = Math.max(4, Math.min(close ? 16 : 9, Math.ceil(length / (close ? 27 : 43))))
      const lowerA = begin.y + contact(a, 1, 0, 0, circuits).y
      const lowerB = end.y + contact(b, align, 0, 0, circuits).y
      let sag = Math.min(12.7, length * 0.035)
      for (let i = 1; i < n; i++) {
        const t = i / n
        const x = a.x + dx * t,
          z = a.z + dz * t
        const terrain = g.onMesh(x, z)
        const s = g.near(x, z)
        const under = s.closest && s.distance < 16 ? Math.max(terrain, s.closest.y) : terrain
        const margin = lowerA + (lowerB - lowerA) * t + base.y - under - 6.2
        sag = Math.max(0, Math.min(sag, margin / (4 * t * (1 - t))))
      }
      for (const band of close ? [0, 1, 2] : [1]) {
        for (let k = 0; k < (close ? circuits : Math.min(2, circuits)); k++) {
          if (++count % 8 === 0) yield
          const start = contact(a, 1, band, k, circuits).add(begin)
          const last = contact(b, align, band, k, circuits).add(end)
          let prev = start
          for (let j = 1; j <= n; j++) {
            const step = j / n
            const p = start.clone().lerp(last, step)
            p.y -= 4 * sag * step * (1 - step)
            batch.bar(0x444647, prev, p, 0.04, true, false, false)
            prev = p
          }
        }
      }
    }
  }
}
