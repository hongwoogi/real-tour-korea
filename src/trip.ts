import { type Condition, conditions } from './weather'
import { useOnlineBuildings } from './addresses'
import { compact } from './budget'
import { type Route, type Stamp, clamp } from './route'
import { type Weather, times } from './light'
import { resetTrace, rideTrace } from './hall-trace'

type Core = {
  init: (m: number, elapsed: number, travelled: number, bike: number, summary: number) => void
  brake: (pressed: number) => void
  park: () => void
  checkpoint: (where: number) => void
  configure: (bike: number, auto: number) => void
  set_boost: (level: number) => void
  tick: (seconds: number, grade: number) => number
  step: (side: number, force: number) => number
  read: (field: number) => number
}
type Save = {
  routeVersion: number
  position: number
  elapsed: number
  travelled: number
  stamps: (string | null)[]
  previousWaypoints?: Record<string, string>
}
type Preferences = {
  centreline: boolean
  online: boolean
  view: number
  bike: boolean
  short: boolean
  reverse: boolean
  high: boolean
  adaptive: boolean
  wet: boolean
  reduced: boolean
  weather: Weather
  condition: Condition
  intensity: number
  rideVolume: number
  rideMuted: boolean
  softness: number
  zoom: number
  ev: number
}
const key = 'realtour.v1.'
// Preserve progress between stamps across route revisions. V2 moved the
// Incheon–Busan alignment, V3 corrected two station pins, V4 follows the
// Samunjin river bend. Use extra anchors on that bend so a rider outside
// it keeps the same physical location, even on the surrounding 20 km leg.
const original = [
  0, 10.91, 20514.55, 37413.56, 57049.74, 73478.52, 79772.14, 102907.82, 116703.13, 130214.43, 140572.8,
  170958.41, 194797.61, 222428.25, 236351.85, 240115.53, 262128.58, 294236.79, 304917.36, 322068.36,
  339933.71, 371341.34, 397899.25, 418734.52, 453218.06, 508450.65, 570032.37, 598122.62,
]
const beforeSamunjin = [425374.09, 458272.05, 513312.67, 575036.6, 603088.39]
const currentVersion = 8
// Convert older saves to the previous coordinate system before moving the
// local Wontong leg. The three side-road anchors are the old pin projections.
const former = [
  0, 10.91, 20545.82, 33718.93, 57741.61, 74165.4, 80460.43, 103629.22, 118278.44, 131303.86, 141661.98,
  171941.08, 202875.06, 230295.36, 244178.03, 247939.03, 269802.77, 300615.78, 311296.57, 328448.76,
  346323.84, 377973.28, 404531.53, 425450.67, 458348.62, 513389.25, 575113.18, 603164.97,
]
function migrate(route: Route, s: number, version: number) {
  // V7 takes the marked route from Buljeonggyo to Byeoramgyo. Only
  // interpolate within the changed segment; keep the odometer untouched.
  const old = version >= 6 ? s : beforeHogye(s, version)
  const leave = 271500.845,
    rejoin = 274705.067,
    delta = 231.129
  if (old >= 603439.29 - 0.001) return route.total
  const moved = old + delta * clamp((old - leave) / (rejoin - leave))
  // Save positions and stamps have different rounding precision.
  for (const st of route.stations) {
    if (Math.abs(moved - st.at) <= 0.011) return st.at
    if (st.access && Math.abs(moved - st.access.pinAt) <= 0.011) return st.access.pinAt
  }
  return Math.round(moved * 1000) / 1000
}
function beforeHogye(s: number, version: number) {
  const at = version >= 4 ? s : beforeWontong(s, version)
  const leave = 225017.395,
    rejoin = 225722.953,
    delta = 274.325
  if (at <= leave) return at
  if (at >= former.at(-1)! - 0.001) return 603439.29
  // Preserve the relative distance only between the two shared nodes.
  if (at < rejoin) return at + (delta * (at - leave)) / (rejoin - leave)
  return at + delta
}
function beforeWontong(s: number, version: number) {
  const current = former.slice()
  const previous = version >= 2 ? [...current.slice(0, -5), ...beforeSamunjin] : original
  if (version === 2) {
    previous[3] = 37492.36
    previous[7] = 103600.86
  }
  if (version >= 2) {
    previous.splice(23, 0, 408633.809, 408800.265)
    current.splice(23, 0, 408633.809, 408876.842)
  }
  const i = previous.findIndex((m) => m > s)
  if (i < 0) return former.at(-1)!
  if (i === 0) return 0
  const fraction = (s - previous[i - 1]) / (previous[i] - previous[i - 1])
  return current[i - 1] + (current[i] - current[i - 1]) * fraction
}
const defaults = (): Save => ({
  routeVersion: currentVersion,
  position: 0,
  elapsed: 0,
  travelled: 0,
  stamps: [],
})
const load = (name: string) => {
  try {
    return JSON.parse(localStorage.getItem(key + name) ?? '{}') ?? {}
  } catch {
    return {}
  }
}
function write(name: string, data: object) {
  try {
    localStorage.setItem(key + name, JSON.stringify(data))
    return true
  } catch {
    return false
  }
}
export function preferences(): Preferences {
  const saved = load('options')
  return {
    centreline: saved.centreline === true,
    online: saved.online !== false && useOnlineBuildings(),
    view: [0, 1, 2].includes(saved.view) ? saved.view : 0,
    bike: saved.bike !== false,
    short: saved.short === true,
    reverse: saved.reverse === true,
    reduced: saved.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches,
    high: saved.high ?? !compact,
    adaptive: saved.adaptive !== false,
    wet: saved.wet !== false,
    condition: conditions.includes(saved.condition) ? saved.condition : 'fair',
    intensity: Number.isFinite(saved.intensity) ? clamp(saved.intensity, 0.15, 1) : 0.7,
    rideVolume: Number.isFinite(saved.rideVolume) ? clamp(saved.rideVolume) : 0.7,
    rideMuted: saved.rideMuted === true,
    zoom: Number.isFinite(saved.zoom) ? clamp(saved.zoom, 0, 1) : 0,
    softness: Number.isFinite(saved.softness) ? clamp(saved.softness, 0, 1.5) : 0.85,
    weather: times.includes(saved.weather) ? saved.weather : 'afternoon',
    ev: Number.isFinite(saved.ev) ? clamp(saved.ev, -1, 1) : 0,
  }
}
export class Trip {
  auto = false
  preview = -1
  // Ordered for the current journey only. Never reorder the geographic
  // anchors: roads, scenery, radio markets and stamp numbers use them.
  stops!: readonly Stamp[]
  private revisitIndex = -1
  private stamps: Save['stamps'] = []
  private otherCount = 0
  northDate?: string
  northProgress = 0
  private northMissed = false
  previousWaypoints: Record<string, string> = {}
  private backup = new Map<string, Save>()
  private lastSave = 0
  private trace: ReturnType<typeof rideTrace> | null = null
  private fresh = false
  canSave = true
  static async load(route: Route, options: Preferences) {
    const binary = await (await fetch('./journey.wasm', { cache: 'no-cache' })).arrayBuffer()
    const { instance } = await WebAssembly.instantiate(binary)
    return new Trip(route, options, instance.exports as unknown as Core)
  }
  private constructor(
    public route: Route,
    public options: Preferences,
    private core: Core,
  ) {
    this.resume()
  }
  get mainKey() {
    return (this.options.short ? 'summary' : 'full') + (this.options.reverse ? '.reverse' : '')
  }
  get storageName() {
    return this.mainKey + (this.route.excursion ? '.ttukseom' : '')
  }
  get departure() {
    const { excursion, stamps, total } = this.route
    if (excursion) return stamps[0].at - this.direction * excursion.distance
    // The Eulsukdo plaza is paved 6.44 m beyond its checkpoint. Start
    // inside the plaza so the southernmost receipt still requires motion.
    return this.options.reverse ? total + 5 : 0
  }
  get direction(): 1 | -1 {
    return this.options.reverse ? -1 : 1
  }
  get arrival() {
    return this.stops.at(-1)!.at
  }
  get length() {
    return Math.abs(this.arrival - this.departure)
  }
  metresAt(m: number) {
    return clamp(this.direction * (m - this.departure), 0, this.length)
  }
  guideAt(m: number) {
    if (this.route.excursion) return this.metresAt(m) / 1000
    if (!this.options.reverse) return this.route.guide(m)
    // Keep the five guide-section boundaries fixed. Only the starting
    // plaza and the last 10.91 m differ from the southbound track.
    const ara = this.route.stations[1].at
    const yangsan = this.route.stations.at(-2)!.at
    if (m < ara) m = ara * clamp((m - this.arrival) / (ara - this.arrival))
    else if (m > yangsan)
      m =
        this.route.total -
        (this.route.total - yangsan) * clamp((this.departure - m) / (this.departure - yangsan))
    return 633 - this.route.guide(m)
  }
  get grade() {
    return this.direction * this.route.grade(this.position)
  }
  get ascent() {
    return (
      this.route.ascent +
      (this.options.reverse ? this.route.elevation(0) - this.route.elevation(this.route.total) : 0)
    )
  }
  // The 25 south-bank dates stay in their original v8 order. The north
  // bank is a separate ride, with its own receipt and resumable position.
  refreshPassport() {
    this.otherCount = 0
    this.northDate = undefined
    this.northProgress = 0
    this.northMissed = false
    if (this.route.excursion) {
      const data = load(this.mainKey)
      if (Array.isArray(data.stamps)) {
        const old = (data.routeVersion ?? 1) < 8
        this.otherCount = Math.min(
          25,
          data.stamps.filter((v: unknown, i: number) => v && (!old || (i !== 4 && i !== 13))).length,
        )
      }
    } else {
      const north = load(this.mainKey + '.ttukseom')
      const { station, distance } = this.route.north!
      this.northMissed = north.stamps?.[0] === null
      const remaining = (station.at - north.position) * this.direction
      if (Number.isFinite(north.position) && remaining > 0)
        this.northProgress = clamp(distance - remaining, 0, distance)
      if (typeof north.stamps?.[0] === 'string' && north.stamps[0] && remaining <= 0) {
        this.northDate = north.stamps[0]
        this.northProgress = distance
        this.otherCount = 1
      }
    }
  }
  get collected() {
    return this.earned + this.otherCount
  }
  get credited() {
    const south = this.stops.findIndex((s) => s.stamp === 5)
    return this.earned + Number(!!this.northDate && !this.got(south))
  }
  dateFor(s: Stamp) {
    return s.north && !this.route.excursion ? this.northDate : this.got(this.stops.indexOf(s))
  }
  missed(s: Stamp) {
    return s.north && !this.route.excursion ? this.northMissed : this.stamps[this.stops.indexOf(s)] === null
  }
  get position() {
    return this.direction * this.core.read(0)
  }
  get speed() {
    return this.core.read(1)
  }
  get boost() {
    return this.core.read(11)
  }
  setBoost(level: number) {
    this.core.set_boost(Number.isInteger(level) && level >= 0 && level <= 3 ? level : 0)
  }
  // Human motion and sound use the rider's pace, the HUD uses ground speed.
  get pace() {
    return this.core.read(13)
  }
  get crank() {
    return this.core.read(6)
  }
  get cadence() {
    return this.core.read(7)
  }
  get braking() {
    return Boolean(this.core.read(8))
  }
  get driveForce() {
    return this.core.read(9)
  }
  get freewheelSpeed() {
    return this.core.read(10)
  }
  brake(on: boolean) {
    if (!this.options.bike || this.done) return
    if (on) this.auto = false
    this.core.brake(+on)
  }
  pause() {
    this.auto = false
    this.core.park()
    this.save()
  }
  get elapsed() {
    return this.core.read(3)
  }
  get travelled() {
    return this.core.read(4)
  }
  get motionDistance() {
    return this.core.read(12)
  }
  get walkDistance() {
    return this.options.bike ? 0 : this.motionDistance
  }
  get count() {
    return this.core.read(2)
  }
  get last() {
    return this.core.read(5)
  }
  get next() {
    return this.done ? undefined : this.stops[this.count]
  }
  get done() {
    return this.count === (this.revisiting ? this.revisitIndex + 1 : this.stops.length)
  }
  get revisiting() {
    return this.revisitIndex >= 0
  }
  get revisitStop() {
    return this.stops[this.revisitIndex]
  }
  get browsing() {
    return this.preview >= 0
  }
  got(index: number) {
    return this.stamps[index] ?? undefined
  }
  get earned() {
    return this.stamps.filter(Boolean).length
  }
  private start(data: Save) {
    // Rust integrates an increasing coordinate. Negating both the cursor
    // and checkpoints keeps the exact surveyed metre marks in both directions.
    this.core.init(
      this.direction * data.position,
      data.elapsed,
      data.travelled,
      +this.options.bike,
      +(!this.browsing && !this.revisiting && this.options.short && !this.route.excursion),
    )
    for (const stop of this.stops) {
      this.core.checkpoint(this.direction * stop.at)
      if (stop === this.revisitStop) break
    }
    if (!this.browsing && !this.revisiting) {
      this.stamps =
        this.route.excursion && data.stamps[0] === null ? [null] : data.stamps.slice(0, this.count)
      this.previousWaypoints = data.previousWaypoints ?? {}
    }
    this.lastSave = data.elapsed
    this.auto = false
    this.trace = null
    this.fresh = !this.revisiting && !this.browsing && !data.elapsed && !data.travelled && !this.count
  }
  resume() {
    this.preview = -1
    this.revisitIndex = -1
    this.stops = this.options.reverse ? this.route.stamps.slice().reverse() : this.route.stamps
    this.refreshPassport()
    const data = this.backup.get(this.storageName) ?? load(this.storageName)
    if (
      Number.isFinite(data.position) &&
      Number.isFinite(data.elapsed) &&
      Number.isFinite(data.travelled) &&
      Array.isArray(data.stamps)
    ) {
      // V8 changes only the passport. V7 positions are already in the
      // current coordinates and must not be shifted a second time.
      if ((data.routeVersion ?? 1) < 7) {
        data.position = migrate(this.route, data.position, data.routeVersion ?? 1)
        for (const [i, stop] of this.route.stations.entries()) {
          if (
            stop.stamp &&
            stop.access &&
            data.position >= stop.at &&
            data.position < stop.access.pinAt &&
            !data.stamps[i]
          ) {
            data.stamps[i] = 'relocated'
          }
        }
      }
      if ((data.routeVersion ?? 1) < 8) {
        // Legacy stamps follow the 27 physical anchors, including two
        // sightseeing stops. Retain their dates outside the stamp count.
        const dates: string[] = []
        const previousWaypoints: Record<string, string> = {}
        for (const [i, stop] of this.route.stations.entries()) {
          const date = data.stamps[i]
          if (!date || stop.at > data.position) continue
          if (stop.stamp) dates[this.route.stamps.indexOf(stop)] = date
          else previousWaypoints[stop.name] = date
        }
        data.stamps = dates
        data.previousWaypoints = previousWaypoints
        data.routeVersion = currentVersion
      }
      data.position = clamp(
        data.position,
        Math.min(this.departure, this.arrival),
        Math.max(this.departure, this.arrival),
      )
      // A missed one-stop excursion must remain playable on re-entry.
      if (this.route.excursion && data.position === this.route.stamps[0].at && !data.stamps[0]) {
        data.position = this.departure
      }
      this.start(data)
      if (this.route.excursion && this.done) this.browse(this.departure)
    } else this.start({ ...defaults(), position: this.departure })
  }
  tour(index: number) {
    this.browse(this.route.stations[index].at - this.direction * 63, index)
  }
  browse(m: number, index = 0) {
    this.save()
    this.revisitIndex = -1
    this.preview = index
    this.start({ ...defaults(), position: clamp(m, 0, Math.max(this.route.total, this.departure)) })
  }
  revisit(stop: Stamp) {
    // Only a recorded miss is eligible. A map preview (including direct
    // tour URLs) cannot manufacture either a miss or a receipt.
    if (!stop || this.route.excursion || !this.missed(stop)) return false
    if (this.revisiting || this.browsing) this.resume()
    const i = this.stops.indexOf(stop)
    if (i < 0 || i >= this.count || this.stamps[i] !== null) return false
    this.pause()
    this.revisitIndex = i
    const distance = Math.min(63, this.metresAt(stop.at))
    this.start({ ...defaults(), position: stop.at - this.direction * distance })
    return true
  }
  setDirection(reverse: boolean) {
    if (this.options.reverse === reverse) return
    this.save()
    this.options.reverse = reverse
    this.settings()
    this.resume()
  }
  toggleLength() {
    this.save()
    this.options.short = !this.options.short
    this.settings()
    this.resume()
  }
  reset() {
    this.preview = -1
    this.revisitIndex = -1
    resetTrace(this.storageName)
    if (!this.route.excursion) {
      this.northDate = undefined
      this.northProgress = 0
      this.northMissed = false
      this.otherCount = 0
      resetTrace(this.mainKey + '.ttukseom')
      write(this.mainKey + '.ttukseom', {})
    }
    this.start({ ...defaults(), position: this.departure })
    this.save()
  }
  settings() {
    this.canSave = write('options', this.options)
  }
  save() {
    if (this.browsing) return
    // A revisit has a temporary clock, odometer and location. Merge only
    // the receipt into the original save, even on pagehide or a reload.
    if (this.revisiting && (!this.done || !this.got(this.revisitIndex))) return
    const snapshot = this.revisiting
      ? {
          ...this.backup.get(this.storageName)!,
          stamps: this.stamps.slice(),
        }
      : {
          routeVersion: currentVersion,
          position: this.position,
          travelled: this.travelled,
          elapsed: this.elapsed,
          stamps: this.stamps.slice(),
          previousWaypoints: this.previousWaypoints,
        }
    this.backup.set(this.storageName, snapshot)
    this.canSave = write(this.storageName, snapshot)
    this.lastSave = this.elapsed
  }
  mode(bike: boolean, auto: boolean) {
    this.options.bike = bike
    this.auto = auto && !this.done
    this.core.configure(+bike, +this.auto)
    this.settings()
  }
  step(side: number, force: number) {
    if (this.auto) this.mode(this.options.bike, false)
    return this.core.step(side, force) !== 0
  }
  tick(dt: number) {
    const before = this.count,
      moving = this.speed > 0
    const grade = this.grade * 0.01
    const skipped = this.core.tick(dt, grade) !== 0
    const reached = this.count > before
    const awarded = reached && !this.browsing && this.boost === 0
    if (!this.browsing && (reached || moving || this.speed > 0)) {
      if (this.trace === null) this.trace = rideTrace(this.storageName, this.fresh)
      this.trace?.motion(this.options.bike, this.auto, this.boost > 0)
    }
    if (reached) {
      if (this.done) this.auto = false
      if (!this.browsing) {
        // Always advance the route cursor. A null entry keeps later dates
        // aligned to their own stations, including across save and reload.
        this.stamps[before] = awarded ? new Date().toISOString() : null
        this.save()
        this.trace?.gate(before, Math.round(this.elapsed * 1000), Math.round(this.travelled * 10), awarded, this.revisiting)
      }
    } else if (!this.browsing && (this.elapsed - this.lastSave > 2.5 || (moving && this.speed === 0)))
      this.save()
    return { skipped, reached, awarded }
  }
}
export function duration(seconds: number) {
  return [seconds / 3600, (seconds / 60) % 60, seconds % 60]
    .map((n) => String(Math.floor(n)).padStart(2, '0'))
    .join(':')
}
export function distance(m: number) {
  return m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 1 : 2) + ' km' : Math.max(0, Math.round(m)) + ' m'
}
