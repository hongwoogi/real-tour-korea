import { distantCar } from './car-shell'
import * as T from 'three'
import { library } from './assets'
import { clamp } from './route'
import type { StreetInfo } from './atlas'
import type { Ground } from './terrain'

// The path is produced from the very same cross sections that went to the
// GPU, including the road's camber, varying bridge approaches and split decks.
type Row = { centre: T.Vector3; side: T.Vector3; elevation: number[]; along: number }
type Run = { key: number; start: number; end: number; pace: number; step: number; rows: Float32Array }
const stride = 5
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function hash(value: number) {
  let k = Math.imul(value ^ (value >>> 16), 0x45d9f3b)
  k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
  return ((k ^ (k >>> 16)) >>> 0) / 4294967296
}

export class DrivePaths {
  // The highest point on the vehicle must clear the ground and any
  // intervening deck. Use the already resident, graded height grid, then
  // intersect a short list of bridge planes. Do not allocate a depth target.
  private decks: number[] = []
  private canopyCells = new Map<number, number[]>()
  beneath(x: number, y: number, z: number, height: number, margin: number) {
    const group = this.canopyCells.get(Math.floor(x / 32) * 65536 + Math.floor(z / 32))
    if (!group) return false
    const d = this.decks
    for (const i of group) {
      const dx = x - d[i],
        dz = z - d[i + 2]
      const u = dx * d[i + 3] + dz * d[i + 4]
      if (u < -margin || u > d[i + 7] + margin || Math.abs(dx * d[i + 4] - dz * d[i + 3]) > d[i + 6] + margin)
        continue
      const level = d[i + 1] + d[i + 5] * u
      if (level > y - 0.4 && level < y + height + 1.84) return true
    }
    return false
  }
  deck(a: T.Vector3, b: T.Vector3, half: number) {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      len = Math.hypot(dx, dz)
    if (len < 0.5 || half < 2.2 || Math.abs(a.x) > 389 || Math.abs(a.z) > 389) return
    const r = half + 6,
      index = this.decks.length
    for (
      let x = Math.floor((Math.min(a.x, b.x) - r) / 32);
      x <= Math.floor((Math.max(a.x, b.x) + r) / 32);
      x++
    ) {
      for (
        let z = Math.floor((Math.min(a.z, b.z) - r) / 32);
        z <= Math.floor((Math.max(a.z, b.z) + r) / 32);
        z++
      ) {
        const key = x * 65536 + z
        let bucket = this.canopyCells.get(key)
        if (!bucket) this.canopyCells.set(key, (bucket = []))
        bucket.push(index)
      }
    }
    this.decks.push(a.x, a.y, a.z, dx / len, dz / len, (b.y - a.y) / len, half, len)
  }
  blocked(
    ground: Ground,
    base: T.Vector3,
    eye: T.Vector3,
    x: number,
    y: number,
    z: number,
    distance: number,
  ) {
    const u = x - eye.x,
      v = y + 2.26 - eye.y,
      w = z - eye.z
    if (distance > 13) {
      const rx = (-w * 1.66) / distance,
        rz = (u * 1.66) / distance
      const steps = Math.min(18, Math.ceil(distance / 7))
      for (let j = 1; j < steps; j++) {
        const t = j / steps,
          a = base.x + eye.x + t * u,
          b = base.z + eye.z + t * w,
          h = base.y + eye.y + t * v + 0.29
        if (ground.onMesh(a, b) > h && ground.onMesh(a + rx, b + rz) > h && ground.onMesh(a - rx, b - rz) > h)
          return true
      }
    }
    const decks = this.decks
    for (let i = 0; i < decks.length; i += 8) {
      const a = eye.x - decks[i],
        b = eye.z - decks[i + 2],
        dx = decks[i + 3],
        dz = decks[i + 4],
        slope = decks[i + 5]
      const from = a * dx + b * dz,
        change = u * dx + w * dz
      const diff = v - change * slope
      if (diff <= 0.01) continue
      const t = (decks[i + 1] - eye.y + from * slope) / diff
      if (t <= 0 || t >= 1) continue
      const at = from + t * change
      if (at < 1.9 || at > decks[i + 7] - 1.9) continue
      if (Math.abs((a + u * t) * dz - (b + w * t) * dx) < decks[i + 6] - 1.83) return true
    }
    return false
  }
  private records = new Map<number, number[][]>()
  runs: Run[] = []
  add(info: StreetInfo | undefined, half: number, a: Row, b: Row, ground: Ground, base: T.Vector3) {
    if (!info?.[6] || half < 1.66) return
    const [id, axis, from, length, kmh] = info[6]
    const one = info[4]
    if (!one && half < 2.91) return
    const dx = b.centre.x - a.centre.x,
      dz = b.centre.z - a.centre.z
    const len = Math.hypot(dx, dz)
    if (len < 0.19 || Math.abs(b.centre.y - a.centre.y) > 0.123 * len) return
    const lanes =
      info[3] && info[3] * 2.1 < 2 * half + 0.45
        ? info[3]
        : one
          ? half > 5
            ? 3
            : half > 2.8
              ? 2
              : 1
          : half > 5.1
            ? 4
            : 2
    if (!one && lanes === 1) return
    const span = (2 * (half - 0.28)) / lanes
    if (span < 2.38) return
    for (let dir = -1; dir <= 1; dir += 2) {
      if (one && one !== dir) continue
      const lane = one ? Math.floor(lanes / 2) : Math.ceil(lanes / 2) - (dir < 0 ? 1 : 0)
      const lateral = (lane + 0.5 - 0.5 * lanes) * span
      const sign = axis * dir
      const at = (r: Row) => {
        const metres = from * 0.1 + axis * r.along
        const s = sign > 0 ? metres : length * 0.1 - metres
        const x = r.centre.x + lateral * r.side.x,
          z = r.centre.z + lateral * r.side.z
        const rise = r.elevation[lateral < 0 ? 1 : 3] - r.elevation[2]
        const y = r.elevation[2] + (Math.abs(lateral) * rise) / half
        const bank = (rise * (lateral < 0 ? -1 : 1) * dir) / half
        return [s, x, y, z, bank]
      }
      const p = at(dir > 0 ? a : b),
        q = at(dir > 0 ? b : a)
      const vx = q[1] - p[1],
        vz = q[3] - p[3]
      const step = Math.hypot(vx, vz)
      if (step < 0.73 * len || step > 1.36 * len || Math.abs(q[2] - p[2]) > step * 0.125) continue
      const cx = (p[1] + q[1]) * 0.5,
        cz = (p[3] + q[3]) * 0.5
      if (cx * cx + cz * cz > 379 * 379) continue
      // Even if the data claims a motorway intersection, an animated car
      // must never enter the travel corridor at the same elevation.
      const nearest = ground.near(cx + base.x, cz + base.z)
      const s = nearest.closest
      if (
        s &&
        nearest.distance < ground.route.half(s.station) + 8 + step * 0.5 &&
        Math.abs((p[2] + q[2]) * 0.5 + base.y - s.y) < 5.9
      )
        continue
      const key = id * sign
      let list = this.records.get(key)
      if (!list) this.records.set(key, (list = []))
      list.push([...p, ...q, kmh])
    }
  }
  finish() {
    for (const [key, list] of this.records) {
      list.sort((a, b) => a[0] - b[0])
      let data: number[] = []
      const flush = () => {
        if (data.length < 2 * stride) return
        const start = data[0],
          end = data[data.length - stride]
        if (end - start < 79) return
        const kmh = list[0][10]
        const pace = (kmh * (0.815 + hash(key) * 0.164)) / 3.6
        const step = kmh >= 54 ? 62 + hash(key + 1) * 46 : 89 + hash(key + 1) * 61
        this.runs.push({ key, start, end, pace, step, rows: Float32Array.from(data) })
      }
      for (const row of list) {
        const i = data.length - stride
        if (
          i >= 0 &&
          (Math.abs(row[0] - data[i]) > 0.18 ||
            Math.hypot(row[1] - data[i + 1], row[2] - data[i + 2], row[3] - data[i + 3]) > 1.72 ||
            Math.abs(row[2] - data[i + 2]) > 0.31)
        ) {
          flush()
          data = []
        }
        if (!data.length) data.push(...row.slice(0, stride))
        else for (let j = 1; j < stride; j++) data[i + j] = (data[i + j] + row[j]) * 0.5
        data.push(...row.slice(stride, stride * 2))
      }
      flush()
    }
    this.records.clear()
  }
}

// Each downloaded model has many separate primitives. Bake their transforms,
// base colours, roughness and axles once, then render one instanced draw per
// body style. No model or texture gets cloned on a scenery change.
const palette = [
  0xe8e9ed, 0x405462, 0xd1d1cc, 0x232936, 0xe4e8ed, 0x545b62, 0x773436, 0x252528, 0xd4d6db, 0xc3c8cf,
].map((c) => new T.Color(c))

function finish() {
  const mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  mat.userData.variant = 'road-vehicles'
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'attribute vec4 finish;attribute vec2 axle;attribute vec2 motion;varying vec4 vehicle;\n' +
      shader.vertexShader
        .replace(
          '#include <color_vertex>',
          `
        #include <color_vertex>
        vColor.rgb=mix(color.rgb,instanceColor,finish.r);
        vehicle=vec4(finish.gba,motion.y);
        float roll=step(.07,axle.x)*motion.x;
        mat2 spin=mat2(cos(roll),sin(roll),-sin(roll),cos(roll));
      `,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `
        #include <beginnormal_vertex>
        objectNormal.yz=spin*objectNormal.yz;
      `,
        )
        .replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        transformed.yz=spin*(transformed.yz-axle)+axle;
      `,
        )
    shader.fragmentShader =
      'varying vec4 vehicle;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        if(vehicle.w<1. && vehicle.w<fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837)))))discard;
      `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nroughnessFactor=vehicle.x;',
        )
        .replace(
          '#include <metalnessmap_fragment>',
          '#include <metalnessmap_fragment>\nmetalnessFactor=vehicle.y;',
        )
        .replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=vehicle.z*diffuseColor.rgb;',
        )
  }
  return mat
}
// Parked and moving cars share all immutable vertex/index buffers and the compiled
// paint shader. Only their tiny, constant axle attributes differ.
const parked = new Map<
  boolean,
  { geometry: T.BufferGeometry; proxy: T.BufferGeometry; material: T.Material }
>()
export const parkingLimit = 168
export function parkedModel(van: boolean, index: number) {
  const asset = parked.get(van)
  if (asset) return { ...asset, color: palette[Math.floor(hash(index + 73) * (van ? 3 : palette.length))] }
}
function trafficLayer(geometry: T.BufferGeometry, material: T.Material, quantity: number) {
  const motion = new T.InstancedBufferAttribute(new Float32Array(2 * quantity), 2)
  geometry.setAttribute('motion', motion.setUsage(T.DynamicDrawUsage))
  const mesh = new T.InstancedMesh(geometry, material, quantity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0, palette[0])
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
  mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.count = 0
  return { mesh, motion }
}
function shareBody(source: T.BufferGeometry) {
  const result = new T.BufferGeometry()
  result.setIndex(source.index)
  for (const [key, attribute] of Object.entries(source.attributes)) result.setAttribute(key, attribute)
  return result
}
function body(model: 'family-sedan2' | 'delivery-van2', quantity: number, material: T.Material) {
  const { scene, size, min } = library[model]
  const van = model === 'delivery-van2'
  const scale = (van ? 2.045 : 1.88) / size.x
  const vertices: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    colours: number[] = [],
    values: number[] = [],
    axles: number[] = []
  const temp = new T.Vector3(),
    normal = new T.Matrix3(),
    pivot = new T.Vector3()
  const centre = new T.Vector3(min.x + size.x * 0.5, min.y, min.z + size.z * 0.5)
  scene.updateMatrixWorld(true)
  scene.traverse((obj) => {
    if (!(obj instanceof T.Mesh)) return
    const geo = obj.geometry,
      mat = obj.material as T.MeshStandardMaterial
    const name = mat.name
    if (/^(interior|seat|backlight)/.test(name)) return
    const paint = name === 'paint',
      glass = name === 'glass'
    const wheel = /^(tire|rim)/.test(name)
    const rough = glass ? 0.134 : paint ? 0.262 : Math.max(0.24, mat.roughness)
    const metal = glass ? 0.57 : paint ? 0.41 : Math.min(0.82, mat.metalness)
    const colour = glass ? new T.Color(0x28333e) : mat.color
    const emissive = /light_front/.test(name) ? 0.96 : /light_rear|lamp_red/.test(name) ? 0.52 : 0
    const start = vertices.length / 3,
      xyz = geo.getAttribute('position'),
      norm = geo.getAttribute('normal')
    normal.getNormalMatrix(obj.matrixWorld)
    if (wheel) {
      if (!geo.boundingBox) geo.computeBoundingBox()
      geo.boundingBox.getCenter(pivot).applyMatrix4(obj.matrixWorld).sub(centre).multiplyScalar(scale)
    }
    for (let i = 0; i < xyz.count; i++) {
      temp.fromBufferAttribute(xyz, i).applyMatrix4(obj.matrixWorld).sub(centre).multiplyScalar(scale)
      vertices.push(temp.x, temp.y, temp.z)
      temp.fromBufferAttribute(norm, i).applyNormalMatrix(normal)
      normals.push(temp.x, temp.y, temp.z)
      colours.push(...colour.toArray())
      values.push(paint ? 1 : 0, rough, metal, emissive)
      axles.push(wheel ? pivot.y : 0, wheel ? pivot.z : 0)
    }
    const reverse = obj.matrixWorld.determinant() < 0
    const vertex = (i: number) => start + (geo.index ? geo.index.getX(i) : i)
    for (let i = 0; i < (geo.index?.count ?? xyz.count); i += 3)
      indices.push(vertex(i), vertex(i + (reverse ? 2 : 1)), vertex(i + (reverse ? 1 : 2)))
  })
  const geom = new T.BufferGeometry()
  geom.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  geom.setAttribute(
    'normal',
    new T.Int16BufferAttribute(
      normals.map((x) => Math.round(clamp(x, -1, 1) * 32767)),
      3,
      true,
    ),
  )
  geom.setAttribute(
    'color',
    new T.Uint8BufferAttribute(
      colours.map((x) => Math.round(clamp(x) * 255)),
      3,
      true,
    ),
  )
  geom.setAttribute(
    'finish',
    new T.Uint8BufferAttribute(
      values.map((x) => Math.round(clamp(x) * 255)),
      4,
      true,
    ),
  )
  geom.setAttribute('axle', new T.Float32BufferAttribute(axles, 2))
  geom.setIndex(indices)
  const still = shareBody(geom)
  const rests = new T.InstancedBufferAttribute(new Float32Array(2 * parkingLimit), 2)
  for (let j = 0; j < parkingLimit; j++) rests.setXY(j, 0, 1)
  still.setAttribute('motion', rests)
  const proxy = distantCar(van)
  proxy.setAttribute('motion', rests)
  parked.set(van, { geometry: still, proxy, material })
  const near = trafficLayer(geom, material, quantity)
  const far = trafficLayer(shareBody(proxy), material, quantity)
  const { mesh } = near
  const batch = { ...near, far, quantity, close: 0, used: 0 }
  // The pool is sorted from near to far. Draw only its closest prefix
  // into the two dynamic splits. Keep the distant static shadow map clean.
  let count = 0
  mesh.onBeforeShadow = (_renderer, _object, _camera, shadow) => {
    count = mesh.count
    mesh.count = shadow.userData.cascade > 1 ? 0 : batch.close
  }
  mesh.onAfterShadow = () => {
    mesh.count = count
  }
  return batch
}

type Car = {
  x: number
  y: number
  z: number
  dx: number
  dy: number
  dz: number
  bank: number
  d: number
  fade: number
  id: number
  metres: number
}
function groundShadows(capacity: number) {
  const geo = new T.PlaneGeometry(2.72, 5.88).rotateX(-Math.PI * 0.5)
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -1,
    vertexShader: `
      varying vec2 xy;
      void main(){
        xy=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }
    `,
    fragmentShader: `
      varying vec2 xy;
      void main(){
        vec2 p=abs(xy);
        float contact=1.-smoothstep(.48,1.,length(p*p*p));
        float tyres=1.-smoothstep(.03,.23,length((p-vec2(.56,.475))*vec2(1.,2.)));
        gl_FragColor=vec4(.026,.021,.016,.37*contact+.36*tyres);
      }
    `,
  })
  const result = new T.InstancedMesh(geo, material, capacity)
  result.frustumCulled = false
  result.instanceMatrix.setUsage(T.DynamicDrawUsage)
  result.count = 0
  return result
}

export class Vehicles {
  readonly root = new T.Group()
  private readonly material = finish()
  private readonly sedan = body('family-sedan2', 11, this.material)
  private readonly van = body('delivery-van2', 4, this.material)
  private readonly shadows = groundShadows(15)
  private readonly frustum = new T.Frustum()
  private readonly view = new T.Matrix4()
  private readonly ball = new T.Sphere(new T.Vector3(), 3.55)
  private readonly basis = new T.Matrix4()
  private readonly f = new T.Vector3()
  private readonly left = new T.Vector3()
  private readonly up = new T.Vector3()
  private readonly origin = new T.Vector3()
  private readonly eye = new T.Vector3()
  private readonly pool: Car[] = Array.from({ length: 15 }, () => ({
    x: 0,
    y: 0,
    z: 0,
    dx: 0,
    dy: 0,
    dz: 0,
    bank: 0,
    d: 0,
    fade: 0,
    id: 0,
    metres: 0,
  }))
  private clock = 0
  private visible = 0
  get count() {
    return this.sedan.used + this.van.used
  }
  constructor() {
    this.root.name = '주변 도로 차량'
    this.root.add(this.sedan.mesh, this.van.mesh, this.shadows, this.sedan.far.mesh, this.van.far.mesh)
  }
  // Reject off-screen candidates before writing any instance matrices.
  // Retain the nearest few bodies on a dense urban interchange.
  private choose(run: Run, limit: number, range: number, ground: Ground, base: T.Vector3) {
    const { start, end, rows, pace, key, step } = run
    const offset = hash(key + 743) * step + this.clock * pace
    let i = 0
    for (let slot = Math.ceil((start + 3 - offset) / step); ; slot++) {
      const at = slot * step + offset
      if (at > end - 3) break
      while (i + stride < rows.length && at > rows[i + stride]) i += stride
      if (i + stride >= rows.length) break
      const k = i + stride
      const t = clamp((at - rows[i]) / (rows[k] - rows[i]))
      const x = mix(rows[i + 1], rows[k + 1], t),
        z = mix(rows[i + 3], rows[k + 3], t)
      const y = mix(rows[i + 2], rows[k + 2], t)
      const d2 = (x - this.eye.x) ** 2 + (z - this.eye.z) ** 2 + (y - this.eye.y) ** 2
      if (d2 > range * range || d2 < 49 || (this.visible === limit && d2 >= this.pool[limit - 1].d)) continue
      this.ball.center.set(x, y + 0.91, z).add(this.origin)
      if (!this.frustum.intersectsSphere(this.ball)) continue
      const d = Math.sqrt(d2)
      const fade = clamp(Math.min(at - start - 3, end - 3 - at) / 14) * clamp((range - d) / 42)
      if (fade < 0.03 || ground.drives.blocked(ground, base, this.eye, x, y, z, d)) continue
      const id = key + Math.imul(slot, 607)
      // Multiple ramps can cross in plan. Only compare positions when
      // their actual deck elevations also overlap.
      let overlap = false
      for (let n = 0; n < this.visible; n++) {
        const q = this.pool[n]
        if (Math.abs(q.y - y) < 2.4 && (q.x - x) ** 2 + (q.z - z) ** 2 < 7.75) {
          overlap = true
          break
        }
      }
      if (overlap) continue
      let j = Math.min(this.visible, limit - 1)
      const car = this.pool[j]
      if (this.visible < limit) this.visible++
      while (j > 0 && this.pool[j - 1].d > d2) {
        this.pool[j] = this.pool[j - 1]
        j--
      }
      this.pool[j] = car
      car.d = d2
      car.id = id
      car.fade = fade
      car.metres = at
      car.x = x
      car.z = z
      car.y = y
      // Look one axle spacing ahead and behind on the approach to a bend.
      const before = i >= stride ? i - stride : i,
        after = k + stride < rows.length ? k + stride : k
      const a = before === i ? 1 : clamp(1 - (1.7 - (at - rows[i])) / (rows[i] - rows[before]))
      const b = after === k ? 0 : clamp((1.7 - (rows[k] - at)) / (rows[after] - rows[k]))
      car.dx = mix(rows[k + 1], rows[after + 1], b) - mix(rows[before + 1], rows[i + 1], a)
      car.dy = mix(rows[k + 2], rows[after + 2], b) - mix(rows[before + 2], rows[i + 2], a)
      car.dz = mix(rows[k + 3], rows[after + 3], b) - mix(rows[before + 3], rows[i + 3], a)
      car.bank = mix(rows[i + 4], rows[k + 4], t)
    }
  }
  update(
    camera: T.PerspectiveCamera,
    ground: Ground,
    base: T.Vector3,
    origin: T.Vector3,
    dt: number,
    high: boolean,
    paused: boolean,
  ) {
    const before = this.sedan.close + this.van.close
    this.visible = 0
    if (!paused) {
      this.clock += Math.min(0.1, dt)
      this.root.position.copy(base)
      this.origin.copy(base).add(origin)
      this.eye.copy(camera.position).sub(this.origin)
      this.frustum.setFromProjectionMatrix(
        this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      )
      const runs = ground.drives.runs
      for (let i = 0; i < runs.length; i++)
        this.choose(runs[i], high ? 15 : 5, high ? 264 : 156, ground, base)
    }
    const sedan = this.sedan,
      van = this.van,
      shadows = this.shadows
    sedan.mesh.count = van.mesh.count = shadows.count = 0
    sedan.far.mesh.count = van.far.mesh.count = 0
    sedan.close = van.close = sedan.used = van.used = 0
    const limitSq = high ? 72 ** 2 : 51 ** 2
    for (let i = 0; i < this.visible; i++) {
      const car = this.pool[i]
      const isVan = hash(car.id + 7142) < 0.207 && van.used < van.quantity
      // Keep a single allocation budget for both LODs. The same ID,
      // paint, road transform and fade must survive a threshold crossing.
      const group = isVan ? van : sedan
      if (group.used >= group.quantity) continue
      group.used++
      const item = car.d > limitSq ? group.far : group
      this.f.set(car.dx, car.dy, car.dz).normalize()
      this.left.set(this.f.z, -car.bank, -this.f.x).normalize()
      this.up.crossVectors(this.f, this.left).normalize()
      this.left.crossVectors(this.up, this.f)
      const m = this.basis.makeBasis(this.left, this.up, this.f).setPosition(car.x, car.y + 0.016, car.z)
      const k = item.mesh.count++
      if (car.d < 34 * 34) group.close++
      item.mesh.setMatrixAt(k, m)
      item.mesh.setColorAt(k, palette[Math.floor(hash(car.id + 799) * (isVan ? 3 : palette.length))])
      item.motion.setXY(k, (car.metres / (isVan ? 0.36 : 0.325)) % (Math.PI * 2), car.fade)
      if (car.fade > 0.5 && car.d < 134 * 134) {
        m.setPosition(car.x, car.y + 0.042, car.z)
        shadows.setMatrixAt(shadows.count++, m)
      }
    }
    this.root.visible = this.count > 0
    this.sync(sedan, sedan.close > 0)
    this.sync(van, van.close > 0)
    this.sync(sedan.far, false)
    this.sync(van.far, false)
    if (shadows.count) shadows.instanceMatrix.needsUpdate = true
    // Invalidate once more after the last nearby car has passed.
    return before > 0 || sedan.close + van.close > 0
  }
  private sync(group: ReturnType<typeof trafficLayer>, shadows: boolean) {
    group.mesh.visible = group.mesh.count > 0
    group.mesh.castShadow = shadows
    if (!group.mesh.visible) return
    group.mesh.instanceMatrix.needsUpdate = true
    group.mesh.instanceColor!.needsUpdate = true
    group.motion.needsUpdate = true
  }
}
