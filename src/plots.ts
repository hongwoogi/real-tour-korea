import type { GroundArea, Tile } from './atlas'
import type { Route } from './route'

export const plotNames: Record<string, string> = {
  pond: '소규모 수면',
  parking: '주차장',
  pitch: '체육시설',
  farmland: '농경지',
  playground: '놀이터',
  pier: '잔교',
  plaza: '광장',
  platform: '승강장',
  helipad: '헬기장',
  track: '트랙',
  swimming_pool: '수영장',
  fitness_station: '운동 공간',
  bicycles: '자전거 주차장',
  breakwater: '방파제',
  orchard: '과수원',
  greenhouse_horticulture: '시설재배지',
}
export const sports: Record<string, string> = {
  soccer: '축구장',
  tennis: '테니스장',
  basketball: '농구장',
  baseball: '야구장',
  badminton: '배드민턴장',
  volleyball: '배구장',
  footvolley: '족구장',
  futsal: '풋살장',
  jokgu: '족구장',
  foot_volleyball: '족구장',
  running: '육상 트랙',
  skateboard: '스케이트 공원',
}
export function isFarm(kind: string) {
  return kind === 'farmland' || kind === 'greenhouse_horticulture' || kind === 'orchard'
}
export function hasPoint(plot: GroundArea, x: number, z: number) {
  const [a, b, c, d] = plot[6]
  if (x < a || z < b || x > c || z > d) return false
  let inside = false
  x *= 2
  z *= 2
  // Test all rings with even-odd fill. The courtyards of parking areas
  // and the infield of an athletics track can contain separate features.
  for (const ring of plot[5])
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (
        ring[i + 1] > z !== ring[j + 1] > z &&
        x < ring[i] + ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1])
      )
        inside = !inside
    }
  return inside
}

const cell = (x: number, z: number) => Math.floor(x / 64) * 65536 + Math.floor(z / 64)
export class Plots {
  readonly list: GroundArea[] = []
  private cells = new Map<number, GroundArea[]>()
  private pass?: {
    x: number
    z: number
    sin: number
    cos: number
    half: number
    radius: number
    grade: number
  }
  constructor(tiles: Iterable<Tile>, route: Route, at: number) {
    const { x: cx, z: cz } = route.pos(at)
    const seen = new Set<number>()
    for (const tile of tiles)
      for (const p of tile.plots ?? []) {
        const [left, top, right, bottom, x, z, half, radius, yaw] = p[6]
        if (seen.has(p[0]) || left > cx + 465 || right < cx - 465 || top > cz + 465 || bottom < cz - 465)
          continue
        seen.add(p[0])
        this.list.push(p)
        // A surface height sample on the steep, wooded flanks at Ihwaryeong
        // cuts through the rest area. Use its actual mapped envelope and the
        // road level at the entrance as a local constraint on the DEM.
        if (p[0] === 1228755477) {
          const gate = route.stations.find((s) => s.access?.node === 3362978527)
          if (gate)
            this.pass = {
              x,
              z,
              sin: Math.sin(yaw),
              cos: Math.cos(yaw),
              half,
              radius,
              grade: route.elevation(gate.at) - 0.47,
            }
        }
        if (isFarm(p[1])) continue
        for (let i = left; i <= right + 64; i += 64)
          for (let j = top; j <= bottom + 64; j += 64) {
            const key = cell(i, j)
            let a = this.cells.get(key)
            if (!a) this.cells.set(key, (a = []))
            a.push(p)
          }
      }
  }
  // Rasterize field direction directly onto the 4 m near mesh. There is
  // no extra GPU texture, and a 9 km field never enters a draw buffer.
  furrows(ox: number, oz: number) {
    let out: Uint8Array | undefined
    for (const [id, kind, , , , rings, rect] of this.list) {
      if (!isFarm(kind)) continue
      const angle = (rect[8] + Math.PI * 0.5) % Math.PI
      const direction = Math.max(1, Math.round((angle * 255) / Math.PI))
      const top = Math.max(0, Math.ceil((rect[1] - oz) / 4) + 96)
      const end = Math.min(192, Math.floor((rect[3] - oz) / 4) + 96)
      if (top > end || !id) continue
      out ??= new Uint8Array(193 * 193)
      const cuts: number[] = []
      for (let row = top; row <= end; row++) {
        const z = 2 * (oz + 4 * (row - 96))
        cuts.length = 0
        for (const ring of rings)
          for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            if (ring[i + 1] > z === ring[j + 1] > z) continue
            const x = ring[i] + ((ring[j] - ring[i]) * (z - ring[i + 1])) / (ring[j + 1] - ring[i + 1])
            cuts.push(Math.ceil((x * 0.5 - ox) / 4) + 96)
          }
        cuts.sort((a, b) => a - b)
        const start = 193 * row
        for (let i = 0; i + 1 < cuts.length; i += 2) {
          const l = Math.max(cuts[i], 0),
            r = Math.min(cuts[i + 1], 193)
          if (l < r) out.fill(direction, start + l, start + r)
        }
      }
    }
    return out
  }
  occupy(x: number, z: number) {
    const bucket = this.cells.get(cell(x, z))
    if (bucket) for (const plot of bucket) if (hasPoint(plot, x, z)) return true
    return false
  }
  adjust(x: number, z: number, y: number) {
    const p = this.pass
    if (!p || Math.abs(x - p.x) > 138 || Math.abs(z - p.z) > 138) return y
    const u = Math.max(0, Math.abs((x - p.x) * p.cos + (z - p.z) * p.sin) - p.half - 2)
    const v = Math.max(0, Math.abs((z - p.z) * p.cos - (x - p.x) * p.sin) - p.radius - 2)
    const t = Math.min(1, Math.sqrt(u * u + v * v) / 79)
    return p.grade + (y - p.grade) * t * t * (3 - 2 * t)
  }
}
