import { canalGrowth } from './canal-slope'
import { clearAraSlope } from './ara-levels'
import { clearBank } from './roadside'
import { orchards } from './orchard'
import { vergeCrown } from './crown-clearance'
import { plantClock, leafLight } from './foliage'
import * as T from 'three'
import { library, type Model } from './assets'
import { v, Batch } from './geometry'
import { Cover } from './atlas'
import { Ground } from './terrain'
import { random } from './route'
import { type Daylight } from './light'
import { clearing } from './landmarks'

const types: Model[] = [
  'scots-pine1',
  'sugar-maple2',
  'plane-tree2',
  'aspen1',
  'hazel-shrub2',
  'river-reeds',
  'ginkgo-tree2',
]
const nearModel: Model[] = [
  'scots-pine2',
  'sugar-maple1',
  'plane-tree1',
  'aspen2',
  'hazel-shrub1',
  'river-reeds',
  'ginkgo-tree1',
]
// Mesh silhouettes approximate the species where the library lacks a match.
function crownStyle(kind: string): [number, number, number] {
  if (kind.startsWith('은행나무')) return [6, 1, 0.66]
  if (kind === '양버즘나무') return [2, 1.16, 0.41]
  if (kind === '느티나무' || kind === '느릅나무' || kind === '팽나무') return [2, 1.41, 0.32]
  if (kind === '향나무' || kind === '메타세쿼이아') return [0, 0.68, 0.18]
  if (kind === '소나무') return [0, 1, 0.34]
  if (kind === '회화나무') return [3, 1.42, 0.43]
  if (kind === '벚나무류' || kind === '꽃사과나무') return [2, 1.26, 0.76]
  if (kind === '이팝나무') return [3, 1.14, 0.57]
  return [1, 1, 0.66]
}
const count = types.length
// 12 bytes per distant plant. Coordinates are relative to the current
// landscape (radius 2 km); quantization error is at most 3.125 cm per axis.
// Three bits select the canopy. Five bits hold 0 or a 16–46 m LOD boundary.
const treeData = `
  attribute vec4 stem;
  attribute vec4 crown;
  uniform vec3 eyePoint;
`
const unpackTree = `
  vec4 offset=stem*vec4(.0625,.0625,.0625,.0078125);
  float nearCode=floor(crown.x*.125);
  float nearLimit=nearCode==0.?0.:nearCode+15.;
  vec4 species=vec4(crown.x-nearCode*8.,crown.y/40.,crown.z/192.,crown.w/127.-1.);
`
// Side-lit cutouts are generated from the very same meshes as the foreground.
// The two rows hold the lit and backlit views of each canopy at this sun elevation.
export class Groves {
  private prior: T.Texture | null = null
  private cells = new WeakMap<T.Group, T.Mesh[]>()
  private origin = v()
  private bakedGain = 1
  private atlas: T.WebGLRenderTarget
  private material: T.ShaderMaterial
  private depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  private stamp: number
  constructor(
    private renderer: T.WebGLRenderer,
    private scene: T.Scene,
    private light: Daylight,
    small: boolean,
  ) {
    this.stamp = small ? 144 : 256
    this.atlas = new T.WebGLRenderTarget(count * this.stamp, 2 * this.stamp, {
      type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
      generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter,
    })
    this.material = new T.ShaderMaterial({
      uniforms: {
        cutouts: { value: this.atlas.texture },
        sunDir: light.uniforms.sunDir,
        frost: light.uniforms.snowAmount,
        mist: { value: (scene.fog as T.FogExp2).color },
        haze: light.uniforms.airDensity,
        tone: { value: 1 },
        scroll: { value: 0 },
        eyePoint: { value: v() },
      },
      vertexShader: `
        ${treeData}
        varying vec2 tex;
        varying vec4 tint;
        varying float lightSide;
        varying float dist;
        uniform vec3 sunDir;
        uniform float scroll;
        void main(){
          ${unpackTree}
          vec3 a=(modelMatrix*vec4(offset.xyz,1.)).xyz;
          if(nearLimit>0.&&distance(eyePoint,a)<nearLimit){gl_Position=vec4(3.,3.,3.,1.);return;}
          vec3 eye=cameraPosition-a;
          dist=length(eye);
          vec3 f=normalize(vec3(eye.x,0.,eye.z));
          vec3 across=vec3(f.z,0.,-f.x);
          float sway=sin(scroll+dot(a.xz,vec2(.77,.19)))*.005*uv.y*uv.y;
          vec3 delta=offset.w*(across*(position.x*species.y+sway)+vec3(0.,position.y,0.));
          tex=vec2((mix(uv.x,1.-uv.x,step(0.,species.w))+species.x)/${count.toFixed(1)},uv.y*.498+.001);
          tint=vec4(mix(vec3(.81,1.,.91),vec3(1.06,.99,.77),abs(species.w))*species.z,uv.y);
          lightSide=dot(f,normalize(vec3(sunDir.x,0.,sunDir.z)))*.5+.5;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(offset.xyz+delta,1.);
        }`,
      fragmentShader: `
        varying vec2 tex;
        varying vec4 tint;
        varying float lightSide;
        varying float dist;
        uniform sampler2D cutouts;
        uniform vec3 mist;
        uniform float haze,frost,tone;
        void main(){
          vec4 a=texture2D(cutouts,tex);
          vec4 b=texture2D(cutouts,tex+vec2(0.,.5));
          vec4 sampleCol=mix(a,b,lightSide);
          if(sampleCol.a<.235)discard;
          vec3 c=sampleCol.rgb/max(sampleCol.a,.45);
          c*=tone*tint.rgb*(.51+.52*tint.w);
          c=mix(c,vec3(.43,.51,.57),frost*min(.58,c.g*2.2));
          float extinction=1.-exp(-haze*max(0.,dist-9.));
          gl_FragColor=vec4(mix(c,mist,extinction),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    // WebGLShadowMap inherits the side from the visible material. Keep
    // the front of the single-sided card visible from the light.
    this.material.shadowSide = T.DoubleSide
    // Face an alpha cutout toward the sun for the shadow pass. The near
    // model and its distant replacement use the same viewer distance.
    // Share the colour atlas and the instanced position buffer.
    const uniforms = this.material.uniforms
    this.depth.onBeforeCompile = (shader) => {
      for (const k of ['eyePoint', 'cutouts', 'sunDir']) shader.uniforms[k] = uniforms[k]
      shader.vertexShader =
        `
        ${treeData}
        uniform vec3 sunDir;
        varying vec2 leafUV;
      ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        ${unpackTree}
        vec3 anchor=(modelMatrix*vec4(offset.xyz,1.)).xyz;
        float d=distance(eyePoint,anchor);
        if(d<nearLimit||d>174.){gl_Position=vec4(3.,3.,3.,1.);return;}
        vec2 dir=normalize(sunDir.xz);
        vec3 across=vec3(dir.y,0.,-dir.x);
        vec3 transformed=offset.xyz+offset.w*(across*position.x*species.y+vec3(0.,position.y,0.));
        leafUV=vec2((mix(uv.x,1.-uv.x,step(0.,species.w))+species.x)/${count.toFixed(1)},uv.y*.498+.001);
      `,
        )
      shader.fragmentShader =
        'uniform sampler2D cutouts;varying vec2 leafUV;\n' +
        shader.fragmentShader.replace(
          '#include <alphatest_fragment>',
          `
        if(texture2D(cutouts,leafUV).a<.42)discard;
      `,
        )
    }
    this.depth.customProgramCacheKey = () => 'canopy-depth'
  }

  look(eye: T.Vector3, group: T.Group, origin: T.Vector3) {
    this.material.uniforms.eyePoint.value.copy(eye)
    this.material.uniforms.tone.value = this.scene.environmentIntensity / this.bakedGain
    const objects = this.cells.get(group)
    if (!objects) return
    const cutoff = 9 + 5.3 / this.material.uniforms.haze.value
    this.origin.copy(eye).sub(origin).sub(group.position)
    for (const mesh of objects) {
      const b = mesh.geometry.boundingSphere!
      mesh.visible = cutoff > 2900 || b.center.distanceToSquared(this.origin) < (b.radius + cutoff) ** 2
    }
  }
  update(seconds: number) {
    plantClock.value = seconds
    this.material.uniforms.scroll.value = seconds * 1.35
    if (this.prior !== this.scene.environment) this.bake(false)
  }
  // Queue the offscreen leaf shaders together with the main scene on the
  // first frame. Never retain render state or a render target across await.
  precompile() {
    return this.bake(true)
  }
  private bake(asynchronous: boolean) {
    this.bakedGain = Math.max(0.01, this.scene.environmentIntensity)
    this.prior = this.scene.environment
    const renderer = this.renderer,
      s = new T.Scene(),
      target = this.atlas
    const camera = new T.OrthographicCamera(-0.5, 0.5, 0.5, -0.5, 0.1, 15)
    camera.position.z = 4
    const u = this.light.uniforms,
      sun = u.sunDir.value as T.Vector3
    const direct = new T.DirectionalLight(u.sunlight.value, 1)
    s.environment = this.scene.environment
    s.environmentIntensity = this.scene.environmentIntensity * 1.48
    s.add(direct)
    const plants: T.Object3D[] = []
    // Retain the capture variants until the entire atlas has been painted.
    // Disposing the last bark/leaf material after every species otherwise
    // evicts the program that the very next species needs.
    const copies = new Map<T.Material, T.Material>()
    for (let k = 0; k < count; k++) {
      const asset = library[types[k]],
        obj = asset.scene.clone()
      const scale = 0.966 / Math.max(asset.size.x, asset.size.y)
      const stretch = v(scale, 0.966 / asset.size.y, scale)
      obj.scale.multiply(stretch)
      const center = asset.min.clone().addScaledVector(asset.size, 0.5)
      obj.position.copy(center).multiply(stretch).negate()
      // Isolate the capture's materials from the main camera's cascade defines.
      obj.traverse((o) => {
        if (o instanceof T.Mesh) {
          const copy = (m: T.Material) => {
            if (!copies.has(m)) {
              const c = m.clone()
              if (c instanceof T.MeshStandardMaterial) Object.assign(c, { defines: { STANDARD: '' } })
              if (m.userData.leaves) {
                c.onBeforeCompile = leafLight
                c.customProgramCacheKey = () => 'canopy-leaves'
              }
              copies.set(m, c)
            }
            return copies.get(m)!
          }
          o.material = Array.isArray(o.material) ? o.material.map(copy) : copy(o.material)
        }
      })
      plants.push(obj)
    }
    const draw = () => {
      const old = renderer.getRenderTarget(),
        col = renderer.getClearColor(new T.Color()),
        alpha = renderer.getClearAlpha()
      const shadows = renderer.shadowMap.enabled
      try {
        renderer.shadowMap.enabled = false
        renderer.setClearColor(0x000000, 0)
        target.scissorTest = false
        renderer.setRenderTarget(target)
        renderer.clear()
        target.scissorTest = true
        for (const [k, obj] of plants.entries()) {
          s.add(obj)
          for (let j = 0; j < 2; j++) {
            direct.position.set(-0.54, sun.y, 0.84 * (j * 2 - 1) * Math.sqrt(1 - sun.y * sun.y))
            target.viewport.set(k * this.stamp, j * this.stamp, this.stamp, this.stamp)
            target.scissor.copy(target.viewport)
            renderer.setRenderTarget(target)
            renderer.render(s, camera)
          }
          s.remove(obj)
        }
      } finally {
        for (const mat of copies.values()) mat.dispose()
        renderer.setRenderTarget(old)
        renderer.setClearColor(col, alpha)
        renderer.shadowMap.enabled = shadows
      }
    }
    if (!asynchronous) return draw()
    const old = renderer.getRenderTarget(),
      shadows = renderer.shadowMap.enabled
    try {
      const sprites = new T.Group()
      sprites.add(...plants)
      renderer.shadowMap.enabled = false
      renderer.setRenderTarget(target)
      return renderer.compileAsync(sprites, camera, s).then(draw)
    } finally {
      renderer.setRenderTarget(old)
      renderer.shadowMap.enabled = shadows
    }
  }
  *plant(parent: T.Group, b: Batch, ground: Ground, high: boolean) {
    const { x: ox, y: oy, z: oz } = parent.position
    const { atlas } = ground.route
    const cells = new Map<number, { positions: number[]; variation: number[]; bounds: T.Box3 }>()
    const place = (
      x: number,
      y: number,
      z: number,
      key: number,
      height: number,
      width: number,
      colour: number,
      tint: number,
      nearLimit = 0,
    ) => {
      // Keep nearby trees in smaller cells. A single full forest bounds test
      // would submit the entire valley to both reflected cameras.
      ground.shade.mark(x - ox, z - oz, height, width, key !== 4 && key !== 5)
      const close = Math.abs(x - ox) < 450 && Math.abs(z - oz) < 450
      const cell = close ? 225 : 660
      const id = (close ? 1000000 : 0) + Math.floor((x - ox) / cell) * 256 + Math.floor((z - oz) / cell)
      let group = cells.get(id)
      if (!group) {
        group = { positions: [], variation: [], bounds: new T.Box3() }
        cells.set(id, group)
      }
      if ((nearLimit && (nearLimit < 16 || nearLimit > 46)) || key >= 8)
        throw Error('Tree LOD outside the packed range')
      group.positions.push(
        Math.round((x - ox) * 16),
        Math.round((y - oy) * 16),
        Math.round((z - oz) * 16),
        Math.round(height * 128),
      )
      group.variation.push(
        key + (nearLimit ? nearLimit - 15 : 0) * 8,
        Math.min(255, Math.round(width * 40)),
        Math.round(colour * 192),
        Math.round(127 + 127 * tint),
      )
      const r = height * width * 0.54
      group.bounds.expandByPoint(v(x - ox - r, y - oy, z - oz - r))
      group.bounds.expandByPoint(v(x - ox + r, y - oy + height, z - oz + r))
    }
    const mountain = ground.route.section(ground.centre) === 3
    const ara = ground.centre < 2400
    const detailRange = high ? 42 : 26
    // Use individual local maxima only near the route. Farther away, sample
    // the fraction and height of canopy in the 16 m cells of the same product.
    // A max is a likely crown, not evidence for a particular species.
    const route = ground.route
    const occupied = new Set<number>()
    const spot = (x: number, z: number) => Math.floor(x / 5) * 131072 + Math.floor(z / 5)
    // Municipal trunk positions have priority over modelled crown centres.
    // Never shift a known tree off a carriageway to make the sources agree.
    for (const tile of atlas.local) {
      if (
        !tile.treeSurvey ||
        tile.x > ox + 375 ||
        tile.x + 4096 < ox - 375 ||
        tile.z > oz + 375 ||
        tile.z + 4096 < oz - 375
      )
        continue
      let n = 0
      for (const { x, z, height: h, kind } of tile.treeSurvey.near(ox, oz, 375)) {
        if (++n % 42 === 0) yield
        const info = ground.near(x, z),
          cp = info.closest
        if (
          cp &&
          (info.distance < route.half(cp.station) + Math.max(1.31, h * 0.25) ||
            (cp.span && info.distance < 8.5))
        )
          continue
        if (
          ground.plots.occupy(x, z) ||
          ground.reserved(x, z, 2.42) ||
          ground.connections.occupies(x, z, 0.47)
        )
          continue
        if (ground.buildings.near(x, z, Math.min(4.4, h * 0.33)) || atlas.sample(x, z).bank < 0.6) continue
        const y = ground.upper(x, z) - 0.12
        if (
          ground.clipsDeck(x, y, z, h, 1.1) ||
          ground.insideBore(x, y, z, h * 0.56) ||
          ground.beneath(x, y, z, h, Math.min(2.1, h * 0.185))
        )
          continue
        ground.planted.add(x, z)
        const [id, width, hue] = crownStyle(kind)
        const r = random(Math.imul(Math.round(x * 10), 1877003) ^ Math.imul(Math.round(z * 10), 634361))
        const shade = 0.78 + 0.235 * r(),
          original = width * (0.92 + r() * 0.16)
        const { width: spread, branch } =
          cp && id !== 0
            ? vergeCrown(h, original, info.distance - route.half(cp.station), cp.y - y)
            : { width: original, branch: 0 }
        const limit = high ? 46 : 28
        const close = (x - ox) ** 2 + (z - oz) ** 2 < (194 + limit) ** 2 && info.distance < limit + 6
        if (close)
          b.model(
            nearModel[id],
            v(x - ox, y - oy, z - oz),
            h,
            r() * 6.28,
            new T.Color(0xe4eace).multiplyScalar(shade),
            true,
            spread,
            r() * 0.045 - 0.0225,
            limit,
            branch,
          )
        place(x, y, z, id, h, spread, shade, (r() < 0.5 ? -1 : 1) * hue, close ? limit : 0)
      }
    }
    const neighbours = Array.from(atlas.local).flatMap((tile) =>
      tile.features.filter(
        ([name, x, z]) => name === 'tree' && Math.abs(x - ox) < 425 && Math.abs(z - oz) < 425,
      ),
    )
    for (const tile of atlas.local) {
      if (
        !tile.crowns ||
        tile.x > ox + 430 ||
        tile.x + 4096 < ox - 430 ||
        tile.z > oz + 430 ||
        tile.z + 4096 < oz - 430
      )
        continue
      let n = 0
      for (const packed of tile.crowns) {
        if (++n % 90 === 0) yield
        const x = tile.x + (packed & 4095),
          z = tile.z + ((packed >>> 12) & 4095)
        const d2 = (x - ox) ** 2 + (z - oz) ** 2
        if (d2 > 396 ** 2 || (ara && ground.centre < 540 && d2 < 322 ** 2)) continue
        const info = ground.near(x, z)
        const cp = info.closest
        if (!cp || info.distance > 80 || cp.station < 320 || info.distance < route.half(cp.station) + 1.94)
          continue
        if (
          ground.plots.occupy(x, z) ||
          ground.reserved(x, z, 3.55) ||
          ground.connections.occupies(x, z, 1.42) ||
          (cp.span && info.distance < 10) ||
          clearing(cp.station, (x - cp.x) * cp.rx + (z - cp.z) * cp.rz)
        )
          continue
        if (route.stations.some((st) => Math.abs(st.at - cp.station) < 6 && info.distance < 11)) continue
        if (ground.farms.at(x, z) >= 3) continue
        if (ground.planted.near(x, z, 4.6) || neighbours.some(([, a, b]) => (x - a) ** 2 + (z - b) ** 2 < 16))
          continue
        const q = atlas.sample(x, z)
        if (
          ground.buildings.near(x, z, Math.min(4.8, ((packed >>> 24) & 31) * 0.33)) ||
          q.bank < 1.38 ||
          q.cover === Cover.Water ||
          q.cover === Cover.Building ||
          (q.cover === Cover.Road && info.distance < 9)
        )
          continue
        occupied.add(spot(x, z))
        const h = (packed >>> 24) & 31,
          crown = packed >>> 29
        const r = random(Math.imul(x, 1877003) ^ Math.imul(z, 634361))
        const id = h < 5 && crown < 3 ? 4 : r() < 0.24 ? 0 : r() < 0.48 ? 1 : r() < 0.49 ? 2 : 3
        const originalWidth = Math.min(1.31, 0.69 + crown * 0.082)
        const tint = 0.68 + 0.37 * r()
        const y = ground.upper(x, z) - 0.18 - Math.min(h * 0.027, 0.35)
        if (
          ground.clipsDeck(x, y, z, h, originalWidth) ||
          ground.insideBore(x, y, z, h * originalWidth * 0.62) ||
          ground.beneath(x, y, z, h, Math.min(4.5, h * 0.32))
        )
          continue
        const { width, branch } =
          id >= 1 && id <= 3
            ? vergeCrown(h, originalWidth, info.distance - route.half(cp.station), cp.y - y)
            : { width: originalWidth, branch: 0 }
        const canApproach = d2 < (192 + detailRange) ** 2 && info.distance < detailRange + 4
        if (canApproach) {
          const type = nearModel[id]
          b.model(
            type,
            v(x - ox, y - oy, z - oz),
            h,
            r() * 6.28,
            new T.Color(0xe1e8c5).multiplyScalar(tint),
            true,
            width,
            r() * 0.115 - 0.057,
            detailRange,
            branch,
          )
        }
        place(x, y, z, id, h, width, tint, r() * 2 - 1, canApproach ? detailRange : 0)
      }
    }
    if (ground.centre > 9000 && ground.centre < 11500) yield* canalGrowth(ground, place)
    yield* orchards(ground, b, high, place)
    const pitch = high ? 5.95 : 7.55
    for (const [inner, outer, grid] of [
      [0, 200, pitch],
      [200, 570, pitch * 1.58],
      [570, 1250, pitch * 2.5],
      [1250, 2000, pitch * 4],
    ]) {
      for (let i = Math.floor((ox - outer) / grid); i < (ox + outer) / grid; i++) {
        if (i % 11 === 0) yield
        for (let j = Math.floor((oz - outer) / grid); j < (oz + outer) / grid; j++) {
          const seed = (Math.imul(i, 1900817) ^ Math.imul(j, 3299209)) >>> 0
          const r = random(seed)
          const x = (i + 0.09 + r() * 0.82) * grid,
            z = (j + 0.09 + r() * 0.82) * grid
          const dist = (x - ox) ** 2 + (z - oz) ** 2
          if (dist < inner * inner || dist >= outer * outer) continue
          const kind = atlas.cover(x, z)
          if (
            clearAraSlope(x, z) ||
            ground.farms.at(x, z) ||
            ground.buildings.near(x, z, 3.8) ||
            kind === Cover.Water ||
            kind === Cover.Field ||
            kind === Cover.Road ||
            kind === Cover.Building
          )
            continue
          const woody = kind === Cover.Wood
          const cover = atlas.treeCover(x, z)
          const fill = cover < 0 ? 0 : (cover >>> 5) / 7
          const density =
            cover > 0
              ? Math.min(0.98, (woody ? 0.19 : 0.033) + fill * (woody ? 0.97 : 0.81))
              : cover === 0
                ? woody
                  ? 0.32
                  : ara
                    ? 0.145
                    : mountain
                      ? 0.07
                      : kind === Cover.Park
                        ? 0.052
                        : 0.013
                : woody
                  ? 0.97
                  : mountain
                    ? 0.49
                    : ara
                      ? 0.19
                      : kind === Cover.Park
                        ? 0.12
                        : 0.055
          if (r() > density) continue
          const q = ground.point(x, z)
          if (
            ground.plots.occupy(x, z) ||
            ground.reserved(x, z, 3.55) ||
            ground.connections.occupies(x, z, 1.3) ||
            q.bank < 2 ||
            q.distance < (woody ? 7.2 : 9.1) ||
            occupied.has(spot(x, z)) ||
            (dist < 380 ** 2 && ground.planted.near(x, z, 4.5))
          )
            continue
          const cp = ground.near(x, z).closest
          if (cp) {
            const cross = (x - cp.x) * cp.rx + (z - cp.z) * cp.rz
            if (
              clearing(cp.station, cross) ||
              (Math.abs(cross) < 25 && clearBank(cp.station, Math.sign(cross)))
            )
              continue
          }
          if (ara && ground.centre < 494 && q.distance < 20) continue
          const id = r() < 0.19 ? 0 : r() < 0.49 ? 1 : r() < 0.61 ? 2 : 3
          const h =
            cover > 0
              ? (cover & 31) * (0.87 + r() * 0.32) + (woody ? 2.24 : 1.07)
              : (woody || mountain ? 8.5 : 5.7) + r() * 6.3
          const tall = Math.max(4.5, h) + Math.max(0, grid - 6) * 0.32
          const width = (0.87 + r() * 0.42) * Math.max(1, grid / 11) * (tall < 9 && woody ? 1.29 : 1)
          const shade = (0.55 + r() * 0.58) * (woody ? 0.97 : 1)
          const baseY =
            (dist < 301 ** 2 ? ground.upper(x, z) : ground.upper(x, z, q.y)) - Math.min(2.2, tall * 0.074)
          if (q.distance < 48 && ground.clipsDeck(x, baseY, z, tall, width)) continue
          if (
            (dist < 460 ** 2 && ground.insideBore(x, baseY, z, tall * width * 0.63)) ||
            (dist < 373 ** 2 && ground.beneath(x, baseY, z, tall, Math.min(5, tall * 0.34)))
          )
            continue
          const limit = high ? 33 : 21
          const canApproach = dist < (160 + limit) ** 2 && q.distance < limit + 3
          if (canApproach) {
            const id3d = nearModel[id]
            const p = v(x - ox, baseY - oy, z - oz)
            b.model(
              id3d,
              p,
              tall,
              r() * 6.28,
              new T.Color(0xdde6be).multiplyScalar(shade),
              true,
              width,
              r() * 0.13 - 0.065,
              limit,
            )
          }
          place(x, baseY, z, id, tall, width, shade, r() * 2 - 1, canApproach ? limit : 0)
          if (woody && grid < 14) {
            const dx = x + r() * 3.8 - 1.9,
              dz = z + r() * 3.8 - 1.9
            const bush = 1.09 + r() * 2.11 + Math.min(1.68, grid * 0.14)
            if (ground.farms.at(dx, dz) || ground.buildings.near(dx, dz, 2.31) || ground.plots.occupy(dx, dz))
              continue
            const py = ground.upper(dx, dz) - 0.31
            if (ground.insideBore(dx, py, dz, bush)) continue
            if (canApproach && q.distance < 21) {
              b.model(
                'hazel-shrub1',
                v(dx - ox, py - oy, dz - oz),
                bush,
                r() * 6.28,
                0xb8bb89,
                false,
                1.38,
                0,
                20,
              )
            }
            place(
              dx,
              py,
              dz,
              4,
              bush,
              1.46,
              shade * 0.83,
              r() * 2 - 1,
              canApproach && q.distance < 21 ? 20 : 0,
            )
          }
        }
      }
    }
    // Reed fringes and riparian undergrowth along actual mapped banks.
    const step = high ? 2.6 : 4.1
    for (let i = Math.floor((ox - 205) / step); i < (ox + 205) / step; i++) {
      if (i % 9 === 0) yield
      for (let j = Math.floor((oz - 205) / step); j < (oz + 205) / step; j++) {
        const r = random(Math.imul(592253, i) ^ Math.imul(175307, j))
        const x = (i + r()) * step,
          z = (j + r()) * step
        const info = atlas.sample(x, z)
        if (
          ground.buildings.near(x, z, 1.8) ||
          info.bank < -0.4 ||
          info.bank > 9 ||
          info.cover === Cover.Road
        )
          continue
        const q = ground.point(x, z)
        if (
          ground.plots.occupy(x, z) ||
          ground.reserved(x, z, 3.55) ||
          ground.connections.occupies(x, z, 0.9) ||
          q.distance < 6 ||
          q.bank < -0.4 ||
          (ara && q.distance < 26)
        )
          continue
        // Coherent clusters, sparser on dry banks. Keep open gravel and
        // the occasional low tuft between pockets of tall reed.
        const flow =
          0.5 +
          0.24 * Math.sin(x * 0.079 + z * 0.12) +
          0.2 * Math.cos(z * 0.25 - x * 0.13) +
          0.12 * Math.sin(x * 0.56 + z * 0.17)
        if (r() > 0.11 + flow * 0.78) {
          // Small isolated pockets of washed stone. Only the near bank
          // needs meshes as the terrain material covers the distant beach.
          const reach = high ? 68 : 42
          if (
            q.bank > 4.2 ||
            q.distance > reach + 4 ||
            r() > 0.43 ||
            Math.abs(x - ox) > 184 + reach ||
            Math.abs(z - oz) > 184 + reach
          )
            continue
          const n = 1 + Math.floor(3 * r())
          for (let k = 0; k < n; k++) {
            const rx = x + (r() - 0.5) * 1.7,
              rz = z + (r() - 0.5) * 1.7
            const stone = 0.14 + r() ** 1.6 * 0.48
            const y = ground.upper(rx, rz) - 0.32 * stone
            if (y < q.level - stone * 0.75 || ground.reserved(rx, rz, 1.42)) continue
            const tint = new T.Color(0xa19887).multiplyScalar(0.53 + 0.57 * r())
            b.model(
              k === 0 && r() > 0.55 ? 'mossy-rocks2' : 'granite-river-boulder2',
              v(rx - ox, y - oy, rz - oz),
              stone,
              r() * 6.28,
              tint,
              stone > 0.33,
              0.73 + 0.38 * r(),
              0.18 * (r() - 0.5),
              reach,
            )
          }
          continue
        }
        const reed = q.bank < 3.9 && r() > 0.22
        const height = reed ? 0.76 + flow * 0.81 + r() * 0.6 : 0.53 + flow * 0.7 + r() * 0.64
        const width = reed ? 1.15 + r() * 0.76 : 1.04 + r() * 0.63
        const root = ground.upper(x, z) - 0.18
        if (ground.clipsDeck(x, root, z, height, width) || ground.insideBore(x, root, z, height * width))
          continue
        const limit = high ? 24 : 16
        const near = (x - ox) ** 2 + (z - oz) ** 2 < (165 + limit) ** 2 && q.distance < limit + 4
        const tint = (reed ? 0.92 : 0.71) + r() * 0.26
        if (near)
          b.model(
            reed ? 'river-reeds' : 'hazel-shrub2',
            v(x - ox, root - oy, z - oz),
            height,
            r() * 6.28,
            new T.Color(reed ? 0xfdf8d9 : 0xcde1b6).multiplyScalar(tint),
            true,
            width,
            0,
            limit,
          )
        place(x, root, z, reed ? 5 : 4, height, width, tint, r() * 2 - 1, near ? limit : 0)
      }
    }
    const foliage: T.Mesh[] = []
    this.cells.set(parent, foliage)
    for (const { positions, variation, bounds } of cells.values()) {
      const geo = new T.InstancedBufferGeometry()
      geo.setAttribute(
        'position',
        new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
      )
      geo.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
      geo.setAttribute('stem', new T.InstancedBufferAttribute(new Int16Array(positions), 4))
      geo.setAttribute('crown', new T.InstancedBufferAttribute(new Uint8Array(variation), 4))
      geo.setIndex([0, 1, 2, 0, 2, 3])
      geo.instanceCount = positions.length / 4
      const mesh = new T.Mesh(geo, this.material)
      mesh.castShadow = bounds.distanceToPoint(v(0, 0, 0)) < 344
      mesh.customDepthMaterial = this.depth
      geo.boundingSphere = bounds.getBoundingSphere(new T.Sphere())
      foliage.push(mesh)
      parent.add(mesh)
    }
  }
}
