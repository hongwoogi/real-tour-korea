import { Cropland } from './cropland'
import { Basins } from './ponds'
import { tunnelHills, type TunnelHill } from './tunnel-hills'
import type { PlacedLamp } from './lamp-survey'
import { canopyLight, CanopyShade } from './canopy-shade'
import { inTtukseomPark } from './ttukseom'
import { centerGrade } from './center-grades'
import { PlantedTrees } from './street-trees'
import { NearBuildings } from './addresses'
import { terrainMesh, waterGeometry, terrainIndices, nearVertices, rings, vertices } from './ground-patches'
import { Passages } from './passages'
import { Plots } from './plots'
import { roadbeds, type RoadBed } from './roadbed'
import { DrivePaths } from './vehicles'
import { Connections } from './connections'
import * as T from 'three'
import { Route, clamp, lerp } from './route'
import { groundUniforms } from './orthophoto'
import { Cover } from './atlas'
import { surfaces, variationTexture } from './assets'

export const soil = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.96 })
soil.userData.variant = 'surveyed-ground'
soil.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, groundUniforms, canopyLight, {
    landMap: { value: surfaces.grass.map },
    brushMap: { value: surfaces.verge.map },
    turfNormal: { value: surfaces.grass.normalMap },
    lumps: { value: variationTexture },
    rockFace: { value: surfaces.cliff.map },
    rockBumps: { value: surfaces.cliff.normalMap },
    shingle: { value: surfaces.rock.map },
    shingleBump: { value: surfaces.rock.normalMap },
  })
  // Use absolute east/south metres for the satellite layer. The close-range
  // material uses repeating local coordinates to retain sub-centimetre detail.
  const varyings = 'varying vec4 biome; varying vec3 landPoint,landNormal;\n'
  shader.vertexShader =
    varyings +
    'attribute vec4 groundData;\n' +
    shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
    #include <uv_vertex>
    biome=groundData;
    landNormal=normal;
    landPoint=position+modelMatrix[3].xyz;
  `,
    )
  shader.fragmentShader =
    varyings +
    `
    uniform vec2 landCenter;
    uniform vec3 shadeArea;
    uniform sampler2D shadeMap;
    uniform sampler2D landColour,landMap,brushMap,lumps,turfNormal,rockFace,rockBumps,shingle,shingleBump;
  ` +
    shader.fragmentShader
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    vec2 u=landPoint.xz+landCenter;
    vec3 terrainN=normalize(landNormal);
    float distMetres=length(vViewPosition);
    float detail=1.-smoothstep(32.,170.,distMetres);
    float big=texture2D(lumps,u*.00013).r;
    float fine=texture2D(lumps,u*.00083).r;
    float micro=texture2D(lumps,u*.0029).r;
    float pct=.27*big+.45*fine+.28*micro;
    float shade=biome.y;
    vec2 turf=landPoint.xz*.171875;
    vec2 brush=mat2(.8,.6,-.6,.8)*landPoint.xz*.3125;
    vec3 g=texture2D(landMap,turf).rgb;
    vec3 a=texture2D(brushMap,brush).rgb;
    float grass=smoothstep(.34,.76,pct+.125*shade);
    vec3 combined=mix(g*vec3(6.,6.7,14.),a*vec3(7.,6.1,10.),grass*.62);
    vec4 measured=texture2D(landColour,.5+landPoint.xz/5120.);
    float presence=measured.a*biome.x*(.34+.565*smoothstep(22.,178.,distMetres));
    vec3 grain=clamp(combined,.145,1.97)*(.37+.64*pct);
    vec3 recorded=measured.rgb*mix(vec3(1.),grain,.44);
    diffuseColor.rgb=mix(diffuseColor.rgb*grain,recorded,presence);
    diffuseColor.rgb*=mix(vec3(1.005,.842,.681),vec3(.64,.981,.91),smoothstep(.267,.71,big));
    // Irregular blade shadows below the moving meadow layer. Match the
    // clumping function in meadow.ts and let the fine component fade early.
    float meadowPatch=sin(.33*u.x+.047*u.y)+.72*sin(.27*u.y-.19*u.x);
    float clumps=smoothstep(.25,.84,.53+.14*meadowPatch+.55*(pct-.5));
    diffuseColor.rgb*=1.-detail*clumps*(.17+.19*micro)*biome.x;
    // Keep the painted land class at distance. Resolve patchy dry straw,
    // darker tufts and small changes of slope at walking height. Both
    // scales repeat an integral number of times per origin shift.
    vec2 smallUv=landPoint.xz*.0234375;
    float tuft=texture2D(lumps,smallUv).r;
    float stem=texture2D(lumps,landPoint.xz*.08203125).r;
    float living=smoothstep(.01,.6,terrainN.y-.28)*(1.-smoothstep(.35,.74,biome.w));
    float coat=detail*living;
    float roots=smoothstep(.22,.84,tuft*.41+stem*.24+micro*.35);
    float damp=smoothstep(.265,.766,tuft*.24+fine*.26+micro*.31+big*.19);
    vec3 growth=mix(vec3(1.066,.88,.64),vec3(.511,.693,.608),damp);
    growth*=.62+.645*roots+.176*(stem-.5);
    diffuseColor.rgb*=mix(vec3(1.),growth,coat);
    // Ground below an observed crown gets less diffuse sky. Distinguish the
    // floor of a grove from a meadow even behind the last shadow cascade.
    diffuseColor.rgb*=mix(vec3(1.),vec3(.47,.41,.355),shade*(.84+.16*grass));
    // Official FarmMap bounds control the field mask. The long axis of
    // a minimum-area rectangle only suggests the direction of the furrows.
    vec2 local=(landPoint.xz-shadeArea.xy)*shadeArea.z;
    vec4 plot=texture2D(shadeMap,local+.5);
    float insidePlot=step(.093,plot.b)*(1.-smoothstep(.362,.498,max(abs(local.x),abs(local.y))));
    float planted=insidePlot*smoothstep(.12,.92,plot.w+.14*(fine-.5))
      *smoothstep(.018,.56,biome.x)*(1.-smoothstep(.32,.78,biome.w));
    float landUse=floor(plot.b*5.+.5);
    float seed=clamp(.5+(plot.b*5.-landUse)*1.1,.08,.92);
    float paddy=1.-smoothstep(1.17,1.8,landUse);
    float orchard=1.-smoothstep(.16,.86,abs(landUse-3.));
    float beds=smoothstep(3.24,3.86,landUse);
    float bearing=mix(biome.z,plot.g,step(.22,plot.w)*insidePlot)*3.14159265;
    vec2 rowDir=vec2(-sin(bearing),cos(bearing));
    float frequency=mix(.83,mix(.94,1.68,paddy)-orchard*.711-beds*.664,planted);
    float cycle=dot(u,rowDir)*frequency+seed*31.;
    float rowVis=1.-smoothstep(.21,.74,fwidth(cycle));
    float row=smoothstep(.032,.414,abs(fract(cycle)-.5));
    float oldCrop=step(.001,biome.z)*(1.-planted);
    diffuseColor.rgb*=1.+oldCrop*rowVis*(row-.5)*.37;
    // Colour and moisture vary between neighbouring fields. These are
    // plausible crop textures, not a classification of current vegetation.
    vec3 seedling=mix(vec3(.039,.078,.016),vec3(.17,.217,.042),seed);
    vec3 tilled=mix(vec3(.095,.046,.021),vec3(.264,.161,.071),seed);
    vec3 dry=mix(tilled,seedling,smoothstep(.28,.71,seed+.34*(fine-.5)));
    vec3 rice=mix(vec3(.066,.124,.022),vec3(.318,.263,.045),seed);
    vec3 crops=mix(dry,rice,paddy);
    crops=mix(crops,mix(vec3(.037,.047,.012),vec3(.098,.123,.029),seed),orchard);
    crops=mix(crops,mix(tilled,vec3(.163,.163,.096),.47),beds);
    float ridges=(row-.5)*rowVis*(1.-paddy*.67);
    crops*=.87+.25*smoothstep(.255,.73,pct);
    crops*=mix(vec3(.74),clamp(grain,vec3(.2),vec3(1.68)),.58)
        *(.87+.51*micro+(.62+.46*orchard)*ridges);
    crops=mix(crops,recorded,min(.35,measured.a*(.15+.24*(1.-detail))));
    diffuseColor.rgb=mix(diffuseColor.rgb,crops,planted*(1.-.5*shade));
    // Project the exposed cliff onto both upright planes. Projection weights
    // come from the surveyed slope, with irregular edges at the scree line.
    float exposure=(1.-terrainN.y)+.19*(pct-.5)+.14*biome.w;
    float rock=smoothstep(.102,.361,exposure)*(1.-.62*shade);
    vec2 weights=pow(abs(terrainN.xz)+vec2(.001),vec2(4.));
    weights/=weights.x+weights.y;
    vec2 faceX=landPoint.zy*vec2(.1015625,.12890625);
    vec2 faceZ=landPoint.xy*vec2(.1015625,.12890625);
    vec3 cliff=texture2D(rockFace,faceX).rgb*weights.x+texture2D(rockFace,faceZ).rgb*weights.y;
    cliff*=mix(vec3(.61,.68,.52),vec3(1.14,1.02,.84),smoothstep(.17,.76,pct));
    diffuseColor.rgb=mix(diffuseColor.rgb,cliff,rock*(.36+.64*detail));
    // A wet band, then patches of gravel and dry grass above it. The
    // mask is a signed distance near the water, not the raster land class.
    float rim=biome.w;
    vec2 shoal=landPoint.xz*.34375;
    float sediment=smoothstep(.38,.67,rim+.31*(fine-.5)+.24*(micro-.5))*(1.-rock*.72);
    float saturated=smoothstep(.77,.98,rim+.095*(micro-.5)+.12*(fine-.5));
    vec3 pebbles=texture2D(shingle,shoal).rgb;
    vec3 mineral=mix(vec3(.76,.68,.58),vec3(1.08,1.02,.93),pct);
    diffuseColor.rgb=mix(diffuseColor.rgb,pebbles*mineral*(.71+.38*micro),sediment*(.74+.26*detail));
    // Dry moss, mineral grains and bare earth on the sloping margins.
    // Use the same world-space interval on every terrain patch.
    vec4 gravel=texture2D(lumps,landPoint.xz*1.25);
    float gritWeight=(1.-smoothstep(10.,53.,distMetres))*(.32+.68*max(sediment,1.-grass));
    vec2 gritBump=(gravel.ba-.502)*gritWeight;
    float grit=(gravel.g-.502)*gritWeight;
    diffuseColor.rgb*=1.+1.28*grit;
    float exposedSoil=smoothstep(.48,.79,.51*fine+.32*micro+.17*gravel.r+.25*grit);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.139,.096,.056)*(.76+1.13*grit),.29*exposedSoil*gritWeight*(1.-planted));
    diffuseColor.rgb*=1.-.53*saturated;
    float obscured=plot.r*(1.-smoothstep(.414,.5,max(abs(local.x),abs(local.y))));
    diffuseColor.rgb*=1.-obscured*(.398+.194*smoothstep(36.,105.,distMetres)+.094*micro);
  `,
    )
    .replace(
      '#include <normal_fragment_maps>',
      `
    #include <normal_fragment_maps>
    vec2 turfBump=texture2D(turfNormal,turf).rg*2.-1.;
    vec2 bumpX=texture2D(rockBumps,faceX).rg*2.-1.;
    vec2 bumpZ=texture2D(rockBumps,faceZ).rg*2.-1.;
    vec3 stoneBump=vec3(bumpZ.x*weights.y,dot(weights,vec2(bumpX.y,bumpZ.y)),bumpX.x*weights.x);
    vec3 groundBump=mix(vec3(turfBump.x,0.,turfBump.y)*.47,stoneBump*.79,rock);
    vec2 strands=texture2D(turfNormal,turf*3.25).gr*2.-1.;
    groundBump.xz+=strands*coat*(1.-rock)*.39;
    vec2 pebbleN=texture2D(shingleBump,shoal).rg*2.-1.;
    groundBump=mix(groundBump,vec3(pebbleN.x,0.,pebbleN.y)*.79,sediment);
    groundBump.xz+=rowDir*(sin(cycle*6.283185)*.29*rowVis*planted);
    groundBump.xz+=gritBump*.94;
    normal=normalize(normal+mat3(viewMatrix)*groundBump*detail);
  `,
    )
    .replace(
      '#include <roughnessmap_fragment>',
      `
    #include <roughnessmap_fragment>
    roughnessFactor-=saturated*(.48+.2*micro);
  `,
    )
}

const terrainColours = [0x576d40, 0x545747, 0x344529, 0x857d6e, 0x858348, 0x6a803f, 0x737770, 0xaba59a].map(
  (c) => new T.Color(c),
)
const stone = new T.Color(0x887d68),
  darkWood = new T.Color(0x405430)
const ease = (x: number) => {
  const t = clamp(x)
  return t * t * (3 - 2 * t)
}
type Sample = {
  x: number
  z: number
  y: number
  station: number
  rx: number
  rz: number
  span: boolean
  deckEdge: number
  grade: number
  tube: number
}
// Some mapped river polygons stop on either side of the sluices. Only close the
// gaps along the gated portions, preserving the dry approach on each bank.
const sluices = [
  [130722, 131224],
  [142024, 142336],
  [311412.454, 311676.454],
  [328652.454, 328914.454],
  [405174.454, 405326.454],
  [459146.031, 459450.031],
  [514068.031, 514379.031],
]
function cell(x: number, z: number) {
  return Math.floor(x / 32) * 65536 + Math.floor(z / 32)
}

export class Ground {
  readonly buildings = new NearBuildings()
  readonly planted = new PlantedTrees()
  readonly lights: PlacedLamp[] = []
  hasLamp(x: number, y: number, z: number, r: number) {
    return this.lights.some((p) => (x - p.x) ** 2 + (z - p.z) ** 2 < r * r && Math.abs(y - p.y) < 3.8)
  }
  readonly shade: CanopyShade
  readonly connections: Connections
  readonly basins: Basins
  readonly plots: Plots
  readonly farms: Cropland
  readonly passages: Passages
  readonly stampAnchors = new Map<number, T.Vector3>()
  private readonly centerGrade: ReturnType<typeof centerGrade>
  readonly booths: T.Vector3[] = []
  readonly forecourts: { x: number; z: number; u: number; v: number; w: number; l: number }[] = []
  inForecourt(x: number, z: number, margin = 0) {
    for (const p of this.forecourts) {
      const dx = x - p.x,
        dz = z - p.z
      if (Math.abs(dx * p.u - dz * p.v) < p.w + margin && Math.abs(dx * p.v + dz * p.u) < p.l + margin)
        return true
    }
    return false
  }
  readonly stops: { id: string; x: number; z: number; shift: number; shelter: boolean }[] = []
  readonly city: { x: number; z: number; id: number; radius: number; kind: string }[] = []
  reserved(x: number, z: number, r = 2.6) {
    if (this.passages?.reserved(x, z, r) || this.inForecourt(x, z, r)) return true
    for (const p of this.stops)
      if ((x - p.x) ** 2 + (z - p.z) ** 2 < (r + (p.shelter ? 2.16 : 0.57)) ** 2) return true
    for (const p of this.city) if ((x - p.x) ** 2 + (z - p.z) ** 2 < (r + p.radius) ** 2) return true
    for (const p of this.booths) if ((x - p.x) ** 2 + (z - p.z) ** 2 < r * r) return true
    return false
  }
  readonly drives = new DrivePaths()
  readonly origin: T.Vector3
  beneath(x: number, y: number, z: number, height: number, radius: number) {
    const o = this.origin
    return this.drives.beneath(x - o.x, y - o.y, z - o.z, height, radius)
  }
  // Trees may stand below a bridge or beside a path that doubles under
  // it. Check every nearby upper span, including those outside the nearest
  // ground-level road. Keep plants low enough to fit under the structure.
  clipsDeck(x: number, y: number, z: number, height: number, spread: number) {
    const samples = this.grid.get(cell(x, z))
    if (!samples) return false
    const radius = height * spread * 0.6 + 0.37
    for (const p of samples) {
      if (!p.deckEdge || y > p.y + 4.5 || y + height < p.y - 2.5) continue
      const dx = x - p.x,
        dz = z - p.z
      if (Math.abs(dx * p.rz - dz * p.rx) > radius + 2.1) continue
      if (Math.abs(dx * p.rx + dz * p.rz) < p.deckEdge + radius) return true
    }
    return false
  }
  readonly hills: TunnelHill[] = []
  upper(x: number, z: number, base = this.onMesh(x, z)) {
    for (const hill of this.hills) base = hill.elevation(x, z, base)
    return base
  }
  // Exclude entire crowns when they could cross the liner of a short
  // underpass, or lean back through the open face of a mountain tunnel.
  insideBore(x: number, y: number, z: number, r: number) {
    if (!this.hasTunnels) return false
    const points = this.grid.get(cell(x, z))
    if (!points) return false
    for (const p of points) {
      if (!p.tube || y > p.y + 5.65) continue
      const dx = x - p.x,
        dz = z - p.z
      if (dx * dx + dz * dz < (r + p.tube) ** 2) return true
    }
    return false
  }
  private hasTunnels = false
  readonly beds: RoadBed[] = []
  private grid = new Map<number, Sample[]>()
  private levels: { ox: number; oz: number; width: number; step: number; heights: Float32Array }[] = []
  private finish?: { normals: Int8Array; biome: Uint8Array; colors: Uint8Array }
  // Reuse the actual three vertex records below a shoulder. The bank remains
  // continuous even when the next ground cell contains a different land use.
  blendSoil(x: number, z: number, geo: T.BufferGeometry, vertex: number, t: number) {
    if (!this.finish) return
    const { normals, biome, colors } = this.finish,
      channels = geo.attributes
    let start = 0
    for (const rim of this.levels) {
      if (start >= colors.length / 3) return
      const { ox, oz, width, step } = rim
      const a = (x - ox) / step,
        b = (z - oz) / step
      if (a < 0 || b < 0 || a >= width - 1 || b >= width - 1) {
        start += width * width
        continue
      }
      const u = Math.floor(a),
        w = Math.floor(b),
        k = start + w * width + u
      const dx = a - u,
        dz = b - w
      const first = dx + dz < 1
      const i = first ? k : k + width + 1,
        j = k + 1,
        l = k + width
      const A = Math.abs(1 - dx - dz),
        B = first ? dx : 1 - dz,
        C = first ? dz : 1 - dx
      for (let c = 0; c < 3; c++) {
        const col = colors[i * 3 + c] * A + colors[j * 3 + c] * B + colors[l * 3 + c] * C
        const n = (normals[i * 3 + c] * A + normals[j * 3 + c] * B + normals[l * 3 + c] * C) / 127
        const p = vertex * 3 + c
        channels.normal.array[p] = lerp(channels.normal.array[p], n, Math.min(1, t * 1.45))
        channels.color.array[p] = lerp(channels.color.array[p], col / 255, t)
      }
      for (let c = 0; c < 4; c++) {
        const q = biome[i * 4 + c] * A + biome[j * 4 + c] * B + biome[l * 4 + c] * C
        const p = vertex * 4 + c
        channels.groundData.array[p] = Math.round(lerp(channels.groundData.array[p], q, t))
      }
      return
    }
  }
  // Match the piecewise triangular surface used by the GPU on steep banks.
  // Re-evaluating the DEM directly at a tree base can make a trunk float.
  onMesh(x: number, z: number) {
    for (const rim of this.levels) {
      const { ox, oz, width, step, heights } = rim
      const a = (x - ox) / step,
        b = (z - oz) / step
      if (a < 0 || b < 0 || a >= width - 1 || b >= width - 1) continue
      const i = Math.floor(a),
        j = Math.floor(b)
      const u = a - i,
        w = b - j,
        k = i + j * width
      return u + w < 1
        ? heights[k] * (1 - u - w) + heights[k + 1] * u + heights[k + width] * w
        : heights[k + width + 1] * (u + w - 1) + heights[k + 1] * (1 - w) + heights[k + width] * (1 - u)
    }
    return this.height(x, z)
  }
  private roof = new Float32Array(650).fill(28)
  private dry = new Float32Array(650)
  private firstSample = 0
  // Project only nearby low chords onto the 4 m trail grid. This is shared
  // by the camera, rain film and particles, without a per-frame raycast.
  overhead(a: T.Vector3, b: T.Vector3, half: number, origin: T.Vector3, depth: number) {
    const x = a.x + origin.x,
      z = a.z + origin.z
    const u = b.x - a.x,
      w = b.z - a.z,
      length2 = u * u + w * w
    const group = this.grid.get(cell(x + u * 0.5, z + w * 0.5))
    if (!group || length2 < 0.01) return
    const len = Math.sqrt(length2)
    for (const sample of group) {
      const dx = sample.x - x,
        dz = sample.z - z
      const t = (dx * u + dz * w) / length2
      const along = Math.max(-t, t - 1, 0) * len
      const lateral = Math.abs(dx * w - dz * u) / len
      if (along > 18 || lateral > half + 18) continue
      const gap = lerp(a.y, b.y, clamp(t)) + origin.y - depth - sample.y
      if (gap < 1.65 || gap > 38) continue
      const i = (sample.station - this.firstSample) / 4
      if (along < 2.15 && lateral < half + 1.5)
        this.dry[i] = Math.max(this.dry[i], ease((half + 1.5 - lateral) * 0.35))
      // Account for the full camera arm, including panning across a deck.
      const margin = Math.max(0, Math.hypot(along, Math.max(0, lateral - half)) - 3)
      const allowed = Math.max(gap - 2.1, 1.03 * margin)
      this.roof[i] = Math.min(this.roof[i], allowed)
    }
  }
  smoothRoof() {
    for (let i = 1; i < this.roof.length; i++) this.roof[i] = Math.min(this.roof[i], this.roof[i - 1] + 1.48)
    for (let i = this.roof.length - 2; i >= 0; i--)
      this.roof[i] = Math.min(this.roof[i], this.roof[i + 1] + 1.48)
  }
  private at(values: Float32Array, m: number) {
    const u = clamp((m - this.firstSample) * 0.25, 0, values.length - 1.001)
    const k = Math.floor(u)
    return lerp(values[k], values[k + 1], u - k)
  }
  headroom(m: number) {
    return this.at(this.roof, m)
  }
  shelter(m: number) {
    return this.at(this.dry, m)
  }
  constructor(
    readonly route: Route,
    readonly centre: number,
  ) {
    this.origin = route.pos(centre)
    this.centerGrade = centerGrade(route, centre)
    this.farms = new Cropland(route.atlas.local, this.origin)
    this.shade = new CanopyShade(this.farms, this.origin)
    let previous: T.Vector3 | undefined
    const begin = Math.max(-128, Math.floor((centre - 1250) / 4) * 4)
    this.firstSample = begin
    const end = Math.min(route.total + 280, centre + 1250)
    for (let m = begin; m < end; m += 4) {
      const { p, right, f } = route.frame(m)
      const link = route.link(m)
      if (!link.structure && Math.abs(m - centre) < 340) {
        if (previous)
          this.shade.verge(
            previous.x - this.origin.x,
            previous.z - this.origin.z,
            p.x - this.origin.x,
            p.z - this.origin.z,
            route.half(m) + 0.17,
            180,
          )
        previous = p
      } else previous = undefined
      const tube =
        link.structure === 2 ? (link.start === route.context.dodong?.start ? 10.85 : link.half + 1.8) : 0
      if (tube) {
        this.hasTunnels = true
        this.dry[(m - begin) / 4] = 1
      }
      const deckEdge =
        link.structure === 1 ? Math.max(route.half(m), link.deck ? link.deck.width * 0.5 : 0) + 0.35 : 0
      const entry = {
        tube,
        deckEdge,
        x: p.x,
        z: p.z,
        y: p.y,
        station: m,
        rx: right.x,
        rz: right.z,
        grade: clamp(f.y / Math.max(0.01, Math.hypot(f.x, f.z)), -0.14, 0.14),
        span: link.structure === 1,
      }
      for (let x = p.x - 64; x <= p.x + 64; x += 32) {
        for (let z = p.z - 64; z <= p.z + 64; z += 32) {
          const k = cell(x, z)
          if (!this.grid.has(k)) this.grid.set(k, [])
          this.grid.get(k)!.push(entry)
        }
      }
    }
    // The road may pass underneath its own deck hundreds of route
    // metres earlier or later. Include its underside in the same rain
    // mask and camera-clearance grid as independent highway bridges.
    for (const [over, under] of route.overpasses)
      if (Math.abs(under - centre) < 650) {
        const origin = new T.Vector3()
        for (let d = -48; d <= 48; d += 4) {
          const at = over + d
          if (route.link(at).structure !== 1) continue
          this.overhead(route.pos(at - 2), route.pos(at + 2), route.half(at) + 1.1, origin, 0.88)
        }
      }
    this.plots = new Plots(route.atlas.local, route, centre)
    this.basins = new Basins(this)
    this.connections = new Connections(this)
    this.passages = new Passages(this)
  }
  near(x: number, z: number) {
    const group = this.grid.get(cell(x, z))
    let best = Infinity,
      closest: Sample | undefined,
      ceiling = Infinity
    if (group)
      for (const p of group) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2
        if (d < best) {
          best = d
          closest = p
        }
        // Extend each road sample a few metres along its tangent. Use the lower
        // envelope at hairpins and ramps, where the nearest span may be above us.
        if (d < 441) {
          const along = (x - p.x) * p.rz - (z - p.z) * p.rx
          const away = Math.max(0, Math.abs(along) - 4)
          const height = p.y + along * p.grade + 0.016 * away * away
          ceiling = Math.min(ceiling, height + (p.span ? -1.35 : -0.49) + Math.max(0, d - 182) * 0.004)
        }
      }
    return { distance: Math.sqrt(best), closest, ceiling }
  }
  // Test complete wall segments and interiors, including large concave sites
  // that can contain the entire trail without a corner near the rider.
  intersectsBuilding(outline: number[]) {
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity
    for (let i = 0; i < outline.length; i += 2) {
      const x = outline[i] * 0.5,
        z = outline[i + 1] * 0.5
      x0 = Math.min(x0, x)
      x1 = Math.max(x1, x)
      z0 = Math.min(z0, z)
      z1 = Math.max(z1, z)
    }
    for (let x = x0; x <= x1 + 32; x += 48)
      for (let z = z0; z <= z1 + 32; z += 48) {
        const near = this.grid.get(cell(x, z))
        if (!near) continue
        for (const p of near) {
          if (p.x < x0 - 8 || p.z < z0 - 8 || p.x > x1 + 8 || p.z > z1 + 8) continue
          // A coarse four-metre sample may pass a corner exactly between
          // stations. Only in that narrow band evaluate sub-metre positions.
          const radius = this.route.half(p.station) + 0.43
          let inside = false
          for (let i = 0, j = outline.length - 2; i < outline.length; j = i, i += 2) {
            const ax = outline[j] * 0.5,
              az = outline[j + 1] * 0.5,
              bx = outline[i] * 0.5,
              bz = outline[i + 1] * 0.5
            const dx = bx - ax,
              dz = bz - az
            if (az > p.z !== bz > p.z && p.x < ax + (dx * (p.z - az)) / dz) inside = !inside
            const u = clamp(((p.x - ax) * dx + (p.z - az) * dz) / Math.max(0.01, dx * dx + dz * dz))
            const d2 = (ax + dx * u - p.x) ** 2 + (az + dz * u - p.z) ** 2
            if (d2 < radius * radius) return true
            if (d2 < radius * radius + 8) {
              for (let step = -4; step <= 4; step++) {
                if (step === 0) continue
                const k = p.station + step * 0.5,
                  q = this.route.pos(k)
                const s = clamp(((q.x - ax) * dx + (q.z - az) * dz) / Math.max(0.01, dx * dx + dz * dz))
                if ((ax + dx * s - q.x) ** 2 + (az + dz * s - q.z) ** 2 < (this.route.half(k) + 0.45) ** 2)
                  return true
              }
            }
          }
          if (inside) return true
        }
      }
    return false
  }
  point(x: number, z: number) {
    const s = this.route.atlas.sample(x, z)
    const { closest, distance, ceiling } = this.near(x, z)
    let { level, bank } = s
    // Carry the water past the mapped mitre gates and inside the wall.
    // The coarser bank raster otherwise leaves dry strips between them.
    if (Math.abs(x - 17266.42) < 131 && Math.abs(z + 4517.82) < 84) {
      const dx = x - 17266.42,
        dz = z + 4517.82
      const a = dx * 0.92071 - dz * 0.39025,
        b = dx * 0.39025 + dz * 0.92071
      bank = Math.min(bank, Math.max(Math.abs(a) - 110.41, Math.abs(b) - 15.79))
    }
    let road = 0
    if (closest) {
      const { station, y } = closest
      const lateral = (x - closest.x) * closest.rx + (z - closest.z) * closest.rz
      const width = station < 344 ? (lateral < 0 ? 16 : 24) : 6.2
      road = closest.span ? 0 : 1 - ease((distance - width) / 28)
      if (closest.span) {
        // The river mask misses the timber deck by 3–24 m. As on
        // the gated spans, only wet the side facing the channel.
        if (station >= 574736.979 && station <= 575606.594) {
          const bankEdge =
            -lateral - 7.76 + Math.max(0, station - 575569) * 0.771 + Math.max(0, 574758 - station) * 0.534
          bank = Math.min(bank, bankEdge)
        }
        for (const [a, b] of sluices) {
          if (station < a - 18 || station > b + 18) continue
          bank = Math.min(bank, Math.max(a - station, station - b, distance - 32))
        }
      }
      level = Math.min(level, lerp(level, y - 2.35, road))
      if (station < 344 && lateral >= 0) {
        bank = lerp(bank, 24.6 - lateral, 1 - ease((station - 302) / 42))
        level = 0
      }
    }
    const clearance = 1 - ease((distance - 12) / 9)
    if (clearance > 0) level = lerp(level, Math.min(level, ceiling - 1.65), clearance)
    let y = Math.max(s.bed, level + 1.17 * (1 - ease((bank - 22) / 24)))
    y = this.plots.adjust(x, z, y)
    if (closest) {
      const depth = closest.station < 350 ? 0.62 : 0.39
      y = lerp(y, closest.y - depth, road)
    }
    if (bank < 8)
      y = lerp(level, Math.max(level + 0.8, y), ease(bank / 8)) - Math.min(3, Math.max(0, -bank) * 0.5)
    if (this.passages) y = this.passages.grade(x, z, y)
    if (clearance > 0) y = lerp(y, Math.min(y, ceiling), clearance)
    if (this.centerGrade && bank > 1.75 && distance > 2.26) y = this.centerGrade(x, z, y)
    y = this.basins.grade(x, z, y, distance)
    return { ...s, level, bank, y, distance }
  }
  height(x: number, z: number) {
    return this.point(x, z).y
  }

  // Square rings of nested 4/8/16/32 m samples. On each outer rim odd
  // vertices interpolate the next ring, so shoreline and slope boundaries meet.
  *mesh(root: T.Group, water: T.ShaderMaterial, multiDraw = false) {
    const { x, y, z } = root.position
    const ox = Math.round(x / 64) * 64,
      oz = Math.round(z / 64) * 64
    yield* this.farms.paint()
    const fields = this.plots.furrows(ox, oz)
    const positions = new Float32Array(vertices * 3),
      levels = new Float32Array(vertices * 3)
    const normals = new Float32Array(vertices * 3)
    const colors = new Uint8Array(vertices * 3),
      biome = new Uint8Array(vertices * 4)
    const shore = new Float32Array(vertices)
    const c = new T.Color()
    let index = 0
    for (const { limit, step, half, width } of rings) {
      const first = index
      const edges: number[] = []
      const heights =
        step <= 8 || (step === 16 && this.basins.pools.length) ? new Float32Array(width * width) : undefined
      for (let j = -half; j <= half; j++)
        for (let i = -half; i <= half; i++) {
          if (i === -half && j % 4 === 0) yield
          const x1 = ox + i * step,
            z1 = oz + j * step
          const idx = index++,
            a = idx * 3
          const q = this.point(x1, z1)
          const park = inTtukseomPark(x1, z1)
          if (park && q.cover === Cover.Field) q.cover = Cover.Park
          const slopeTone = Math.min(0.97, ease((q.y - y - 23) / 56))
          c.copy(terrainColours[q.cover]).lerp(darkWood, slopeTone)
          c.lerp(stone, 1 - ease((Math.abs(q.bank) - 1) / 6))
          if (q.distance < 18) c.lerp(terrainColours[0], 0.68)
          const r = Math.sin(x1 * 12.1 + z1 * 24.73) * 22454.32
          c.multiplyScalar(0.835 + (r - Math.floor(r)) * 0.316)
          levels[a] = positions[a] = x1 - x
          levels[a + 1] = q.level - y
          positions[a + 1] = q.y - y
          levels[a + 2] = positions[a + 2] = z1 - z
          if (heights) heights[idx - first] = q.y
          shore[idx] = q.bank
          const chm = this.route.atlas.treeCover(x1, z1)
          const treeShade = chm < 0 ? (q.cover === Cover.Wood ? 0.66 : 0) : (chm >> 5) / 7
          biome[idx * 4] = Math.round(255 * ease((q.distance - 6) / 22) * ease((q.bank - 1) / 14))
          biome[idx * 4 + 1] = Math.round(255 * treeShade * ease((q.distance - 1) / 5))
          const field = fields && step <= 8 ? fields[96 + i * step * 0.25 + (96 + j * step * 0.25) * 193] : 0
          biome[idx * 4 + 2] = park ? 0 : field || (q.cover === Cover.Field ? 106 : 0)
          biome[idx * 4 + 3] = Math.round(255 * clamp(1 - q.bank / 9))
          colors[a] = Math.round(255 * clamp(c.r))
          colors[a + 1] = Math.round(255 * clamp(c.g))
          colors[a + 2] = Math.round(255 * clamp(c.b))
          if (Math.max(Math.abs(i), Math.abs(j)) === half && (Math.abs(i) % 2 || Math.abs(j) % 2))
            edges.push(idx)
        }
      for (const idx of edges) {
        const offset = (idx - first) % width === 0 || (idx - first) % width === width - 1 ? width : 1
        if (heights)
          heights[idx - first] = (heights[idx - first - offset] + heights[idx - first + offset]) * 0.5
        for (const data of [positions, levels]) {
          data[3 * idx + 1] = (data[3 * (idx - offset) + 1] + data[3 * (idx + offset) + 1]) * 0.5
        }
      }
      if (heights) this.levels.push({ ox: ox - limit, oz: oz - limit, width, step, heights })
    }
    yield* roadbeds(this, root.position, this.levels, positions, shore)
    // Accumulate area-weighted face normals incrementally. A synchronous
    // computeVertexNormals() on the full mesh can block several display frames.
    const pool = new Uint16Array(terrainIndices.length)
    let count = 0
    for (let i = 0; i < terrainIndices.length; i += 3) {
      if (i % 24576 === 0) yield
      const a = terrainIndices[i],
        b = terrainIndices[i + 1],
        d = terrainIndices[i + 2]
      if (Math.min(shore[a], shore[b], shore[d]) <= 1) {
        pool[count++] = a
        pool[count++] = b
        pool[count++] = d
      }
      const j = a * 3,
        k = b * 3,
        l = d * 3
      const ax = positions[k] - positions[j],
        ay = positions[k + 1] - positions[j + 1],
        az = positions[k + 2] - positions[j + 2]
      const bx = positions[l] - positions[j],
        by = positions[l + 1] - positions[j + 1],
        bz = positions[l + 2] - positions[j + 2]
      const nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx
      normals[j] += nx
      normals[j + 1] += ny
      normals[j + 2] += nz
      normals[k] += nx
      normals[k + 1] += ny
      normals[k + 2] += nz
      normals[l] += nx
      normals[l + 1] += ny
      normals[l + 2] += nz
    }
    const directions = new Int8Array(normals.length)
    for (let i = 0; i < normals.length; i += 3) {
      if (i % 24576 === 0) yield
      const x = normals[i],
        y = normals[i + 1],
        z = normals[i + 2]
      const n = 1 / Math.sqrt(x * x + y * y + z * z || 1)
      directions[i] = Math.round(x * n * 127)
      directions[i + 1] = Math.round(y * n * 127)
      directions[i + 2] = Math.round(z * n * 127)
    }
    yield
    // The shoulder samples only the two close rings. Multi-draw has its own
    // contiguous buffers, so do not retain another copy of distant vertices.
    this.finish = multiDraw
      ? {
          normals: directions.slice(0, nearVertices * 3),
          biome: biome.slice(0, nearVertices * 4),
          colors: colors.slice(0, nearVertices * 3),
        }
      : { normals: directions, biome, colors }
    const mesh = yield* terrainMesh(soil, { positions, directions, biome, colors }, multiDraw)
    mesh.name = 'terrain'
    mesh.castShadow = mesh.receiveShadow = true
    mesh.frustumCulled = false
    root.add(mesh)
    yield* tunnelHills(root, this, soil)
    if (count) {
      const river = new T.Mesh(waterGeometry(levels, shore, pool, count), water)
      river.renderOrder = 1
      river.frustumCulled = false
      root.add(river)
    }
  }
}
