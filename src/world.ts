import { Precipitation } from './precipitation'
import { type Condition } from './weather'
import { plaque } from './furniture'
import { lookThroughCrowns } from './foliage'
import { walkingPosition } from './walkway'
import { stepLength } from './gait'
import { archApproach, archHeight } from './arches'
import { TunnelView } from './tunnel-view'
import { Vehicles } from './vehicles'
import * as T from 'three'
import { compact, FrameBudget } from './budget'
import { Traveler, OtherTravelers } from './traveler'
import { Route, clamp, lerp } from './route'
import { clearFence } from './paldang'
import { roadChunk } from './road'
import { chunkSize, boothOffset, clearCutting } from './roadside'
import { type Landscape, LandscapeBuild } from './scenery'
import { v, release, Batch } from './geometry'
import { Daylight, type Weather } from './light'
import { sea, BankReflection } from './sea'
import { loadAssets } from './assets'
import { Groves } from './groves'
import { tunnelLights } from './tunnel-lights'
import { projectColour } from './orthophoto'
import { Meadow } from './meadow'
import { Motes } from './motes'
import { Visibility } from './visibility'
import { Pavement } from './pavement'

import type { CenterFocus } from './center-focus'

export class World {
  centerFocus?: CenterFocus
  renderedCenter?: CenterFocus
  private scene = new T.Scene()
  private camera = new T.PerspectiveCamera(53, 1, 0.114, 2700)
  private local = new T.Group()
  private renderer: T.WebGLRenderer
  private rider!: Traveler
  private traffic!: OtherTravelers
  private vehicles!: Vehicles
  private multiDraw: boolean
  private groves: Groves
  readonly lights: Daylight
  private water: ReturnType<typeof sea>
  private mirror: BankReflection
  private visibility = new Visibility()
  private tunnelView = new TunnelView()
  private motes: Motes
  readonly precipitation = new Precipitation()
  private meadow = new Meadow()
  private retryAt = 0
  private requesting = false
  readonly pavement: Pavement
  private extra = new Set<number>()
  private stale = new Set<number>()
  private chunks = new Map<number, { root: T.Group; near: boolean }>()
  private stagedRoad?: { id: number; root: T.Group; revision: number; high: boolean }
  private scenery?: Landscape
  private next?: LandscapeBuild
  private center = -1e6
  private direction: 1 | -1 = 1

  private view = 0
  zoom = 0
  private nearView = 0
  private prev = 0
  private footBlend = 0
  private pan = 0
  private tilt = 0
  private marker = document.querySelector<HTMLElement>('#target')!
  private hudBoxes: DOMRect[] = []
  private pinName = this.marker.querySelector('strong')!
  private pinDistance = this.marker.querySelector('b')!
  private mobile = false
  private anim = 0
  private dragging = false
  private travel = 0
  get dragged() {
    return this.travel > 5
  }
  private shot?: (blob: Blob | null) => void
  get takingPhoto() {
    return Boolean(this.shot)
  }
  photograph() {
    return new Promise<Blob | null>((resolve) => {
      if (!this.ready(this.prev) || this.shot) {
        resolve(null)
        return
      }
      this.shot = resolve
    })
  }
  private capture() {
    const finish = this.shot!
    this.shot = undefined
    // Copy before the browser releases the WebGL drawing buffer.
    const source = this.renderer.domElement
    const photo = document.createElement('canvas')
    photo.width = source.width
    photo.height = source.height
    const ctx = photo.getContext('2d')!
    ctx.drawImage(source, 0, 0)
    const size = clamp(photo.width / 124, 10, 24)
    ctx.font = '500 ' + size + 'px Pretendard,sans-serif'
    ctx.textAlign = 'right'
    ctx.shadowColor = '#000'
    ctx.shadowBlur = 3
    ctx.fillStyle = '#ffffffe3'
    const credit =
      '© OpenStreetMap contributors · © ESA WorldCover 2021 · CHM © Meta / WRI' +
      (this.route.atlas.online.count ? ' · MOIS / Esri Korea' : '')
    ctx.fillText(credit, source.width - size, source.height - size, source.width - size * 2)
    photo.toBlob(finish, 'image/png')
  }
  private previousPan = 0
  private quality = true
  private requestX = -1e7
  private requestZ = -1e7
  constructor(
    private route: Route,
    canvas: HTMLCanvasElement,
    high: boolean,
  ) {
    // Both HDR paths resolve edges in the final pass. Canvas MSAA would
    // allocate samples for a single full-screen triangle.
    this.renderer = new T.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.multiDraw = this.renderer.extensions.has('WEBGL_multi_draw')
    this.scene.add(this.local)
    this.mobile = compact || innerWidth < 710
    this.lights = new Daylight(this.scene, this.camera, this.renderer, this.mobile, high)
    this.groves = new Groves(this.renderer, this.scene, this.lights, this.mobile)
    this.water = sea(this.scene, this.lights)
    this.mirror = new BankReflection(this.scene, this.renderer, this.water)
    this.pavement = new Pavement(this.scene, this.renderer)
    this.motes = new Motes(this.lights)
    this.scene.add(this.motes, this.meadow, this.precipitation)
    this.lights.register(this.meadow)
    this.quality = high
    // Measure the HUD only when it changes, outside the draw loop. The
    // projection must keep pointing to the booth even if its label shifts.
    const panels = Array.from(document.querySelectorAll<HTMLElement>('#course,#leave,#short,#map,.actions'))
    const observer = new ResizeObserver(() => {
      this.hudBoxes = panels
        .map((p) => p.getBoundingClientRect())
        .filter((b) => b.width && b.top < innerHeight / 2)
    })
    for (const el of panels) observer.observe(el)
    observer.observe(document.documentElement)
    window.addEventListener('resize', this.resize)
    this.resize()
    let x = 0,
      y = 0
    canvas.onpointerdown = (e) => {
      if (!e.isPrimary) return
      this.dragging = true
      this.travel = 0
      x = e.clientX
      y = e.clientY
      canvas.setPointerCapture(e.pointerId)
      this.previousPan = performance.now()
    }
    canvas.onpointermove = (e) => {
      if (this.dragging && e.isPrimary) {
        this.previousPan = performance.now()
        this.travel += Math.hypot(x - e.clientX, y - e.clientY)
        this.pan = clamp(this.pan + (x - e.clientX) * 0.006, -1.52, 1.52)
        this.tilt = clamp(this.tilt + (y - e.clientY) * 0.003, -0.37, 0.43)
        x = e.clientX
        y = e.clientY
      }
    }
    canvas.onlostpointercapture = () => {
      this.dragging = false
    }
    canvas.ondblclick = () => {
      this.pan = 0
      this.tilt = 0
    }
  }
  async initialize(time: Weather, m: number, onProgress: (n: number) => void, condition: Condition = 'fair') {
    const p = this.route.pos(m)
    await Promise.all([
      loadAssets(this.renderer, onProgress),
      this.lights.time(time, condition),
      this.route.atlas.neighbourhood(p.x, p.z),
    ])
    const details = {
      renderer: this.renderer,
      include: (obj: T.Object3D) => {
        this.lights.register(obj)
        this.pavement.include(obj)
      },
    }
    this.rider = new Traveler(details)
    this.lights.register(this.rider.root)
    this.pavement.include(this.rider.root)
    this.local.add(this.rider.root)
    this.vehicles = new Vehicles()
    this.lights.register(this.vehicles.root)
    this.local.add(this.vehicles.root)
    this.traffic = new OtherTravelers(this.route, details)
    this.lights.register(this.traffic.root)
    this.pavement.include(this.traffic.root)
    this.local.add(this.traffic.root)
  }
  async precompile(m: number) {
    this.stream(m)
    // A rock in a newly detailed chunk can enter the wet road reflection
    // before it reaches the main camera. Compile the instanced material
    // with the same colour attribute and light defines as a real chunk.
    const samples = new T.Group()
    samples.add(new T.Mesh(new T.PlaneGeometry(0.55, 0.55), plaque('bus')))
    const batch = new Batch(samples)
    batch.model('mossy-rocks2', v(), 1, 0)
    batch.model('granite-river-boulder2', v(), 1, 0)
    batch.finish()
    this.lights.register(samples)
    try {
      await Promise.all([this.groves.precompile(), this.lights.prepareScene(this.scene, samples)])
      this.lights.prepareTravelers(this.rider.root)
    } finally {
      release(samples)
    }
  }
  private budget = new FrameBudget()
  adjustResolution(dt: number, moving: boolean, automatic: boolean) {
    if (this.budget.sample(dt, moving, !automatic || this.takingPhoto)) this.resize()
  }
  private resize = () => {
    this.mobile = compact || innerWidth < 710
    this.camera.aspect = innerWidth / innerHeight
    this.camera.fov =
      innerWidth < 710 ? clamp((Math.atan(0.39 / this.camera.aspect) * 360) / Math.PI, 62, 87) : 52
    this.camera.updateProjectionMatrix()
    const pixelBudget = this.mobile
      ? this.quality
        ? 1_700_000
        : 1_042_000
      : this.quality
        ? 3_686_400
        : 2_073_600
    const dpr =
      Math.min(
        devicePixelRatio,
        this.quality || this.mobile ? 1.5 : 1.25,
        Math.sqrt(pixelBudget / Math.max(1, innerWidth * innerHeight)),
      ) * this.budget.scale
    if (this.renderer.getPixelRatio() !== dpr) this.renderer.setPixelRatio(dpr)
    this.lights.resize(innerWidth, innerHeight)
  }
  setQuality(quality: boolean) {
    if (this.quality !== quality) {
      // Keep the old geometry visible while rebuilding in the same
      // incremental slot as a new terrain tile. Never construct both LODs
      // synchronously on the first frame after closing settings.
      this.next?.discard()
      this.next = undefined
    }
    this.quality = quality
    this.lights.quality(quality)
    this.resize()
  }
  setView(view: number) {
    this.view = view
    this.pan = this.tilt = 0
  }
  setDirection(direction: 1 | -1) {
    if (direction === this.direction) return
    this.direction = direction
    // The Eulsukdo start/finish marking is the only direction-specific
    // road prop. It can be resident when both saves are near that plaza.
    const end = Math.floor(this.route.total / chunkSize)
    const plaza = this.chunks.get(end)
    if (plaza) {
      release(plaza.root)
      this.chunks.delete(end)
    }
    if (this.stagedRoad) {
      release(this.stagedRoad.root)
      this.stagedRoad = undefined
    }
    this.next?.discard()
    this.next = undefined
    this.center = -1e6
    this.pan = this.tilt = 0
  }
  look(pan: number, tilt: number) {
    // Scenic thumbnail angles are relative to the geographic centreline.
    // Preserve the photographed bearing when arriving from the other side.
    this.pan = this.direction === 1 ? pan : pan + (pan > 0 ? -Math.PI : Math.PI)
    this.tilt = tilt
    this.previousPan = performance.now()
  }
  get rotating() {
    return this.dragging || !!this.centerFocus?.dragging
  }
  ready(m: number) {
    const p = this.route.pos(m)
    return this.route.atlas.ready(p.x, p.z)
  }
  private stream(m: number) {
    const direction = this.direction
    const k = Math.floor(m / chunkSize),
      limit = this.quality ? 6 : 4
    const advance = direction * (m - this.center),
      revision = this.route.atlas.online.revision
    const jump = advance >= 132 || advance < -56
    const nextCenter = this.center + direction * 132
    const forward = advance > 58 && advance < 132 && nextCenter > 0 && nextCenter < this.route.total
    const change = this.scenery && this.scenery.quality !== this.quality
    const refresh = change || (this.scenery && this.scenery.revision !== revision)
    if (
      this.next &&
      (this.next.revision !== revision || (change && !jump && Math.abs(m - this.next.at) >= 25))
    ) {
      this.next.discard()
      this.next = undefined
    }
    // Use the same single background slot for both new building coverage
    // and the next terrain patch. Refresh after a late network response
    // without stopping play or building a third landscape.
    if (!jump && (forward || refresh)) {
      this.next ??= new LandscapeBuild(
        this.route,
        forward && !change ? nextCenter : m,
        this.water,
        this.groves,
        this.quality,
        this.multiDraw,
      )
      if (!this.next.ready) {
        this.next.step()
        const completed = this.next.ready as Landscape | undefined
        if (completed) this.lights.register(completed.root, true)
      }
    }
    if (jump || (refresh && this.next?.ready && Math.abs(this.next.at - m) < 25)) {
      const build =
        this.next && Math.abs(m - this.next.at) < 25
          ? this.next
          : new LandscapeBuild(this.route, m, this.water, this.groves, this.quality, this.multiDraw)
      if (this.next !== build) this.next?.discard()
      this.next = undefined
      if (this.scenery) {
        // A late address tile can replace an empty lawn with a facade.
        // Refresh surviving roadside plants one chunk per frame, nearest
        // first, so their clearance mask matches the visible buildings.
        if (this.scenery.revision !== build.revision || (change && !this.mobile)) {
          this.stale = new Set([...this.chunks.keys()].sort((a, b) => Math.abs(a - k) - Math.abs(b - k)))
        }
        release(this.scenery.root)
      }
      this.center = build.at
      // Keep float32 shader calculations in a neighbourhood of the camera.
      // Absolute map coordinates remain doubles, including at Eulsukdo.
      const p = this.route.pos(m)
      this.local.position.set(-Math.round(p.x / 512) * 512, 0, -Math.round(p.z / 512) * 512)
      this.local.updateMatrixWorld(true)
      this.scenery = build.finish()
      this.scenery.ground.shade.bind(this.scenery.root.position, this.local.position)
      this.mirror.include(this.scenery.root)
      this.pavement.include(this.scenery.root)
      this.lights.register(this.scenery.root)
      this.local.add(this.scenery.root)
    }
    // Promote the next near section and extend the far end on separate
    // frames, well before the camera reaches the 64 m boundary.
    const within = m - k * chunkSize
    const offset = direction === 1 ? within : chunkSize - within
    // Warm the actual material variants of the next 64 m section, including
    // tunnel lining and exposed pier faces. Linking on its first visible
    // frame stalls both the main pass and the wet pavement reflection.
    // Never retain more than one unpublished far chunk.
    const planned = k + direction * (limit + 1)
    const staged = this.stagedRoad
    if (staged && (staged.id !== planned || staged.revision !== revision || staged.high !== this.quality)) {
      release(staged.root)
      this.stagedRoad = undefined
    }
    if (
      !jump &&
      !refresh &&
      offset >= 5 &&
      offset < 46 &&
      !this.stagedRoad &&
      !this.chunks.has(planned) &&
      planned >= -1 &&
      planned * chunkSize < this.route.total
    ) {
      const root = roadChunk(
        this.route,
        planned,
        false,
        this.scenery!.ground,
        this.mobile || !this.quality,
        direction < 0,
      )
      this.lights.register(root, true)
      this.stagedRoad = { id: planned, root, revision, high: this.quality }
    }
    // Chunk IDs remain geographic. Stream the same bounded window relative
    // to the front wheel whichever end of the course we started from.
    const nearEnd = offset >= 24 ? 2 : 1,
      end = limit + (offset >= 46 ? 1 : 0)
    // A past or future part of the tour can cross the current strip.
    // Keep just the visible approach around the other pass, at far LOD.
    const extra = this.extra
    extra.clear()
    const extent = this.quality ? 255 : 172
    for (const [over, under] of this.route.overpasses) {
      if (Math.abs(m - under) < extent) this.includeDeck(over)
      if (Math.abs(m - over) < extent) this.includeDeck(under)
    }
    for (const [id, obj] of this.chunks) {
      const relative = (id - k) * direction
      if (
        ((relative < -1 || relative > end) && !extra.has(id)) ||
        obj.near !== (relative >= -1 && relative <= nearEnd)
      ) {
        release(obj.root)
        this.chunks.delete(id)
        this.stale.delete(id)
      }
    }
    for (let relative = -1; relative <= end; relative++) {
      const id = k + direction * relative
      if (id >= -1 && !this.chunks.has(id)) this.appendRoad(id, relative <= nearEnd)
    }
    for (const id of this.stale) {
      this.stale.delete(id)
      const chunk = this.chunks.get(id)
      if (!chunk) continue
      release(chunk.root)
      this.appendRoad(id, chunk.near)
      break
    }
    for (const id of extra) {
      if (this.chunks.has(id)) continue
      this.appendRoad(id, false)
      if (!jump) break
    }
  }
  private includeDeck(at: number) {
    const centre = Math.floor(at / chunkSize),
      count = this.quality ? 3 : 2
    for (let i = -count; i <= count; i++) this.extra.add(centre + i)
  }
  private appendRoad(id: number, near: boolean) {
    const staged = !near && this.stagedRoad?.id === id ? this.stagedRoad : undefined
    const root =
      staged?.root ??
      roadChunk(this.route, id, near, this.scenery!.ground, this.mobile || !this.quality, this.direction < 0)
    if (staged) this.stagedRoad = undefined
    else this.lights.register(root, !near)
    this.pavement.include(root)
    this.local.add(root)
    this.chunks.set(id, { root, near })
  }
  render(
    m: number,
    bike: boolean,
    speed: number,
    dt: number,
    time: number,
    n: number,
    reduced: boolean,
    crank?: number,
    cadence?: number,
    motionDistance?: number,
  ) {
    const closeUp = this.centerFocus
    if (closeUp) {
      m = closeUp.at
      speed = 0
    }
    const frame = this.route.frame(m)
    const direction = this.direction
    const moved = Math.hypot(frame.p.x - this.requestX, frame.p.z - this.requestZ) > 330
    if (
      !this.requesting &&
      performance.now() >= this.retryAt &&
      (moved || !this.route.atlas.ready(frame.p.x, frame.p.z))
    ) {
      this.requestX = frame.p.x
      this.requestZ = frame.p.z
      this.requesting = true
      this.route.atlas
        .neighbourhood(frame.p.x, frame.p.z)
        .then(
          () => {
            this.retryAt = 0
          },
          (e) => {
            console.warn(e)
            this.requestX = -1e7
            this.retryAt = performance.now() + 2200
          },
        )
        .finally(() => (this.requesting = false))
    }
    if (!this.route.atlas.ready(frame.p.x, frame.p.z)) return
    this.groves.update(reduced ? 0 : time)
    this.stream(m)
    projectColour(this.route.atlas, this.local.position)
    tunnelLights(this.route, m, this.local.position)
    if (!closeUp) this.anim += Math.abs(m - this.prev) < 10 ? direction * (m - this.prev) : 0
    const targetMode = bike ? 0 : 1
    if (reduced || dt <= 0 || Math.abs(m - this.prev) > 8) this.footBlend = targetMode
    else this.footBlend += clamp(targetMode - this.footBlend, -dt * 1.6, dt * 1.6)
    this.prev = m
    const walking = this.footBlend * this.footBlend * (3 - 2 * this.footBlend)
    const lateral = (at: number) => {
      if (!walking) return { x: this.route.rideOffset(at, direction), up: 0 }
      const walk = walkingPosition(this.route, at, direction)
      if (walking < 1) {
        walk.x = lerp(this.route.rideOffset(at, direction), walk.x, walking)
        walk.up *= walking
      }
      return walk
    }
    const position = lateral(m)
    const p = frame.offset(position.x, 0.012 + position.up)
    const t = this.rider.root
    t.position.copy(p)
    t.rotation.order = 'YXZ'
    t.rotation.set(direction * Math.asin(frame.f.y), frame.yaw + (direction < 0 ? Math.PI : 0), 0)
    this.rider.firstPerson(this.view === 0)
    const requested = this.view === 1 ? this.zoom : 0
    this.nearView = reduced || dt === 0 ? requested : lerp(this.nearView, requested, 1 - Math.exp(-dt * 11))
    const close = this.view === 1 ? this.nearView : 0
    if (this.view !== 0 && this.quality) this.rider.requestDetail(bike, close > 0.38)
    // Use the same physical distance as the pedals and footstep audio. At
    // 8x a single rendered frame can otherwise look like a map jump.
    const stride = motionDistance ?? this.anim
    this.rider.update(bike, stride, speed, reduced ? 0 : time, crank, cadence)
    if (!this.dragging && speed > 0.1 && performance.now() - this.previousPan > 720) {
      this.pan *= Math.exp(-dt * 2.2)
      this.tilt *= Math.exp(-dt * 2.2)
    }
    let eye: T.Vector3, target: T.Vector3
    const tunnel = this.route.link(m).structure === 2
    const around = [this.route.link(m - 34), this.route.link(m + 34)]
    const distance = tunnel
      ? 0
      : Math.min(
          34,
          ...around
            .filter((l) => l.structure === 2)
            .map((l) => Math.min(Math.abs(l.start - m), Math.abs(l.end - m))),
        )
    const blend = clamp((distance - 3) / 31),
      open = blend * blend * (3 - 2 * blend)
    const ground = this.scenery!.ground
    const roof = ground.headroom(m),
      protectedView = clamp((roof - 2.71) / 14.5)
    const focus =
      this.view === 0 && direction === 1 ? clamp((0.73 - this.camera.aspect) / 0.27) * clamp((9 - m) / 6) : 0
    const gate = this.view === 1 ? archApproach(m, this.route.total, direction) : 0
    const orbit = lerp(1, 0.102, gate) * lerp(0.28, 1, protectedView)
    const back = frame.f
      .clone()
      .multiplyScalar(-direction)
      .applyAxisAngle(v(0, 1, 0), this.pan * (this.view === 0 ? 1 : open * orbit) - 0.116 * focus)
    if (this.view === 0) {
      const energy = reduced
        ? 0
        : bike
          ? clamp(speed * 0.32) * (0.14 + 0.86 * clamp((cadence ?? 6) / 6))
          : clamp(speed * 0.4)
      eye = p
        .clone()
        .add(
          v(
            0,
            (bike ? 1.55 : 1.68) +
              energy *
                0.024 *
                (bike
                  ? Math.sin(crank !== undefined ? crank * 2 : this.anim * 5)
                  : Math.cos((stride * 2 * Math.PI) / stepLength)),
          ),
        )
      target = eye
        .clone()
        .addScaledVector(back, -12)
        .add(v(0, -0.98 + this.tilt * 10))
    } else {
      const bird = this.view === 2 ? open * protectedView : 0
      const trailing = lerp(lerp(4.3, 5.35, open), 2.08, close)
      eye = p
        .clone()
        .addScaledVector(back, lerp(trailing, 14, bird))
        .addScaledVector(frame.right, direction * lerp(-0.68 + 0.53 * close, 3.4, bird))
        .add(
          v(
            0,
            lerp(
              lerp(archHeight(lerp(2.46, 2.31 + this.tilt * 3, open), gate), 1.46 + this.tilt * 1.61, close),
              17,
              bird,
            ),
          ),
        )
      if (this.view === 1) {
        clearFence(eye, m, frame)
        clearCutting(eye, m, frame, this.route.half(m))
        if (eye.y < p.y + 1.7) {
          const ahead = this.route.link(m + 6),
            behind = this.route.link(m - 6)
          const span =
            this.route.link(m).structure === 1
              ? 1
              : Math.max(
                  ahead.structure === 1 ? clamp((m + 6 - ahead.start) / 6) : 0,
                  behind.structure === 1 ? clamp((behind.end + 6 - m) / 6) : 0,
                )
          eye.y = lerp(eye.y, p.y + 1.7, span * span * (3 - 2 * span))
        }
      }
      eye.y = Math.min(eye.y, p.y + Math.max(2.25, roof))
      const aheadAt = m + direction * lerp(lerp(2.8, 0.21, close), 6, bird)
      const aim = this.route.frame(aheadAt)
      const follow = lateral(aheadAt)
      target = aim.offset(follow.x * (1 - bird), (lerp(1.31, 0.99, close) + follow.up) * (1 - bird))
      // In portrait an orbit can put the rider completely outside the
      // horizontal field of view. Keep the look-ahead through bends but
      // ease the aim towards the rider as it leaves the middle third.
      const dx = p.x - eye.x,
        dz = p.z - eye.z
      const tx = target.x - eye.x,
        tz = target.z - eye.z
      const span = this.camera.aspect * Math.tan((this.camera.fov * Math.PI) / 360)
      const ahead = Math.max(0.01, dx * tx + dz * tz),
        side = Math.abs(dx * tz - dz * tx)
      const edge = side / (ahead * span)
      const safe = lerp(0.18, 0.55, clamp((span - 0.39) / 0.35))
      if (edge > safe) {
        const limit = span * (safe + 0.17 * Math.tanh((edge - safe) / 0.17))
        const pull = clamp((side - ahead * limit) / (side + (dx * dx + dz * dz - ahead) * limit))
        target.x = lerp(target.x, p.x, pull)
        target.z = lerp(target.z, p.z, pull)
      }
    }
    t.visible = !closeUp
    if (closeUp) {
      const booth = closeUp.find(this.local)
      if (booth) {
        ;({ eye, target } = closeUp.pose(booth, this.camera))
        eye.y = Math.max(eye.y, ground.onMesh(eye.x, eye.z) + 0.79)
      }
      this.renderedCenter = closeUp
    }
    this.camera.position.copy(eye).add(this.local.position)
    this.camera.lookAt(target.add(this.local.position))
    this.camera.updateMatrixWorld()
    lookThroughCrowns(
      this.camera,
      closeUp ? target.clone().sub(this.local.position) : p,
      this.local.position,
      closeUp ? 1 : this.view,
      closeUp?.mode === 'landmark',
    )
    this.water.uniforms.seconds.value = reduced ? 0 : time
    this.scenery?.rotors.forEach((r, i) => (r.rotation.z = 1.4 * i + (reduced ? 0.42 : time * 0.36)))
    const next = this.route.stamps[n],
      diff = (next?.at - m) * direction
    const showPin = !closeUp && diff <= 125 && diff > 1.8
    if (showPin) {
      const stamp = ground.stampAnchors.get(next.at)
      const q = (stamp?.clone() ?? this.route.frame(next.at).offset(boothOffset(this.route, next.at), 2.93))
        .add(this.local.position)
        .project(this.camera)
      // The short launch apron at Eulsukdo puts the booth beside the
      // rider. If it is off screen, mark the actual crossing on the path.
      if (direction < 0 && next.stamp === 26 && (Math.abs(q.x) >= 0.93 || q.y >= 0.8)) {
        const line = this.route.frame(next.at)
        const crossing = this.view === 0 ? line.offset(-1.32, 0.72) : line.offset(-2.1, 2.56)
        q.copy(crossing).add(this.local.position).project(this.camera)
      }
      // Sharp turns can put a booth out of sight for the entire approach
      // on a narrow phone. Use an edge cue until the actual pin is visible.
      // Perspective reverses the projected side behind the camera.
      const edge = !(q.z > 0 && q.z < 1 && Math.abs(q.x) < 0.93 && Math.abs(q.y) < 0.8)
      const right = (q.z > 1 ? -q.x : q.x) > 0
      const left = edge ? (right ? innerWidth - 8 : 8) : ((q.x + 1) * innerWidth) / 2
      const pinY = edge ? innerHeight * 0.37 : ((1 - q.y) * innerHeight) / 2
      let panelBottom = 0
      for (const box of this.hudBoxes) {
        if (left < box.right + 114 && left > box.left - 114) panelBottom = Math.max(panelBottom, box.bottom)
      }
      const room = pinY - panelBottom
      this.marker.classList.toggle('compactPin', edge || room < 102 || innerHeight <= 560)
      this.marker.classList.toggle('edgeLeft', edge && !right)
      this.marker.classList.toggle('edgeRight', edge && right)
      this.marker.style.setProperty('--pin-x', left + 'px')
      this.marker.style.setProperty('--pin-y', pinY + 'px')
      this.marker.style.setProperty('--headroom', room + 'px')
      if (this.pinName.textContent !== next.name) this.pinName.textContent = next.name
      const distance = Math.ceil(diff) + ' m'
      if (this.pinDistance.textContent !== distance) this.pinDistance.textContent = distance
    }
    if (this.marker.hidden === showPin) this.marker.hidden = !showPin
    const people = this.traffic.update(
      m,
      dt,
      this.quality,
      reduced,
      this.camera,
      this.local.position,
      direction,
    )
    const cars = this.vehicles.update(
      this.camera,
      ground,
      this.scenery!.root.position,
      this.local.position,
      dt,
      this.quality && !this.mobile,
      reduced || tunnel,
    )
    this.meadow.update(
      this.camera,
      this.scenery!.ground,
      this.local.position,
      reduced ? 0 : time,
      this.quality,
      tunnel || m < 24,
      m,
    )
    const sheltered = tunnel || ground.shelter(m) > 0.37
    const screenScale = this.renderer.domElement.height * this.camera.projectionMatrix.elements[5] * 0.5
    this.motes.update(
      time,
      frame.p.y,
      screenScale,
      this.quality,
      reduced || sheltered || this.view === 2 || this.lights.condition !== 'fair',
    )
    this.precipitation.update(time, screenScale, this.quality, sheltered, reduced)
    const aperture = this.tunnelView
    aperture.update(this.route, m, this.camera, this.local.position)
    this.scenery!.root.visible = !aperture.closed
    this.groves.look(this.camera.position, this.scenery!.root, this.local.position)
    this.visibility.update(
      this.camera,
      this.local,
      this.lights.uniforms.sunDir.value,
      aperture.restricted ? aperture.frustum : undefined,
      this.lights.sight,
    )
    this.mirror.reflect(
      this.camera,
      this.scenery!.ground,
      time,
      this.lights.high && !tunnel,
      this.local.position,
    )
    this.pavement.update(
      this.camera,
      frame,
      time,
      this.lights.high,
      this.local.position,
      this.route.link(m).structure === 2,
    )
    this.lights.draw(dt, speed > 0, people || cars)
    if (this.shot) this.capture()
  }
}
