import { joinArms, type Branch } from './join-arms'
import { EarthBank } from './earth-bank'
import * as T from 'three'
import { roadMat } from './streets'
import { surfaces } from './assets'
import { surface, v } from './geometry'
import type { Arm, Crossing } from './atlas'
import type { Ground } from './terrain'
import { clamp, lerp, type CrossingWay } from './route'

// Clip the adjacent road corridor, never the travel trace. These ribbons
// begin below the main surface and meet it through the bank and verge.
type Sample = { x: number; z: number; along: number }
type Patch = { xyz: number[]; uv: number[]; indices: number[]; span: number[] }
type Edge = { start: number; end: number; side: number }
const key = (x: number, z: number) => Math.floor(x / 12) * 65536 + Math.floor(z / 12)
const ease = (x: number) => {
  const a = clamp(x)
  return a * a * (3 - 2 * a)
}
const mats = [roadMat, surfaces.road, surfaces.walk, surfaces.rock, surfaces.slab, surfaces.concrete]
export class Connections {
  private roads: Branch[] = []
  fitStreets(base: T.Vector3) {
    joinArms(this.roads, this.ground, base)
  }
  private gaps: Edge[] = []
  private edges: Edge[] = []
  private space = new Map<number, number[]>()
  crossings: Crossing[] = []
  longitudinal: CrossingWay[] = []
  private centreGaps: [number, number][] = []
  constructor(private ground: Ground) {
    const { route, centre } = ground
    // Crossings along the course can span several carriageways. Only the
    // asphalt crossings interrupt the shoulder, leaving traffic islands.
    for (const group of route.context.crosswalks?.along ?? []) {
      if (group.end < centre - 770 || group.start > centre + 770) continue
      this.longitudinal.push(group)
      for (const [a, b] of group.paint) {
        this.centreGaps.push([a - 0.7, b + 0.7])
        for (const side of [-1, 1]) {
          this.edges.push({ start: a - 0.32, end: b + 0.32, side })
          this.gaps.push({ start: a - 0.88, end: b + 0.88, side })
        }
      }
    }
    for (const { at } of route.context.crosswalks?.across ?? [])
      if (Math.abs(at - centre) < 670) this.crossings.push([at, 0])
    for (const tile of route.atlas.local) {
      for (const arm of tile.arms) {
        const at = arm[0]
        if (at < 400 || at > route.total - 48 || Math.abs(at - centre) > 670) continue
        if (route.link(at - 1).structure && route.link(at + 1).structure) continue
        this.add(arm)
      }
      for (const p of tile.stripes)
        if (
          Math.abs(p[0] - centre) < 670 &&
          !this.longitudinal.some((g) => p[0] >= g.start - 0.1 && p[0] <= g.end + 0.1)
        )
          this.crossings.push(p)
    }
    this.crossings.sort((a, b) => a[0] - b[0])
    for (const [m] of this.crossings) this.centreGaps.push([m - 1.77, m + 1.77])
    this.centreGaps.sort((a, b) => a[0] - b[0])
    this.edges.sort((a, b) => a.start - b.start)
  }
  // Remove edge paint at the actual branch mouth, while vegetation
  // and posts are kept further back for sight lines and safe clearance.
  *openBands(start: number, from: number, to: number, side: number) {
    for (const edge of this.edges) {
      const a = edge.start - start,
        b = edge.end - start
      if (a >= to) break
      if (side !== edge.side || b <= from) continue
      if (a > from) yield [from, a]
      from = b
      if (from >= to) return
    }
    if (to > from) yield [from, to]
  }
  *divider(start: number, from: number, to: number) {
    for (const [left, right] of this.centreGaps) {
      const a = left - start,
        b = right - start
      if (a >= to) break
      if (b <= from) continue
      if (a > from) yield [from, a]
      from = b
      if (from >= to) return
    }
    if (to > from) yield [from, to]
  }
  private add([m, way, kind, dm, coords, , , oneway]: Arm) {
    const path: Sample[] = []
    const origin = this.ground.route.pos(m)
    const dx = origin.x - coords[0] * 0.1,
      dz = origin.z - coords[1] * 0.1
    const half = dm * 0.05
    let sum = 0
    const gaps: Edge[] = [],
      edgeGaps: Edge[] = []
    const mark = (list: Edge[], at: number, span: number, side: number) => {
      const near = list.find((g) => g.side === side && at >= g.start - span && at <= g.end + span)
      if (near) {
        near.start = Math.min(near.start, at - span)
        near.end = Math.max(near.end, at + span)
      } else list.push({ start: at - span, end: at + span, side })
    }
    for (let i = 2; i < coords.length; i += 2) {
      const x = coords[i - 2] * 0.1,
        z = coords[i - 1] * 0.1
      const u = coords[i] * 0.1 - x,
        w = coords[i + 1] * 0.1 - z
      const len = Math.hypot(u, w)
      if (len < 0.05) continue
      const n = Math.ceil(len / 1.38)
      for (let j = path.length ? 1 : 0; j <= n; j++) {
        const along = sum + (len * j) / n
        const fade = ease(1 - along / 16)
        const px = x + (u * j) / n + fade * dx,
          pz = z + (w * j) / n + fade * dz
        path.push({ x: px, z: pz, along })
        const { distance, closest } = this.ground.near(px, pz)
        if (!closest || distance > 9 + half) continue
        const a = px - closest.x,
          b = pz - closest.z
        const lateral = a * closest.rx + b * closest.rz
        if (Math.abs(lateral) < 0.25) continue
        const at = closest.station + a * closest.rz - b * closest.rx
        const side = Math.sign(lateral)
        mark(gaps, at, half + 1.04, side)
        const overlap = Math.abs(Math.abs(lateral) - this.ground.route.half(at))
        const reach = half + 0.47
        if (overlap < reach) mark(edgeGaps, at, Math.sqrt(reach * reach - overlap * overlap) + 0.15, side)
      }
      sum += len
    }
    if (path.length < 2) return
    this.gaps.push(...gaps)
    this.edges.push(...edgeGaps)
    this.roads.push({ way, half, kind, points: path, oneway, x: coords[0] * 0.1, z: coords[1] * 0.1 })
    for (const { x, z } of path) {
      const k = key(x, z)
      let list = this.space.get(k)
      if (!list) this.space.set(k, (list = []))
      list.push(x, z, half)
    }
  }
  sideOpen(m: number, side: number, margin = 0) {
    for (const gap of this.gaps)
      if (gap.side === side && gap.start - margin <= m && gap.end + margin >= m) return true
    return false
  }
  // Index only segments that uploaded a road surface. The bounded local
  // grid also covers the outer two metres used by shoulders and tree roots.
  private streets = new Map<number, number[]>()
  street(ax: number, az: number, bx: number, bz: number, half: number) {
    const dx = bx - ax,
      dz = bz - az
    const length = dx * dx + dz * dz
    if (length < 0.001) return
    const span = half + 3.2
    const left = Math.floor((Math.min(ax, bx) - span) / 32),
      right = Math.floor((Math.max(ax, bx) + span) / 32)
    const low = Math.floor((Math.min(az, bz) - span) / 32),
      high = Math.floor((Math.max(az, bz) + span) / 32)
    for (let i = left; i <= right; i++)
      for (let j = low; j <= high; j++) {
        const k = i * 65536 + j
        let list = this.streets.get(k)
        if (!list) this.streets.set(k, (list = []))
        list.push(ax, az, dx, dz, 1 / length, half)
      }
  }
  onStreet(x: number, z: number, margin = 0) {
    const list = this.streets.get(Math.floor(x / 32) * 65536 + Math.floor(z / 32))
    if (list)
      for (let i = 0; i < list.length; i += 6) {
        const a = x - list[i],
          b = z - list[i + 1],
          dx = list[i + 2],
          dz = list[i + 3]
        const t = clamp((a * dx + b * dz) * list[i + 4])
        if ((a - t * dx) ** 2 + (b - t * dz) ** 2 < (list[i + 5] + 0.25 + margin) ** 2) return true
      }
    return false
  }
  occupies(x: number, z: number, margin = 0) {
    if (this.onStreet(x, z, margin)) return true
    const k = key(x, z)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const q = this.space.get(k + i * 65536 + j)
        if (!q) continue
        for (let a = 0; a < q.length; a += 3) {
          if ((q[a] - x) ** 2 + (q[a + 1] - z) ** 2 < (q[a + 2] + margin + 0.35) ** 2) return true
        }
      }
    return false
  }
  *render(root: T.Group) {
    const ground = this.ground,
      base = root.position
    const groups = new Map<number, Patch>(),
      fill = new EarthBank(root, ground)
    let count = 0
    for (const { way, half, points, kind, oneway, join } of this.roads) {
      const first = points[0],
        length = points.at(-1)!.along
      if (Math.hypot(first.x - base.x, first.z - base.z) > 416) continue
      if (!groups.has(kind)) groups.set(kind, { xyz: [], indices: [], uv: [], span: [] })
      const { xyz, indices, uv, span } = groups.get(kind)!
      const period = kind === 2 ? 2.75 : kind === 4 ? 1.3 : 4
      // Bring the tangent back to the smoothed road profile at each vertex,
      // including on grades and the inside of a rounded turn.
      const height = (x: number, z: number, at: number, shoulder: boolean) => {
        const { closest: p } = ground.near(x, z)
        const fade = join ? 1 : ease((length - at) / 2.3)
        const mesh = ground.onMesh(x, z) - base.y
        const outer = mesh + 0.167
        if (!p) return outer
        const dx = x - p.x,
          dz = z - p.z
        const along = dx * p.rz - dz * p.rx
        const lateral = Math.abs(dx * p.rx + dz * p.rz)
        const reach = lateral - ground.route.half(p.station)
        // A bend on a steep ramp shortens its projected tangent. Limit
        // both that plane and the height from the 10 m profile so neither
        // can lift a branch above the through lane at a change in grade.
        const joint = Math.min(ground.route.elevation(p.station + along), p.y + along * p.grade) - base.y
        const flat = joint - 0.048 - 0.21 * Math.abs(p.grade)
        const blend = ease((reach - 2.22) / 5.3)
        const link = lerp(flat, clamp(outer, flat - at * 0.21 - 0.2, flat + at * 0.21 + 0.2), blend)
        const y = lerp(link, outer, ease((reach - 8) / 9))
        const ramp = y - (1 - fade) * 0.36
        const landing = ground.passages.approach(way, x, z, ramp + base.y) - base.y
        return shoulder ? Math.min(landing - 0.063, mesh - 0.11) : landing
      }
      const toe = kind === 0 ? 0.43 : 0.34
      let left: number | undefined, right: number | undefined
      const width = [-half - toe, -half, -half * 0.5, 0, half * 0.5, half, half + toe]
      for (let i = 0; i < points.length; i++) {
        if (++count % 138 === 0) yield
        const p = points[i]
        const a = points[Math.max(0, i - 1)],
          b = points[Math.min(points.length - 1, i + 1)]
        const side = v(a.z - b.z, 0, b.x - a.x).normalize()
        const weld = join ? ease(1 - (length - p.along) / 8) : 0
        if (join && weld > 0)
          side.set(lerp(side.x, join.axisX, weld), 0, lerp(side.z, join.axisZ, weld)).normalize()
        const k = xyz.length / 3,
          n = width.length
        for (const offset of width) {
          const outer = Math.abs(offset) > half
          const lip = join && (offset < 0 ? join.left : join.right)
          const lateral =
            join && lip
              ? lerp(offset, outer ? Math.sign(offset) * lip.width : (offset * join.half) / half, weld)
              : offset
          const x = p.x + side.x * lateral,
            z = p.z + side.z * lateral
          let y = height(x, z, p.along, outer)
          if (join && lip && weld > 0) {
            const deck = outer
              ? lip.y
              : lerp(join.heights[1], join.heights[offset < 0 ? 0 : 2], Math.abs(offset) / half)
            y = lerp(y, deck + (p.along - length) * join.grade, weld)
          }
          if (Math.abs(offset) === half) {
            const sign = Math.sign(offset)
            const index = fill.row(
              sign < 0 ? left : right,
              x,
              y + base.y,
              z,
              side.x * sign,
              side.z * sign,
              sign,
            )
            if (sign < 0) left = index
            else right = index
          }
          xyz.push(x - base.x, y, z - base.z)
          const u = join?.reverse ? -1 : 1
          const vCoord = join ? join.station + (p.along - join.distance) * u : p.along
          uv.push((u * lateral) / period, vCoord / period)
          if (kind === 0) span.push(half * (oneway ? -1 : 1), ease((p.along - 4) / 3))
        }
        if (i > 0) for (let j = k; j < k + n - 1; j++) indices.push(j - n, j - n + 1, j, j, j - n + 1, j + 1)
      }
    }
    fill.finish()
    for (const [kind, { xyz, indices, uv, span }] of groups) {
      if (!indices.length) continue
      const mesh = surface(root, xyz, uv, indices, mats[kind])
      if (kind === 0) mesh.geometry.setAttribute('halfSpan', new T.Float32BufferAttribute(span, 2))
    }
  }
}
