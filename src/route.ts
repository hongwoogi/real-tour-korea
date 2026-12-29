import { bakjinAxis, bakjinWay } from './bakjin-axis'
import type { FarmReport } from './fields'
import { SusanAxis, type SusanRecord } from './susan-axis'
import type { TerrainSurvey } from './survey-heights'
import { CubicBezierCurve3, Vector3 } from 'three'
import { Atlas } from './atlas'

export type Point = [number, number]
export type AccessRoad = {
  node: number
  ways: number[]
  line: Point[]
  metres: number
  gap: number
  pinAt: number
}
type Center = {
  id: number
  name: string
  course: string
  kind: '유인' | '무인'
  address: string
  town: string
  offset: number
  reference: 'mois' | 'bike' | 'osm'
}
type Stop = { name: string; at: number; pos: Point; access?: AccessRoad; north?: boolean }
type NorthBank = {
  way: number
  node: number
  distance: number
  pickup: Point
  offsets: Record<Center['reference'], number>
}
export type Stamp = Stop & { stamp: number; center: Center }
export type Station = Stamp | (Stop & { stamp: null; center: Center | null })
export type WayRecord = [
  number,
  number,
  number,
  number,
  string,
  number,
  number,
  number,
  number?,
  number?,
  number?,
  number?,
  number?,
]
export type RoadDeck = {
  way: number
  id: string
  name: string
  start: number
  end: number
  width: number
  effective: number
  length: number
  height: number
  spans: number
  longest: number
  structure: string
  paint: 'plain' | 'red' | 'edge' | 'posts' | 'oneway' | 'double' | 'divided'
  rail: 'pipes' | 'fins' | 'box'
  shoulder: number
}
export type WidthEntry = {
  name: string
  city: string
  agency: string
  asOf: string
  code: string
  start: number
  end: number
  reverse: boolean
  offsets: Point
  type: string
  official: boolean
  width: number
  general: number | null
  records: number
  metres: number
  match: boolean
  gap: number
}
export type WidthUse = {
  mode: 'pass' | 'paint' | 'track'
  start: number
  end: number
  width: number
  sources: number[]
}
export type BikeRoads = {
  rows: number
  located: number
  limit: number
  candidates: number
  groups: WidthEntry[]
  accepted: number
  compared: number
  applied: number
  profiles: WidthUse[]
}
export type Link = {
  survey?: WidthUse['mode']
  deck?: RoadDeck
  start: number
  end: number
  code: number
  half: number
  structure: number
  name: string
  segregated: boolean
  lit: boolean
  shared: boolean
  cycle: number
  cycleRatio: number
  both: boolean
  oneway: boolean
  lanes: number
  noFoot: boolean
}
export type TunnelRecord = {
  name: string
  id: string
  year: number
  start: number
  end: number
  length: number
  width: number
  carriageway: number
  height: number
  road: number
  cycle: number
  approaches: [number, number]
  axis: Point[]
}
export type OrientedSite = {
  id: number
  x: number
  z: number
  angle: number
  width: number
  depth: number
  height: number
}
export type SiteOutline = OrientedSite & { outline: number[] }
export type SeoulSites = {
  pavilions: SiteOutline[]
  annex: SiteOutline[]
  gold: { body: OrientedSite; crown: SiteOutline; sides: OrientedSite[] }
  lotte: {
    id: number
    x: number
    z: number
    height: number
    rings: [number, number, number[]][]
    crown: OrientedSite[]
  }
  assembly: {
    base: SiteOutline
    main: OrientedSite
    roof: OrientedSite
    dome: OrientedSite
    columns: OrientedSite[]
  }
  offices: SiteOutline[]
}
export type CrossingWay = {
  start: number
  end: number
  ways: number[]
  control: 'traffic_signals' | 'uncontrolled' | 'marked'
  mode: 'foot' | 'cycle'
  paint: Point[]
  city: string[]
}
type Crosswalks = { along: CrossingWay[]; across: { at: number; city: string; ways: number[] }[] }
export type Context = {
  farms?: FarmReport
  crosswalks?: Crosswalks
  terrainSurvey?: TerrainSurvey
  seoul: SeoulSites
  dodong?: TunnelRecord
  rideWays?: number[]
  shore: number[]
  tiles: Point[]
  counts: Record<string, number> & { plotTypes: Record<string, number> }
}
type Geo = {
  north?: NorthBank & { station: Stamp }
  excursion?: NorthBank
  bikeRoads?: BikeRoads
  roadDecks?: RoadDeck[]
  susan?: SusanRecord
  overpasses?: Point[]
  points: Point[]
  profile: number[]
  step: number
  stations: Station[]
}
export const regions = ['아라자전거길', '한강자전거길', '남한강자전거길', '새재자전거길', '낙동강자전거길']
export const guides = [0, 21, 77, 209, 309, 633]
export const sections = [0, 1, 4, 11, 16]
export const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

function transition(delta: number) {
  // Integrated trapezoidal kernel, supported 12 m on each side.
  // The four-metre ramps remove the steering kink at each end.
  if (delta <= -12) return 0
  if (delta >= 12) return 1
  if (delta < -8) return (delta + 12) ** 2 / 160
  if (delta > 8) return 1 - (12 - delta) ** 2 / 160
  return 0.5 + delta / 20
}

export class Route {
  readonly atlas: Atlas
  readonly susan?: SusanAxis
  private alignment: Point[]
  points: Point[]
  at: number[] = [0]
  total: number
  // Physical anchors also include the Paldang boundary and the Ocheon fork.
  // Keep their indices stable for geometry, comparisons and legacy saves.
  stations: Station[]
  // Rust always receives only checkpoints on the currently ridden path.
  // The passport lists both banks and keeps one stable number per design.
  readonly stamps: Stamp[]
  readonly catalog: Stamp[]
  readonly north?: NorthBank & { station: Stamp }
  readonly excursion?: NorthBank
  readonly waypoints: Station[]
  readonly ridden: Set<number>
  readonly links: Link[]
  readonly bikeRoads?: BikeRoads
  readonly overpasses: Point[]
  readonly ascent: number
  private bends = new Map<number, Array<{ from: number; to: number; sample: (s: number) => Vector3 }>>()
  constructor(
    private data: Geo,
    public context: Context,
    ways: WayRecord[],
    stage: 'published' | 'geometry' = 'published',
  ) {
    this.north = data.north
    this.excursion = data.excursion
    this.ridden = new Set(this.excursion ? [this.excursion.way] : context.rideWays)
    this.atlas = new Atlas(context.tiles, !!context.counts?.crowns)
    this.overpasses = data.overpasses ?? []
    this.points = data.points
    this.stations = data.stations
    this.stamps = this.stations.filter((s): s is Stamp => s.stamp != null)
    this.waypoints = this.stations.filter((s) => s.stamp == null)
    this.catalog = this.north
      ? [...this.stamps, this.north.station].sort((a, b) => a.stamp - b.stamp)
      : this.stamps
    if (stage === 'published') {
      const invalid = this.excursion
        ? this.stamps.length !== 1 || !this.stamps[0].north || this.stamps[0].stamp !== 4
        : !this.north?.station.north ||
          this.north.station.stamp !== 4 ||
          this.catalog.length !== 26 ||
          this.catalog.some((s, i) => s.stamp !== i + 1 || !s.center) ||
          this.stamps.some((s, i) => s.north || (i > 0 && s.at <= this.stamps[i - 1].at))
      if (invalid || this.stamps.at(-1) !== this.stations.at(-1)) throw new Error('Invalid stamp sequence')
    }
    for (let i = 1; i < this.points.length; i++) {
      const [x, z] = this.points[i],
        [px, pz] = this.points[i - 1]
      this.at.push(this.at[i - 1] + Math.hypot(x - px, z - pz))
    }
    this.alignment = this.points
    if (data.susan) {
      const axis = (this.susan = new SusanAxis(data.susan))
      const { start, end } = data.susan
      // Shift only vertices on the protected footway. Keep the length of
      // every nominal OSM segment, including both ends of each ramp.
      this.alignment = this.points.map((p, i) =>
        this.at[i] >= start - 0.005 && this.at[i] <= end + 0.005 ? axis.plan(this.at[i]) : p,
      )
    }
    const bakjin = data.roadDecks?.find((deck) => deck.way === bakjinWay)
    if (bakjin) this.alignment = bakjinAxis(this.alignment, this.at, bakjin)
    this.total = this.excursion ? this.at.at(-1)! : this.stations.at(-1)!.at
    this.links = ways.map(
      (
        [
          start,
          code,
          width,
          structure,
          name,
          segregated,
          lit,
          shared,
          cycle = 0,
          both = 0,
          oneway = 0,
          lanes = 0,
          noFoot = 0,
        ],
        i,
      ) => ({
        start,
        end: ways[i + 1]?.[0] ?? this.total + 1024,
        code,
        half:
          i === 0 && !this.excursion
            ? 2.42
            : Math.max(
                0.9,
                width * 0.05,
                structure === 1 && name.endsWith('보') ? 2.64 : name === '북한강철교' ? 2.24 : 0,
              ),
        structure,
        name,
        segregated: !!segregated,
        lit: !!lit,
        shared: !!shared,
        cycle,
        cycleRatio: cycle
          ? Math.min((Math.abs(cycle) === 2 ? 2.12 : 1.58) / (width * 0.05), both ? 0.49 : 0.79)
          : 0,
        both: !!both,
        oneway: !!oneway,
        lanes,
        noFoot: !!noFoot,
      }),
    )
    // Break the rendered strips only where the municipality's endpoint
    // falls inside a road. Preserve the source way, chainage and lane tags.
    this.bikeRoads = data.bikeRoads
    for (const profile of data.bikeRoads?.profiles ?? []) {
      const from = profile.start,
        to = profile.end
      for (const edge of [from, to]) {
        const k = this.linkIndex(edge),
          row = this.links[k]
        if (edge <= row.start + 0.0001 || edge >= row.end - 0.0001) continue
        if (row.structure) throw Error('Municipal width bisects a structure')
        this.links.splice(k + 1, 0, { ...row, start: edge })
        row.end = edge
      }
      for (let k = this.linkIndex(from); k < this.links.length && this.links[k].start < to; k++) {
        const road = this.links[k]
        road.survey = profile.mode
        if (profile.mode === 'track') road.half = profile.width * 0.5
        else {
          road.cycle = 1
          road.both = true
          road.cycleRatio = profile.width / road.half
        }
      }
    }
    for (const deck of data.roadDecks ?? []) {
      const link = this.link(deck.start + 0.01)
      if (
        link.structure !== 1 ||
        Math.abs(link.start - deck.start) > 0.01 ||
        Math.abs(link.end - deck.end) > 0.01
      )
        throw new Error('Deck outside mapped crossing ' + deck.id)
      link.deck = deck
      link.half = deck.effective * 0.5
    }
    this.ascent = data.profile.reduce((rise, h, i, p) => rise + Math.max(0, h - (p[i - 1] ?? h)), 0) / 100
    this.roundJunctions()
  }
  // At an acute junction, offsetting a polyline directly crosses the two
  // lanes. Join its tangents with a circular arc and keep station metres intact.
  private roundJunctions() {
    const turns: { at: number; reach: number }[] = []
    for (let i = 1; i < this.points.length - 1; i++) {
      const [x, z] = this.alignment[i],
        a = this.alignment[i - 1],
        b = this.alignment[i + 1]
      const before = Math.hypot(x - a[0], z - a[1]),
        after = Math.hypot(b[0] - x, b[1] - z)
      const dot = ((x - a[0]) * (b[0] - x) + (z - a[1]) * (b[1] - z)) / (before * after)
      if (!(dot < 0.54)) continue
      const radius = this.half(this.at[i]) + 3.97
      const reach = Math.min(26, radius * Math.sqrt((1 - dot) / Math.max(0.0001, 1 + dot)))
      turns.push({ at: this.at[i], reach })
    }
    for (let i = 1; i < turns.length; i++) {
      const a = turns[i - 1],
        b = turns[i]
      const scale = Math.min(1, (b.at - a.at) / (a.reach + b.reach))
      a.reach *= scale
      b.reach *= scale
    }
    const arcs = []
    for (const { at, reach } of turns) {
      if (reach < 1) continue
      const from = at - reach,
        to = at + reach
      const a = this.raw(from).setY(0),
        b = this.raw(at).setY(0),
        c = this.raw(to).setY(0)
      const u = b.clone().sub(a),
        v = c.clone().sub(b)
      const d1 = u.length(),
        d2 = v.length()
      u.normalize()
      v.normalize()
      const theta = Math.atan2(u.x * v.z - u.z * v.x, u.dot(v))
      if (Math.abs(theta) < 0.6) continue
      const radius = ((d1 + d2) * 0.5) / Math.tan(theta * 0.5)
      const sample = (s: number) => {
        const t = (s - from) / (2 * reach),
          angle = theta * t
        const along = radius * Math.sin(angle),
          out = radius * (1 - Math.cos(angle))
        const error = (d1 - d2) * 0.5 * t * t * (3 - 2 * t)
        return new Vector3(
          a.x + along * u.x - out * u.z + error * (u.x - v.x),
          this.elevation(s),
          a.z + along * u.z + out * u.x + error * (u.z - v.z),
        )
      }
      arcs.push({ from, to, sample })
    }
    // Adjacent right angles on the Tangeum-daero crossing are only 2.43 m
    // apart. Treat the crossing as one steering manoeuvre, using the same
    // incoming and outgoing tangents. Preserve the OSM vertices for the map.
    const join = this.links.find((l) => Math.abs(l.start - 203379.31) < 0.05)
    if (join) {
      const from = join.start - 16,
        to = join.start + 21
      const curve = new CubicBezierCurve3(
        this.raw(from),
        this.raw(join.start),
        this.raw(join.start + 10.287),
        this.raw(to),
      )
      arcs.unshift({
        from,
        to,
        sample: (m: number) => curve.getPointAt((m - from) / (to - from)).setY(this.elevation(m)),
      })
    }
    for (const arc of arcs)
      for (let i = Math.floor(arc.from / 32); i <= Math.floor(arc.to / 32); i++) {
        if (!this.bends.has(i)) this.bends.set(i, [])
        this.bends.get(i)!.push(arc)
      }
  }
  linkIndex(m: number) {
    let lo = 0,
      hi = this.links.length
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1
      if (this.links[k].start > m) hi = k
      else lo = k
    }
    return lo
  }
  link(m: number) {
    return this.links[this.linkIndex(m)]
  }
  half(m: number) {
    // Average a 24 m window of road widths. At an abutment use the
    // deck's full width. Blend into the same average as the next strip,
    // including any short service road or path within the window.
    let i = this.linkIndex(m - 12),
      from = m - 12,
      result = 0,
      deck = 0,
      weight = 0
    do {
      const s = this.links[i++],
        to = Math.min(m + 12, s.end)
      if (s.name === '안양천교' || s.deck) {
        const distance = Math.max(0, s.start - m, m - s.end)
        if (!distance) return s.half
        const t = clamp(1 - distance / 12)
        deck = s.half
        weight = t * t * (3 - 2 * t)
      }
      result += (transition(to - m) - transition(from - m)) * s.half
      from = to
    } while (from < m + 12 && i < this.links.length)
    const road = lerp(2.42, lerp(result, deck, weight), clamp((m - 16) / 15))
    return lerp(road, 1.68, clamp((m - this.total + 56) / 30))
  }
  // The survey trace is the road centreline. Blend an independent lateral
  // offset through junctions, in the direction of this journey. Never
  // stretch the centreline to the length printed in the guide.
  rideOffset(m: number, direction: 1 | -1 = 1) {
    let index = this.linkIndex(m - 12),
      from = m - 12,
      ratio = 0
    do {
      const link = this.links[index++],
        to = Math.min(m + 12, link.end)
      const deck = link.deck
      // Offset the rider within the usable width. On a narrow bridge with
      // only a painted edge use the right-hand lane, clear of the kerb.
      // Ride on the right relative to travel. A single separated cycle
      // track stays on its surveyed side even on a northbound journey.
      const weight = deck
        ? direction * (1 - Math.max(0.73, deck.shoulder * 0.5) / link.half)
        : link.cycle
          ? (link.both ? direction : 1) * Math.sign(link.cycle) * (1 - link.cycleRatio * 0.51)
          : direction * 0.49
      ratio += weight * (transition(to - m) - transition(from - m))
      from = to
    } while (from < m + 12 && index < this.links.length)
    return lerp(direction * 0.42, this.half(m) * ratio, clamp((m - 9) / 18))
  }
  section(m: number) {
    if (this.excursion) return 1
    return sections.reduce((n, idx, k) => (m >= this.stations[idx].at ? k : n), 0)
  }
  // The guide lengths are independent from geometric distances along the trace.
  guide(m: number) {
    if (this.excursion) return (m - this.stamps[0].at + this.excursion.distance) / 1000
    const k = this.section(m),
      km = guides
    const a = k ? this.stations[sections[k]].at : 0,
      b = this.stations[sections[k + 1]]?.at ?? this.total
    return lerp(km[k], km[k + 1], clamp((m - a) / (b - a)))
  }
  fromGuide(kilometres: number) {
    if (this.excursion)
      return (
        this.stamps[0].at - this.excursion.distance + clamp(kilometres * 1000, 0, this.excursion.distance)
      )
    const last = guides.length - 1
    const km = clamp(kilometres, 0, guides[last])
    if (km === guides[last]) return this.total
    const i = guides.findIndex((limit) => limit > km) - 1
    if (i < 0) return 0
    const a = i ? this.stations[sections[i]].at : 0
    const b = this.stations[sections[i + 1]]?.at ?? this.total
    return lerp(a, b, (km - guides[i]) / (guides[i + 1] - guides[i]))
  }
  index(m: number) {
    let lo = 0,
      hi = this.at.length - 1
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1
      if (this.at[k] > m) hi = k
      else lo = k
    }
    return lo
  }
  // Use the lower branch, not the horizontally nearest sample on the
  // deck itself, when checking the position of a support.
  pierClear(m: number) {
    for (const [upper, lower] of this.overpasses) {
      if (Math.abs(m - upper) > 52) continue
      const centre = this.pos(m)
      for (let d = -50; d <= 50; d += 2) {
        const q = this.pos(lower + d)
        const r = this.half(m) + this.half(lower + d) + 3.4
        if ((centre.x - q.x) ** 2 + (centre.z - q.z) ** 2 < r * r) return false
      }
    }
    return true
  }
  get profileInterval() {
    return this.data.step
  }
  elevation(m: number) {
    const h = this.data.profile,
      u = clamp(m, 0, this.total) / this.data.step,
      i = Math.min(h.length - 2, Math.floor(u))
    return 0.01 * lerp(h[i], h[i + 1], u - i)
  }
  grade(m: number) {
    const a = Math.max(m - 15, 0),
      b = Math.min(this.total, m + 15)
    return (100 * (this.elevation(b) - this.elevation(a))) / Math.max(1, b - a)
  }
  private raw(m: number) {
    const curves = this.bends.get(Math.floor(m / 32))
    if (curves) for (const c of curves) if (m >= c.from && m <= c.to) return c.sample(m)
    const i = this.index(m),
      f = (m - this.at[i]) / (this.at[i + 1] - this.at[i])
    const [a, b] = this.alignment[i],
      [c, d] = this.alignment[i + 1]
    return new Vector3(lerp(a, c, f), this.elevation(m), lerp(b, d, f))
  }
  pos(m: number) {
    const p = this.raw(m).multiplyScalar(3)
    for (const d of [-6, -3, 3, 6]) p.addScaledVector(this.raw(m + d), Math.abs(d) === 3 ? 2 : 1)
    return p.multiplyScalar(1 / 9)
  }
  frame(m: number) {
    const p = this.pos(m),
      f = this.pos(m + 1.6)
        .sub(this.pos(m - 1.6))
        .normalize()
    const right = new Vector3(-f.z, 0, f.x).normalize()
    const yaw = Math.atan2(-f.x, -f.z)
    const offset = (x = 0, y = 0, z = 0) =>
      p
        .clone()
        .addScaledVector(right, x)
        .addScaledVector(f, z)
        .add(new Vector3(0, y, 0))
    return { p, f, right, yaw, offset }
  }
  shore(m: number) {
    const a = this.context.shore
    return a[clamp(Math.round(m / 50), 0, a.length - 1)]
  }
}
export type Frame = ReturnType<Route['frame']>
