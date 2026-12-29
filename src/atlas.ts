import { araBank } from './ara-levels'
import { FarmBlock, Covers, type Greenhouse } from './fields'
import { atPaldang } from './paldang-levels'
import { SurveyHeights, type HeightPacket } from './survey-heights'
import { LampSurvey, type LampPacket } from './lamp-survey'
import { StreetTrees, type TreePacket } from './street-trees'
import { AddressLayer } from './addresses'
import { compact } from './budget'
import { lerp, type Point } from './route'

export const enum Cover {
  Grass,
  Water,
  Wood,
  Urban,
  Field,
  Park,
  Road,
  Building,
}
export type TitleInfo = [
  use: string,
  frame: string,
  cover: string,
  approved: number,
  categorized: number,
  municipalMatch?: [areaAgreement: number, boundaryDm: number],
]
// Section heights and polygon coordinates are in decimetres.
type ShellLayer = [from: number, to: number, glass: number, rings: number[][][]]
export type BuildingParts = [ways: number[], tagHeights: number, layers: ShellLayer[]]
export type Building = [
  outline: number[],
  decimetres: number,
  use: number,
  source: number,
  roof: number,
  color: number,
  footprint: number,
  floors?: number,
  courtyards?: number[][] | null,
  title?: TitleInfo,
  parts?: BuildingParts,
  seoulMatch?: [overlapPercent: number, shiftDm: number],
  facility?: Greenhouse,
]
export type Passage = [
  way: number,
  x: number,
  z: number,
  dx: number,
  dz: number,
  width: number,
  offset: number,
  trail: number,
]
export type CityFacility = [
  title: string,
  x: number,
  z: number,
  number: number,
  mode: 'QR' | 'LCD' | '공공개방' | '민간개방',
  capacity: number,
]
export type StopRef = [
  id: string,
  bis: string,
  at: number,
  offset: number,
  osm: number | null,
  primary: string,
]
export type Feature = [
  type: string,
  x: number,
  z: number,
  source?: 'mois' | 'osm' | 'seoul' | 'city' | 'tago',
  label?: string,
  node?: number,
  plate?: number,
  portal?: Passage,
  city?: CityFacility,
  stop?: StopRef,
]
// Connected arms retain the common network node and decimetre coordinates.
export type Arm = [
  station: number,
  way: number,
  kind: number,
  widthDm: number,
  line: number[],
  name: string,
  tagged: number,
  oneway: number,
]
export type Trail = [
  id: number,
  part: number,
  kind: string,
  code: number,
  widthDm: number,
  line: number[],
  label: string,
  surface: string,
  tagged: number,
  subtype: string,
]
export type GroundArea = [
  id: number,
  kind: string,
  sport: string,
  surface: string,
  name: string,
  rings: number[][],
  box: [
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    x: number,
    z: number,
    halfLength: number,
    halfWidth: number,
    yaw: number,
    area: number,
  ],
  triangles?: number[],
]
export type CityCrossing = [
  x: number,
  z: number,
  id: string,
  junction: string,
  kind: string,
  signal: number,
  name: string,
  station: number,
  separation: number,
]
export type Crossing = [station: number, node: number]
// Support codes: tower, substation gantry, generator, unclassified vertex.
export type WireInfo = [osmWay: number, kv: number, cables: number, supports: (0 | 1 | 2 | 3)[]]
export type Boundary = [line: number[], type: string, transmission?: WireInfo]
// A route is an uninterrupted sequence of adjacent motorable OSM ways.
// The signed axis relates each way's original order to the run's chainage.
export type Drive = [run: number, axis: number, startDm: number, lengthDm: number, paceKmh: number]
export type StreetInfo = [
  way: number,
  name: string,
  kind: string,
  lanes: number,
  direction: number,
  taggedWidth: number,
  drive?: Drive,
]
export type RailTrack = [
  way: number,
  name: string,
  wire: number,
  main: number,
  layer: number,
  gauge: number,
  heightCm: number[],
]
export type Road = [
  polyline: number[],
  width: number,
  startDm?: number | null,
  endDm?: number | null,
  way?: number | null,
  oneway?: number,
  info?: StreetInfo,
  track?: RailTrack,
]
export type Inventory = {
  title: string
  area: string
  records: string[]
  length: number
  total: number
  offset: number
  rawWidth: number
  width: number
  carriage?: number
  year?: number
  height: number
  spanCount: number
  spanMax: number
  type: string
  split: boolean
  widthModel: boolean
  heightModel: boolean
}
export type Bridge = [
  polyline: number[],
  width: number,
  deckDm: number[],
  mode: 0 | 1 | 2,
  oneway: 0 | 1,
  osmWay: number,
  canal: 0 | 1,
  inventory?: Inventory | null,
  beside?: [effectiveWidth: number, shift: number] | null,
  info?: StreetInfo,
  rail?: [name: string, wire: number],
]
const size = 4096
const key = (x: number, z: number) => x * 65536 + z
function unpack(row: Int16Array) {
  for (let i = 1; i < row.length; i++) if (i % 129) row[i] += row[i - 1]
  return row
}
function blend(map: Int16Array | Int8Array, x: number, z: number, n: number) {
  const i = Math.floor(x),
    j = Math.floor(z),
    f = x - i,
    g = z - j,
    k = j * n + i
  return lerp(lerp(map[k], map[k + 1], f), lerp(map[k + n], map[k + n + 1], f), g)
}

export class Tile {
  image?: HTMLImageElement | ImageBitmap
  canopy?: Uint8Array
  crowns?: Uint32Array
  readonly ground: Int16Array
  readonly river: Int16Array
  readonly land: Uint8Array
  readonly wet: Int8Array
  readonly categories: Uint8Array
  readonly buildings: Building[]
  readonly crossings: Bridge[]
  readonly streets: Road[]
  readonly features: Feature[]
  readonly boundaries: Boundary[]
  readonly arms: Arm[]
  readonly stripes: Crossing[]
  readonly crosswalks: CityCrossing[]
  readonly plots: GroundArea[]
  readonly farms?: FarmBlock
  readonly covers?: Covers
  readonly trails: Trail[]
  readonly treeSurvey?: StreetTrees
  readonly elevations?: SurveyHeights
  readonly lampSurvey?: LampSurvey
  constructor(
    readonly x: number,
    readonly z: number,
    blob: ArrayBuffer,
  ) {
    const n = 129 ** 2,
      w = 513 ** 2,
      header = n * 4 + 2 * w + 257 ** 2
    const json = new TextDecoder().decode(new Uint8Array(blob, header))
    // Retaining a view over the whole transport buffer would retain a second
    // copy of all the JSON vectors in dense districts.
    if (blob.byteLength - header > 48 * 1024) blob = blob.slice(0, header)
    this.ground = unpack(new Int16Array(blob, 0, n))
    this.river = unpack(new Int16Array(blob, n * 2, n))
    this.land = new Uint8Array(blob, n * 4, w)
    this.wet = new Int8Array(blob, n * 4 + w, w)
    this.categories = new Uint8Array(blob, n * 4 + 2 * w, 257 ** 2)
    let packet: TreePacket | undefined,
      lights: LampPacket | undefined,
      heights: HeightPacket | undefined,
      fields: string | undefined,
      covers: string | undefined
    ;[
      this.buildings,
      this.crossings,
      this.streets,
      this.features,
      this.boundaries,
      this.arms = [],
      this.stripes = [],
      this.plots = [],
      this.trails = [],
      packet,
      lights,
      heights,
      this.crosswalks = [],
      fields,
      covers,
    ] = JSON.parse(json)
    if (covers) this.covers = new Covers(x, z, covers)
    if (fields) this.farms = new FarmBlock(x, z, fields)
    // Older sparse tiles can contain null between optional arrays.
    this.plots ??= []
    this.trails ??= []
    this.crosswalks ??= []
    if (packet) this.treeSurvey = new StreetTrees(x, z, packet)
    if (heights) this.elevations = new SurveyHeights(x, z, heights)
    if (lights) this.lampSurvey = new LampSurvey(x, z, lights)
  }
  // Preserve provenance in the existing byte instead of keeping a second grid.
  kind(a: number, b: number): Cover {
    const observed = this.land[Math.round(a) + Math.round(b) * 513] & 63
    if (observed === Cover.Water || observed >= Cover.Road) return observed
    const code = this.categories[Math.round(a * 0.5) + Math.round(b * 0.5) * 257]
    if (code === 10) return Cover.Wood
    if (code === 40) return Cover.Field
    if (code === 50 && observed !== Cover.Park) return Cover.Urban
    if (code === 20 || code === 30 || code === 90) return Cover.Park
    return observed
  }
}
export type Relief = { cover: Cover; bed: number; level: number; bank: number }
export class Atlas {
  private tiles = new Map<number, Tile>()
  private index: Set<number>
  private flights = new Map<number, Promise<void>>()
  private aroundX = -1e6
  private aroundZ = -1e6
  private targetX = -1e6
  private targetZ = -1e6
  private task = 0
  private desired = new Set<number>()
  private preparing?: Promise<void>
  version = 0
  readonly online = new AddressLayer(() => {
    this.version++
    this.onBuildings?.()
  })
  onBuildings?: () => void
  neighbourhood(x: number, z: number) {
    const ready = this.prepare(x, z)
    void this.online.follow(x, z, () => this.local, ready)
    return ready
  }
  setOnline(on: boolean) {
    if (!on) this.online.disable()
    else {
      this.online.enabled = true
      if (this.preparing)
        void this.online.follow(this.targetX, this.targetZ, () => this.local, this.preparing)
    }
  }
  constructor(
    list: Point[],
    private vegetation = false,
  ) {
    this.index = new Set(list.map(([x, z]) => key(x, z)))
  }
  private async decode(path: string) {
    try {
      if (typeof createImageBitmap === 'function') {
        const response = await fetch(path)
        if (!response.ok) return
        const image = await response.blob()
        return await createImageBitmap(
          image,
          compact ? { resizeWidth: 256, resizeHeight: 256, resizeQuality: 'high' } : {},
        )
      }
    } catch {
      /* Fallback to native image decoding when bitmap options are unavailable. */
    }
    const image = new Image()
    image.decoding = 'async'
    image.src = path
    try {
      await image.decode()
      return image
    } catch {
      return undefined
    }
  }
  private free(tile: Tile) {
    if (tile.image && 'close' in tile.image) tile.image.close()
    tile.image = undefined
  }
  private async canopyData(path: string) {
    if (!this.vegetation) return
    const r = await fetch(path)
    if (!r.ok || !r.body) return
    const bytes = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    if (bytes.byteLength >= 65536 && bytes.byteLength % 4 === 0) return bytes
  }
  private async read(x: number, z: number) {
    const k = key(x, z)
    if (this.tiles.has(k) || !this.index.has(k)) return
    if (this.flights.has(k)) return this.flights.get(k)
    const request = async () => {
      const base = './land/' + x + '_' + z
      const result = await fetch(base + '.bin')
      if (!result.ok || !result.body) throw new Error('지형 자료를 불러오지 못했습니다.')
      const stream = result.body.pipeThrough(new DecompressionStream('gzip'))
      const [data, canopy, decoded] = await Promise.all([
        new Response(stream).arrayBuffer(),
        this.canopyData(base + '.chm').catch(() => undefined),
        this.decode(base + '.webp'),
      ])
      const tile = new Tile(x * size, z * size, data)
      if (canopy) {
        tile.canopy = new Uint8Array(canopy, 0, 65536)
        tile.crowns = new Uint32Array(canopy, 65536)
      }
      tile.image = decoded
      if (this.desired.has(k)) this.tiles.set(k, tile)
      else this.free(tile)
    }
    const job = request().finally(() => this.flights.delete(k))
    this.flights.set(k, job)
    return job
  }
  // Request the next squares well before their near edge comes into view.
  ready(x: number, z: number) {
    return Math.abs(x - this.aroundX) < 556 && Math.abs(z - this.aroundZ) < 556
  }
  prepare(x: number, z: number) {
    if (Math.abs(x - this.targetX) < 285 && Math.abs(z - this.targetZ) < 285 && this.preparing)
      return this.preparing
    this.preparing = this.request(x, z)
    return this.preparing
  }
  private async request(x: number, z: number) {
    const seq = ++this.task
    this.targetX = x
    this.targetZ = z
    const wanted = (this.desired = new Set<number>()),
      jobs: Promise<void>[] = []
    for (let i = Math.floor((x - 3020) / size); i <= Math.floor((x + 3020) / size); i++) {
      for (let j = Math.floor((z - 3020) / size); j <= Math.floor((z + 3020) / size); j++) {
        wanted.add(key(i, j))
        jobs.push(this.read(i, j))
      }
    }
    try {
      await Promise.all(jobs)
    } catch (e) {
      if (this.task === seq) this.targetX = -1e6
      throw e
    }
    if (seq !== this.task) return
    this.aroundX = x
    this.aroundZ = z
    this.version++
    for (const [k, t] of this.tiles)
      if (!wanted.has(k)) {
        this.free(t)
        this.tiles.delete(k)
      }
  }
  get local() {
    return this.tiles.values()
  }
  private find(x: number, z: number) {
    return this.tiles.get(key(Math.floor(x / size), Math.floor(z / size)))
  }
  treeCover(x: number, z: number) {
    const tile = this.find(x, z)
    // Height (low five bits, metres), covered fraction (high three bits).
    return tile?.canopy?.[((x - tile.x) >> 4) + 256 * ((z - tile.z) >> 4)] ?? -1
  }
  cover(x: number, z: number) {
    const tile = this.find(x, z)
    if (!tile) return Cover.Grass
    return tile.kind((x - tile.x) / 8, (z - tile.z) / 8)
  }
  waterSource(x: number, z: number) {
    const t = this.find(x, z)
    if (!t) return
    const k = Math.round((x - t.x) / 8) + 513 * Math.round((z - t.z) / 8)
    const value = t.land[k]
    return value === 193 ? 'channel' : value === 129 ? 'inferred' : value === 1 ? 'osm' : undefined
  }
  sample(x: number, z: number): Relief {
    const tile = this.find(x, z)
    if (!tile) return { cover: Cover.Grass, bed: 0, level: 0, bank: 80 }
    const a = (x - tile.x) * 0.125,
      b = (z - tile.z) * 0.125
    const sample = {
      cover: tile.kind(a, b),
      bed: (blend(tile.ground, a * 0.25, b * 0.25, 129) + (tile.elevations?.offset(a, b) ?? 0)) * 0.1,
      level: blend(tile.river, a * 0.25, b * 0.25, 129) * 0.1,
      bank: blend(tile.wet, a, b, 513),
    }
    if (x > 8550 && x < 9125 && z < -1505 && z > -1715) araBank(x, z, sample)
    if (x > 59165 && x < 60230 && z > 3270 && z < 4260) atPaldang(x, z, sample)
    return sample
  }
}
