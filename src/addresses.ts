// MOIS road-address building outlines. This is an online visualisation only.
// Request only the current in-game viewport, without IDs, names or addresses.
// Never put responses in the game assets, a service worker, or local storage.
import type { Building, Tile } from './atlas'
import { compact } from './budget'
import { special, replaced, metroName } from './sites'

const url = 'https://portal.esrikr.com/arcgis/rest/services/MOIS_KR_Buildings_v2/FeatureServer/0/query'
const east = 920815.3053288686,
  north = 1951269.3887749542
type Item = {
  attributes: { gro_flo_co: number | null; bdtyp_cd: string | null }
  geometry?: { rings?: [number, number][][] }
}
type ResponseBody = { features: Item[]; error?: unknown; exceededTransferLimit?: boolean }
type Bounds = { x0: number; x1: number; z0: number; z1: number; area: number; building: Building }
const cell = (i: number, j: number) => i * 65536 + j
const bin = (q: number) => Math.floor(q / 80) // half metre coordinates
function area(p: number[]) {
  let a = 0
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) a += p[j] * p[i + 1] - p[i] * p[j + 1]
  return a * 0.125
}
function bounds(b: Building): Bounds {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity
  const p = b[0]
  for (let i = 0; i < p.length; i += 2) {
    x0 = Math.min(x0, p[i])
    x1 = Math.max(x1, p[i])
    z0 = Math.min(z0, p[i + 1])
    z1 = Math.max(z1, p[i + 1])
  }
  return { x0, x1, z0, z1, building: b, area: Math.abs(area(p)) }
}
function contains(p: number[], x: number, z: number) {
  let inside = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i])
      inside = !inside
  }
  return inside
}
function onSite(b: Building, x: number, z: number) {
  return contains(b[0], x, z) && !b[8]?.some((p) => contains(p, x, z))
}

// Distance to a facade segment in the same half-metre coordinates as
// onSite(). Include stairwells and courtyards, without closing their holes.
function edgeTouches(p: number[], x: number, z: number, r2: number) {
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const dx = p[i] - p[j],
      dz = p[i + 1] - p[j + 1]
    const a = x - p[j],
      b = z - p[j + 1]
    const f = Math.max(0, Math.min(1, (a * dx + b * dz) / (dx * dx + dz * dz || 1)))
    if ((a - dx * f) ** 2 + (b - dz * f) ** 2 <= r2) return true
  }
  return false
}

// The merged set actually accepted by the current 3D scene. The online
// address layer alone cannot protect local buildings in offline mode.
export class NearBuildings {
  private bins = new Map<number, Bounds[]>()
  readonly nearby: Building[] = []
  add(b: Building, close: boolean) {
    if (close) this.nearby.push(b)
    const item = bounds(b)
    // Include a five-metre halo, covering bush roots through tree crowns.
    for (let i = bin(item.x0 - 10); i <= bin(item.x1 + 10); i++)
      for (let j = bin(item.z0 - 10); j <= bin(item.z1 + 10); j++) {
        const k = cell(i, j)
        if (!this.bins.has(k)) this.bins.set(k, [])
        this.bins.get(k)!.push(item)
      }
  }
  near(x: number, z: number, r = 0) {
    x *= 2
    z *= 2
    r *= 2
    const group = this.bins.get(cell(bin(x), bin(z)))
    if (!group) return false
    for (const { building: b, x0, x1, z0, z1 } of group) {
      if (x < x0 - r || x > x1 + r || z < z0 - r || z > z1 + r) continue
      if (onSite(b, x, z)) return true
      if (r > 0 && (edgeTouches(b[0], x, z, r * r) || b[8]?.some((p) => edgeTouches(p, x, z, r * r))))
        return true
    }
    return false
  }
}

// Estimate intersection over the overlapping box rather than comparing only
// axis-aligned bounds. Adjacent diagonal towers often have overlapping boxes.
function overlap(a: Bounds, b: Bounds) {
  const x = Math.max(a.x0, b.x0),
    z = Math.max(a.z0, b.z0)
  const w = Math.min(a.x1, b.x1) - x,
    h = Math.min(a.z1, b.z1) - z
  if (w <= 0 || h <= 0 || w * h < Math.min(a.area, b.area) * 0.8) return 0
  let n = 0
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 8; j++) {
      const u = x + (w * (i + 0.5)) / 8,
        v = z + (h * (j + 0.5)) / 8
      if (onSite(a.building, u, v) && onSite(b.building, u, v)) n++
    }
  return Math.min(a.area, b.area, (n * w * h) / 256)
}
function parse(feature: Item, cx: number, cz: number, radius: number) {
  const parts: Building[] = []
  const floors = Number(feature.attributes.gro_flo_co)
  const levels = Number.isInteger(floors) && floors > 0 && floors <= 130 ? floors : 0
  const code = feature.attributes.bdtyp_cd?.slice(0, 2)
  const use =
    code === '02' ? 1 : code === '17' || code === '18' ? 2 : ['07', '14', '15'].includes(code ?? '') ? 3 : 0
  for (const ring of feature.geometry?.rings ?? []) {
    if (ring.length < 4 || ring.length > 4096) continue
    const p: number[] = []
    for (const [e, n] of ring) {
      const x = Math.round((e - east) * 2),
        z = Math.round((north - n) * 2)
      if (
        !Number.isFinite(x + z) ||
        Math.abs(x * 0.5 - cx) > radius + 950 ||
        Math.abs(z * 0.5 - cz) > radius + 950
      ) {
        p.length = 0
        break
      }
      if (x !== p.at(-2) || z !== p.at(-1)) p.push(x, z)
    }
    if (p.length >= 2 && p[0] === p.at(-2) && p[1] === p.at(-1)) p.length -= 2
    if (p.length < 6) continue
    const sqm = area(p)
    // ArcGIS exterior rings run clockwise in the original east/north CRS.
    if (sqm >= 13) parts.push([p, Math.round(levels * 30.7), use, levels ? 7 : 0, 0, 0, 3, levels])
    else if (sqm < -9) {
      const outer = parts.find((b) => contains(b[0], p[0], p[1]))
      if (outer) (outer[8] ??= []).push(p)
    }
  }
  return parts
}

class LocalLayer {
  private merged = new WeakMap<Tile, Building[]>()
  private bins = new Map<number, Bounds[]>()
  count = 0
  at(tile: Tile) {
    return this.merged.get(tile) ?? tile.buildings
  }
  occupied(x: number, z: number) {
    const group = this.bins.get(cell(bin(x * 2), bin(z * 2)))
    if (group) for (const { building } of group) if (onSite(building, x * 2, z * 2)) return true
    return false
  }
  build(tiles: Tile[], features: Item[], x: number, z: number, radius: number) {
    const additions = new Map<Tile, Building[]>()
    for (const item of features) {
      for (const b of parse(item, x, z, radius)) {
        const a = bounds(b),
          u = (a.x0 + a.x1) * 0.25,
          v = (a.z0 + a.z1) * 0.25
        // Some address polygons cover both the podium and its tower.
        // Preserve the separate local footprint and hand-built landmark.
        if (
          replaced(u, v) ||
          special.some(
            ([px, pz]) =>
              px * 2 >= a.x0 &&
              px * 2 <= a.x1 &&
              pz * 2 >= a.z0 &&
              pz * 2 <= a.z1 &&
              onSite(b, px * 2, pz * 2),
          )
        )
          continue
        const t = tiles.find((t) => u >= t.x && v >= t.z && u < t.x + 4096 && v < t.z + 4096)
        if (!t) continue
        if (!additions.has(t)) additions.set(t, [])
        additions.get(t)!.push(b)
        this.count++
        for (let i = bin(a.x0); i <= bin(a.x1); i++)
          for (let j = bin(a.z0); j <= bin(a.z1); j++) {
            const k = cell(i, j)
            if (!this.bins.has(k)) this.bins.set(k, [])
            this.bins.get(k)!.push(a)
          }
      }
    }
    if (!this.count) return
    const scores = new Map<Bounds, { score: number; from: Building }>()
    const excluded = new Set<Bounds>()
    const overlaps = new Map<Building, Bounds[]>()
    // An address outline can describe a staircase, a shop under a
    // station or an annex. A small contained polygon must not erase a
    // separately mapped and register-matched site.
    const nearby: Tile[] = []
    for (const t of tiles) {
      if (
        t.x > x + radius + 350 ||
        t.z > z + radius + 350 ||
        t.x + 4096 < x - radius - 350 ||
        t.z + 4096 < z - radius - 350
      )
        continue
      nearby.push(t)
      for (const b of t.buildings) {
        if (Math.abs(b[0][0] * 0.5 - x) > radius + 400 || Math.abs(b[0][1] * 0.5 - z) > radius + 400) continue
        const a = bounds(b),
          tested = new Set<Bounds>()
        const groupings: Bounds[] = []
        for (let i = bin(a.x0); i <= bin(a.x1); i++)
          for (let j = bin(a.z0); j <= bin(a.z1); j++) {
            const group = this.bins.get(cell(i, j))
            if (!group) continue
            for (const candidate of group) {
              if (tested.has(candidate)) continue
              tested.add(candidate)
              const common = overlap(a, candidate)
              if (common < 0.24 * Math.min(a.area, candidate.area) || !common) continue
              const score = common / (a.area + candidate.area - common)
              // A flat replacement would erase mapped podiums and setbacks.
              // A floor count can describe an entire complex. A mapped
              // lower annex must not inherit the floors of a separate tower.
              const floors = candidate.building[7] || 0
              const conflicting = b[3] === 1 && floors > 0 && (b[1] < 21 * floors || b[1] > 64 * floors + 80)
              if (b[10] || b[3] === 10 || conflicting || metroName(b[0])) {
                excluded.add(candidate)
                continue
              }
              if (b[9] && b[6] !== 2 && score < 0.72) {
                if (common >= 0.35 * candidate.area || common >= 0.45 * a.area) excluded.add(candidate)
                continue
              }
              groupings.push(candidate)
              // Transfer trusted attributes only across corresponding outlines.
              if (score >= 0.56 && score > (scores.get(candidate)?.score ?? 0))
                scores.set(candidate, { score, from: b })
            }
          }
        if (groupings.length) overlaps.set(b, groupings)
      }
    }
    const drop = new Set(Array.from(excluded, (b) => b.building))
    if (drop.size) {
      this.count -= drop.size
      for (const [k, list] of this.bins) {
        if (list.some((b) => excluded.has(b)))
          this.bins.set(
            k,
            list.filter((b) => !excluded.has(b)),
          )
      }
    }
    for (const t of nearby) {
      const visible = t.buildings.filter((b) => !overlaps.get(b)?.some((c) => !excluded.has(c)))
      const extra = additions.get(t)
      if (extra) visible.push(...extra.filter((b) => !drop.has(b)))
      if (extra || visible.length !== t.buildings.length) this.merged.set(t, visible)
    }
    for (const [{ building: match }, { from: b, score }] of scores) {
      if (drop.has(match)) continue
      const sameLevels = !match[7] || !b[7] || Math.abs(match[7] - b[7]) <= 1
      const hasHeight = b[3] === 1 || b[3] === 4 || b[3] === 8
      if ((hasHeight && sameLevels) || (!match[7] && b[1]) || (b[3] === 5 && b[7] === match[7])) {
        match[1] = b[1]
        match[3] = b[3]
        if (b[11]) match[11] = b[11]
        if (b[7]) match[7] = b[7]
      }
      if (!match[2]) match[2] = b[2]
      if (b[9] && score >= 0.72 && sameLevels) match[9] = b[9]
      match[4] = b[4]
      match[5] = b[5]
    }
  }
}
export const useOnlineBuildings = () => {
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  return !conn?.saveData && !new URLSearchParams(location.search).has('offline')
}
export class AddressLayer {
  enabled = false
  revision = 0
  state: 'off' | 'loading' | 'online' | 'unavailable' = 'off'
  private layer = new LocalLayer()
  private abort?: AbortController
  private x = -1e6
  private z = -1e6
  private retry = 0
  private ttl = 0
  constructor(private changed: () => void) {}
  get count() {
    return this.layer.count
  }
  buildings(t: Tile) {
    return this.layer.at(t)
  }
  occupied(x: number, z: number) {
    return this.layer.occupied(x, z)
  }
  private replace(layer: LocalLayer) {
    const dirty = this.count > 0 || layer.count > 0
    this.layer = layer
    if (dirty) this.revision++
    this.changed()
  }
  disable() {
    this.enabled = false
    this.abort?.abort()
    this.x = -1e6
    this.retry = 0
    this.state = 'off'
    this.replace(new LocalLayer())
  }
  async follow(x: number, z: number, tiles: () => Iterable<Tile>, ready: Promise<void>) {
    if (!this.enabled) return
    const now = performance.now()
    const delta = Math.hypot(x - this.x, z - this.z)
    if ((delta < 240 && now < this.ttl) || now < this.retry) return
    this.x = x
    this.z = z
    this.ttl = now + 300000
    this.abort?.abort()
    const ctrl = (this.abort = new AbortController())
    const radius = compact ? 356 : 452
    const bounds = [east + x - radius, north - z - radius, east + x + radius, north - z + radius].map(
      Math.round,
    )
    const params = new URLSearchParams({
      geometry: bounds.join(','),
      geometryType: 'esriGeometryEnvelope',
      inSR: '5179',
      outSR: '5179',
      spatialRel: 'esriSpatialRelIntersects',
      outFields: 'gro_flo_co,bdtyp_cd',
      returnGeometry: 'true',
      geometryPrecision: '1',
      maxAllowableOffset: '0.22',
      f: 'json',
    })
    this.state = 'loading'
    const timeout = window.setTimeout(() => ctrl.abort(), 5200)
    try {
      const response = await fetch(url + '?' + params, {
        signal: ctrl.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
      })
      if (!response.ok) throw Error('Map service unavailable')
      const payload = (await response.json()) as ResponseBody
      if (
        !Array.isArray(payload.features) ||
        payload.error ||
        payload.exceededTransferLimit ||
        payload.features.length > 1000
      )
        throw Error('Partial address layer')
      await ready
      if (ctrl !== this.abort || !this.enabled) return
      if (ctrl.signal.aborted) throw Error('Timeout')
      const layer = new LocalLayer()
      layer.build(Array.from(tiles()), payload.features, x, z, radius)
      this.state = 'online'
      this.replace(layer)
    } catch {
      if (ctrl !== this.abort || !this.enabled) return
      this.retry = performance.now() + 15000
      this.ttl = this.retry
      this.state = 'unavailable'
      this.replace(new LocalLayer())
    } finally {
      clearTimeout(timeout)
    }
  }
}
