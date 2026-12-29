import * as T from 'three'
import { Cover } from './atlas'
import { clamp, random } from './route'
import type { Ground } from './terrain'
import { compact } from './budget'
import { vergeLevel } from './shoulder'
import { walkingStrip } from './roadside'

const spacing = 1.86
const capacity = compact ? 375 : 1024
const wind = new T.Uniform(0),
  gustPhase = new T.Uniform(0)
const reach = new T.Uniform(44)
const field = new T.Color(0x9d8f4d)
const growing = new T.Color(0x829432),
  grain = new T.Color(0xb0a241),
  produce = new T.Color(0x667833)
const river = new T.Color(0x827343)
const leaves = new T.Color(0x606e32)
const straw = new T.Color(0x8a733c)
const park = new T.Color(0x62793e)
const forest = new T.Color(0x485b26)

// Eight small coverage masks for downy seed heads and the mass of shorter
// leaves behind the modelled blades. R8 with mip levels is about 171 KiB.
function tufts() {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')!,
    rng = random(101597)
  for (let t = 0; t < 8; t++) {
    const x = (t % 4) * 128,
      y = Math.floor(t / 4) * 128
    ctx.save()
    ctx.translate(x, y)
    ctx.beginPath()
    ctx.rect(3, 4, 122, 120)
    ctx.clip()
    const wind = (rng() - 0.5) * 0.22
    for (let i = 0; i < 71; i++) {
      const u = 64 + (rng() - 0.5) * 98
      const h = (29 + rng() * 83) * (1 - (0.46 * Math.abs(u - 64)) / 49)
      const sway = wind * h + (u - 64) * 0.29 + (rng() - 0.5) * 0.49 * h
      const w = 0.76 + 1.48 * rng(),
        bow = (rng() - 0.6) * 0.31 * h
      ctx.fillStyle = 'rgba(255,255,255,' + (0.56 + 0.44 * rng()) + ')'
      ctx.beginPath()
      ctx.moveTo(u - w, 123)
      ctx.quadraticCurveTo(u - w + sway * 0.24 + bow, 123 - h * 0.64, u + sway, 123 - h)
      ctx.quadraticCurveTo(u + w + sway * 0.24 + bow, 123 - h * 0.64, u + w, 123)
      ctx.fill()
    }
    ctx.restore()
  }
  const img = ctx.getImageData(0, 0, 512, 256).data,
    mask = new Uint8Array(512 * 256)
  for (let i = 0; i < mask.length; i++) mask[i] = img[i * 4 + 3]
  canvas.width = canvas.height = 1
  const map = new T.DataTexture(mask, 512, 256, T.RedFormat)
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

// A single, fixed vertex template. The visible seed points are reused for all
// moving grass. The vertex shader bends tips without displacing their roots.
function blades() {
  const g = new T.InstancedBufferGeometry()
  const pos: number[] = [],
    dir: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const rng = random(5419322)
  const total = compact ? 37 : 68
  for (let i = 0; i < total; i++) {
    const r = rng() * Math.PI * 2,
      ux = Math.cos(r),
      uz = Math.sin(r)
    const a = (rng() - 0.5) * spacing,
      b = (rng() - 0.5) * spacing
    const seed = rng()
    const ear = seed > 0.904
    const length = ear ? 1.04 + 0.41 * rng() : 0.37 + 0.71 * rng(),
      width = ear ? 0.004 : 0.006 + 0.013 * rng()
    const bow = (ear ? 0.085 : 0.08 + 0.29 * rng()) * length
    const vertex = (height: number, side: number, stem = width) => {
      const bend = bow * height * height
      const q = side * stem * (1 - height * 0.41)
      pos.push(a + q * ux - bend * uz, height * length, b + q * uz + bend * ux)
      dir.push(-uz * 0.59, 0.807, ux * 0.59)
      uv.push(seed, Math.max(0, height))
    }
    const k = pos.length / 3
    vertex(-0.26, -1)
    vertex(-0.26, 1)
    vertex(0.59, -1)
    vertex(0.59, 1)
    vertex(1, 0)
    indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3, k + 2, k + 4, k + 3)
    if (ear) {
      const t = pos.length / 3
      vertex(0.76, 0)
      vertex(0.86, 1, 0.023)
      vertex(0.86, -1, 0.023)
      vertex(1.038, 0)
      indices.push(t, t + 1, t + 2, t + 2, t + 1, t + 3)
    }
  }
  const cards: number[] = new Array((pos.length / 3) * 2).fill(-1)
  for (let i = 0; i < (compact ? 10 : 19); i++) {
    const angle = rng() * Math.PI * 2,
      dx = Math.cos(angle),
      dz = Math.sin(angle)
    const cx = (rng() - 0.5) * 1.535,
      cz = (rng() - 0.5) * 1.535
    const width = 0.55 + rng() * 0.29,
      h = 0.62 + rng() * 0.41,
      t = i % 8
    const seed = 0.06 + 0.79 * rng()
    for (let l = 0; l < 3; l++) {
      const k = pos.length / 3,
        r = l * 0.5
      for (let j = 0; j < 2; j++) {
        const s = (j - 0.5) * width,
          bend = r * r * 0.098
        pos.push(cx + s * dx + dz * bend, (r - 0.095) * h, cz + s * dz - dx * bend)
        dir.push(dz * 0.39, 0.92, -dx * 0.39)
        uv.push(seed, r)
        cards.push(((t % 4) + j) * 0.25, (Math.floor(t / 4) + 1 - r) * 0.5)
      }
      if (l) indices.push(k - 2, k, k - 1, k - 1, k, k + 1)
    }
  }
  g.setAttribute('card', new T.Float32BufferAttribute(cards, 2))
  g.setIndex(indices)
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(dir, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.instanceCount = 0
  return g
}

function grass() {
  const mat = new T.MeshStandardMaterial({ roughness: 0.97, side: T.DoubleSide })
  const coverage = new T.Uniform(tufts())
  mat.userData.variant = 'grass-blades'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.breeze = wind
    shader.uniforms.gustPhase = gustPhase
    shader.uniforms.reach = reach
    shader.uniforms.tufts = coverage
    shader.vertexShader =
      `
      attribute vec4 meadowOrigin,meadowNormal;
      attribute vec3 meadowTint;
      attribute vec2 card;
      varying vec2 cardUv;
      varying vec3 bladeTone;
      uniform float breeze,reach,gustPhase;
    ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      vec4 centre=meadowOrigin;
      cardUv=card;
      vec3 anchor=(modelMatrix*vec4(centre.xyz,1.)).xyz;
      float angle=meadowNormal.z;
      mat2 rot=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
      float patchScale=meadowNormal.w;
      vec2 stem=rot*position.xz*patchScale;
      float cutoff=mix(min(27.,reach*.56),reach,smoothstep(.48,.82,patchScale));
      float tall=centre.w*(1.-smoothstep(cutoff*.7,cutoff,length(anchor-cameraPosition)));
      float gust=sin(dot(anchor.xz,vec2(.208,.87))+gustPhase+breeze*1.83+uv.x*.27)
        +.42*sin(breeze*3.3-angle*1.58+uv.x*3.2);
      vec3 transformed=centre.xyz;
      transformed.y+=dot(stem,meadowNormal.xy)+tall*position.y-.029;
      transformed.xz+=stem+vec2(.132,.052)*tall*gust*uv.y*uv.y;
      float yellow=step(.904,uv.x)*smoothstep(.71,.99,uv.y);
      bladeTone=mix(meadowTint,vec3(.326,.24,.103),yellow);
      bladeTone*=(.34+.94*uv.y)*(.79+.52*uv.x);
    `,
      )
    shader.fragmentShader =
      'varying vec3 bladeTone; varying vec2 cardUv; uniform sampler2D tufts;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        diffuseColor.rgb*=bladeTone;
        if(cardUv.x>=0.){
          float mask=texture2D(tufts,cardUv).r;
          if(mask<.32)discard;
          diffuseColor.rgb*=1.48-.64*mask;
        }
      `,
        )
        .replace(
          '#include <normal_fragment_begin>',
          `
        #include <normal_fragment_begin>
        normal*=faceDirection;
      `,
        )
        .replace(
          '#include <opaque_fragment>',
          `
        float wrap=pow(max(0.,dot(normalize(vViewPosition),-directionalLights[0].direction)),3.);
        outgoingLight+=bladeTone*directionalLights[0].color*(.019+wrap*.078);
        #include <opaque_fragment>
      `,
        )
  }
  return mat
}

const disk: { dx: number; dz: number; d: number }[] = []
for (let i = -30; i <= 30; i++)
  for (let j = -30; j <= 30; j++) {
    const d = spacing * Math.hypot(i, j)
    if (d <= 51) disk.push({ dx: i, dz: j, d })
  }
disk.sort((a, b) => a.d - b.d)

export class Meadow extends T.Mesh<T.InstancedBufferGeometry, T.MeshStandardMaterial> {
  private origin = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  private slopes = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  private tints = new T.InstancedBufferAttribute(new Uint8Array(capacity * 3), 3, true)
  private eye = new T.Vector3(1e7, 1e7, 1e7)
  private bearing = new T.Vector3()
  private dir = new T.Vector3()
  private sphere = new T.Sphere(new T.Vector3(), 3.1)
  private frustum = new T.Frustum()
  private clip = new T.Matrix4()
  private colour = new T.Color()
  private previous?: Ground
  private lens = 0
  constructor() {
    super(blades(), grass())
    this.frustumCulled = false
    this.receiveShadow = true
    this.geometry.setAttribute('meadowOrigin', this.origin.setUsage(T.DynamicDrawUsage))
    this.geometry.setAttribute('meadowNormal', this.slopes.setUsage(T.DynamicDrawUsage))
    this.geometry.setAttribute('meadowTint', this.tints.setUsage(T.DynamicDrawUsage))
  }
  roadside = 0
  private border(ground: Ground, m: number, shift: T.Vector3, limit: number) {
    const route = ground.route
    if (m < 340 || m > route.total - 30) return 0
    let count = 0
    const tight = compact || limit <= 410
    const step = tight ? 0.91 : 0.645,
      n = tight ? 22 : 45
    const k = Math.floor(m / step)
    // The same instanced draw also covers the narrow strip by the tyres.
    // The blades follow the shoulder slope independently of the 4 m DEM mesh.
    for (let j = k - n; j <= k + n; j++) {
      const at = j * step
      if (at < 370 || at > route.total - 64) continue
      const link = route.link(at)
      if (link.structure || route.stations.some((p) => Math.abs(p.at - at) < 5)) continue
      const f = route.frame(at),
        p = f.p
      this.sphere.center.copy(p).add(shift)
      const half = route.half(at)
      this.sphere.radius = half + 4
      if (!this.frustum.intersectsSphere(this.sphere)) continue
      for (const side of [-1, 1]) {
        if ((side < 0 && walkingStrip(link)) || ground.connections.sideOpen(at, side, 1.28)) continue
        const r = random(Math.imul(j, 79297) ^ Math.imul(side, 17072627))
        const patch =
          0.56 + 0.19 * Math.sin(at * 0.39 + side * 4.2) + 0.21 * Math.cos(at * 0.88 - side * 8.47)
        for (let row = 0; row < (tight ? 2 : 3); row++) {
          if (count >= limit * 0.46) return count
          const d = 0.546 + 0.71 * row + (r() - 0.5) * 0.23
          const dx = (d + 0.17 + half) * side
          const x = p.x + f.right.x * dx,
            z = p.z + f.right.z * dx
          if (
            ground.plots.occupy(x, z) ||
            ground.reserved(x, z) ||
            ground.connections.occupies(x, z, 0.54) ||
            ground.buildings.near(x, z, 1.95)
          )
            continue
          const h = p.y + vergeLevel(at, side, d)
          const lateral = side * (vergeLevel(at, side, d + 0.25) - vergeLevel(at, side, d - 0.25)) * 2
          const a = x + shift.x,
            b = z + shift.z
          this.sphere.center.set(a, h + 0.16 + shift.y, b)
          this.sphere.radius = 1.27
          if (!this.frustum.intersectsSphere(this.sphere)) continue
          const size = 0.099 + (0.109 + row * 0.055) * (patch + 0.48 * r())
          this.origin.setXYZW(count, a, h + shift.y, b, size)
          this.slopes.setXYZW(
            count,
            f.right.x * lateral + f.f.x * f.f.y,
            f.right.z * lateral + f.f.z * f.f.y,
            r() * Math.PI * 2,
            0.28 + 0.113 * r(),
          )
          this.colour
            .copy(leaves)
            .lerp(straw, 0.09 + r() * 0.42)
            .multiplyScalar(0.84 + 0.7 * r())
          this.tints.setXYZ(count, this.colour.r, this.colour.g, this.colour.b)
          count++
        }
      }
    }
    return count
  }
  update(
    camera: T.PerspectiveCamera,
    ground: Ground,
    shift: T.Vector3,
    time: number,
    high: boolean,
    hidden: boolean,
    m: number,
  ) {
    this.visible = !hidden
    if (hidden) return
    wind.value = time
    gustPhase.value = -(shift.x * 0.208 + shift.z * 0.87) % (2 * Math.PI)
    const radius = high && !compact ? 49 : 32
    const eye = camera.position,
      dir = camera.getWorldDirection(this.dir),
      lens = camera.projectionMatrix.elements[0]
    if (
      this.previous === ground &&
      this.eye.distanceToSquared(eye) < 1.68 &&
      dir.dot(this.bearing) > 0.998 &&
      this.lens === lens &&
      reach.value === radius
    )
      return
    this.lens = lens
    this.eye.copy(eye)
    this.bearing.copy(dir)
    this.previous = ground
    reach.value = radius
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const ix = Math.round((eye.x - shift.x) / spacing),
      iz = Math.round((eye.z - shift.z) / spacing)
    const atlas = ground.route.atlas,
      limit = high ? capacity : Math.min(capacity, 410)
    let count = (this.roadside = this.border(ground, m, shift, limit))
    this.sphere.radius = 3.1
    for (const { dx, dz, d } of disk) {
      if (d > radius + 1 || count >= limit) break
      const i = ix + dx,
        j = iz + dz,
        x = i * spacing,
        z = j * spacing
      const a = x + shift.x,
        b = z + shift.z
      if ((a - eye.x) * dir.x + (b - eye.z) * dir.z < -5) continue
      const y = ground.onMesh(x, z)
      this.sphere.center.set(a, y + 0.41, b)
      if (!this.frustum.intersectsSphere(this.sphere)) continue
      const kind = atlas.cover(x, z),
        crop = ground.farms.at(x, z)
      if (
        crop === 4 ||
        ground.buildings.near(x, z, 2.8) ||
        (!crop &&
          (kind === Cover.Road || kind === Cover.Water || kind === Cover.Building || kind === Cover.Urban))
      )
        continue
      const near = ground.near(x, z)
      if (
        near.distance < 6.13 ||
        (!crop && ground.plots.occupy(x, z)) ||
        ground.reserved(x, z) ||
        ground.connections.occupies(x, z, 1.14)
      )
        continue
      if (near.closest) {
        const m = near.closest.station
        if ((m < 347 && near.distance < 27) || (m > ground.route.total - 64 && near.distance < 14)) continue
        if (near.distance < ground.route.half(m) + 3.44) continue
      }
      const bank = atlas.sample(x, z).bank
      if (bank < 2) continue
      const sx = ground.onMesh(x + 0.5, z) - ground.onMesh(x - 0.5, z)
      const sz = ground.onMesh(x, z + 0.5) - ground.onMesh(x, z - 0.5)
      if (sx * sx + sz * sz > 0.82) continue
      const r = random(Math.imul(i, 73856093) ^ Math.imul(j, 19349663))
      const slope = Math.sin(0.33 * x + 0.047 * z) + 0.72 * Math.sin(0.27 * z - 0.19 * x)
      const patch = clamp(0.47 + 0.17 * slope + 0.38 * (r() - 0.47))
      const meadow = !!crop || kind === Cover.Field,
        wet = !crop && bank < 10
      const shade = kind === Cover.Wood
      if (!meadow && !wet && patch < 0.17) continue
      const h =
        crop === 1
          ? 0.72
          : crop === 2
            ? 0.42
            : crop === 3
              ? 0.183
              : wet
                ? 0.64
                : meadow
                  ? 0.52
                  : shade
                    ? 0.31
                    : kind === Cover.Park
                      ? 0.19
                      : 0.32
      const tint = this.colour
        .copy(
          crop === 1
            ? patch < 0.4
              ? growing
              : grain
            : crop >= 2
              ? produce
              : wet
                ? river
                : meadow
                  ? field
                  : shade
                    ? forest
                    : kind === Cover.Park
                      ? park
                      : leaves,
        )
        .lerp(straw, patch * (crop ? 0.16 : meadow ? 0.51 : 0.29))
        .multiplyScalar(0.69 + 0.49 * r())
      this.origin.setXYZW(count, a, y, b, h * (0.49 + patch))
      this.slopes.setXYZW(count, sx, sz, meadow ? 0.38 : r() * Math.PI * 2, 1)
      this.tints.setXYZ(count, tint.r, tint.g, tint.b)
      count++
    }
    this.geometry.instanceCount = count
    this.origin.needsUpdate = this.slopes.needsUpdate = this.tints.needsUpdate = true
  }
}
