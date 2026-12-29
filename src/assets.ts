import { preparePlant } from './foliage'
import { reedBed } from './reeds'
import * as T from 'three'
import { compact, assetBase } from './budget'
import { waterFilm } from './pavement'
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js'
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

export const modelNames = [
  'hanging-vine-curtain1',
  'sugar-maple1',
  'plane-tree1',
  'ginkgo-tree1',
  'hazel-shrub1',
  'scots-pine1',
  'scots-pine2',
  'pruned-garden-pine1',
  'aspen1',
  'aspen2',
  'plane-tree2',
  'ginkgo-tree2',
  'juniper-shrub1',
  'bilberry-bush1',
  'wildflower-patch2',
  'river-reeds',
  'river-reeds-distant',
  'cyclist0',
  'road-bicycle0',
  'hiker0',
  'korean-apartment-tower2',
  'korean-villa-block2',
  'meadow-grass-patch2',
  'hazel-shrub2',
  'sugar-maple2',
  'mossy-rocks2',
  'rock-outcrop2',
  'bracken-fern2',
  'grazed-grass-tussock2',
  'red-oat-grass-clump2',
  'park-bench1',
  'concrete-utility-pole2',
  'granite-river-boulder2',
  'city-street-lamp2',
  'street-gully-grate1',
  'family-sedan2',
  'delivery-van2',
  'road-bicycle2',
  'cyclist2',
  'bilberry-bush2',
  'juniper-shrub2',
  'hiker2',
] as const
export type Model = (typeof modelNames)[number]
type Asset = Pick<GLTF, 'scene' | 'animations'> & { size: T.Vector3; min: T.Vector3 }
export const library = {} as Record<Model, Asset>
const materials = new Map<string, T.MeshStandardMaterial>()
const textures = new Map<string, T.CompressedTexture>()
// Share a single 256² map across geology, asphalt, tree cover, water and
// road markings. The red noise field matches the old procedural sequence.
export const variationTexture = new T.DataTexture(null, 256, 256, T.RGBAFormat)
async function loadAggregate() {
  const tex = variationTexture
  const response = await fetch('./assets/aggregate.bin')
  const bytes = new Uint8Array(await response.arrayBuffer())
  if (!response.ok || bytes.byteLength !== 256 * 256 * 4) throw new Error('Incomplete aggregate texture')
  tex.image.data = bytes
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.anisotropy = compact ? 2 : 4
  tex.onUpdate = () => {
    tex.image.data = new Uint8Array(0)
    tex.onUpdate = null
  }
  tex.needsUpdate = true
}

function wear(mat: T.MeshStandardMaterial, kind: string) {
  mat.userData.variant = 'wear-' + kind
  mat.userData.puddle = ['road', 'asphalt', 'sidewalk', 'pavers', 'chipseal', 'timber', 'concrete'].includes(
    kind,
  )
  mat.onBeforeCompile = (shader) => {
    if (kind === 'road') {
      // A 96-tile cycle agrees with the longitudinal UVs in every 64 m
      // patch. Move the scanned fissures slowly across the direction of travel.
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        float angle=vMapUv.y*.065449847;
        vec2 drift=vec2(.108*sin(angle*4.)+.038*sin(angle*13.),
          .081*sin(angle*7.)+.039*cos(angle*4.+vMapUv.x*2.6));
        vMapUv+=drift;vNormalMapUv+=drift;vRoughnessMapUv+=drift;vAoMapUv+=drift;`,
      )
    }
    if (['pier', 'steel', 'formwork', 'timber'].includes(kind)) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        #ifdef USE_INSTANCING
          vec3 dimensions=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vec3 p=position*dimensions;
          vec3 a=abs(normal);
          vec2 texCoords=(a.y>.7?p.xz:(a.x>.7?p.zy:p.xy)) / ${kind === 'steel' ? '2.85' : '4.2'};
          ${
            kind === 'timber'
              ? `
          vec2 plank=a.y>.7?(dimensions.x>dimensions.z?p.xz:p.zx):a.x>.7?p.zy:p.xy;
          texCoords=plank*vec2(.69,.96);`
              : ''
          }
          texCoords+=fract(instanceMatrix[3].xz*.631+instanceMatrix[3].y*vec2(.87,3.34));
          vMapUv=texCoords;vNormalMapUv=texCoords;vRoughnessMapUv=texCoords;vAoMapUv=texCoords;
          #ifdef USE_METALNESSMAP
            vMetalnessMapUv=texCoords;
          #endif
        #endif`,
      )
    }
    shader.uniforms.grainMap = { value: variationTexture }
    shader.fragmentShader = 'uniform sampler2D grainMap;\n' + shader.fragmentShader
    const verge = kind === 'grass' || kind === 'verge'
    const paving = kind === 'pavers' || kind === 'sidewalk'
    const road = kind === 'road' || kind === 'asphalt'
    const mineral = [
      'road',
      'asphalt',
      'chipseal',
      'concrete',
      'pavers',
      'sidewalk',
      'pier',
      'formwork',
      'stone',
      'cliff',
    ].includes(kind)
    const strip = road || paving || kind === 'chipseal'
    const timber = kind === 'timber'
    if (strip) {
      shader.vertexShader =
        'attribute vec2 shoulderMm; varying vec2 shoulder;\n' +
        shader.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nshoulder=shoulderMm*.001;')
      shader.fragmentShader = 'varying vec2 shoulder;\n' + shader.fragmentShader
    }
    // Integer repeats in the 96-tile road UV domain keep the extra layer
    // continuous across route chunks. Sampling the extra channels adds no
    // material texture units, including on phone GPUs.
    const detail = `
      float proximity=1.-smoothstep(8.,42.,length(vViewPosition));
      vec2 fineNormal=vec2(0.);
      float abrasions=0.;
      vec2 grainUV=${timber ? 'tile*vec2(8.,1.5)' : kind === 'steel' ? 'tile*vec2(13.,2.)' : 'tile*4.'};
      vec4 grit=texture2D(grainMap,grainUV+vec2(.32,.47));
      vec2 flecks=texture2D(grainMap,mat2(3.,-2.,2.,3.)*tile+vec2(.14,.78)).rg;
      float scatter=(grit.g-.502)+.68*(flecks.g-.502);
      fineNormal=(grit.ba-.502)*proximity;
      ${
        strip
          ? `
      float span=shoulder.x+shoulder.y;
      float parting=min(shoulder.x,shoulder.y);
      float wornEdge=(1.-smoothstep(.017,.425,parting+.119*(fine-.5)))*smoothstep(.29,1.43,span);
      float eroded=wornEdge*(.33+.73*stain+.44*fine);
      float crumbled=smoothstep(.36,.65,eroded+.46*(fine-.5)+.57*(grit.g-.5));
      diffuseColor.rgb*=1.-.24*eroded-.12*crumbled;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.102,.077,.054)*(.7+1.31*flecks.g),crumbled*.46);
      fineNormal*=1.+1.61*eroded;
      float trace=parting-span*.237+.12*(patches-.5)+.03*(fine-.5);
      abrasions=(1.-smoothstep(.021,.254,abs(trace)))*smoothstep(1.96,3.2,span)*(.32+.68*broad);
      diffuseColor.rgb*=1.-.074*abrasions;
      `
          : ''
      }
      ${
        mineral
          ? `
      float mica=smoothstep(.112,.274,scatter+.059*(fine-.5));
      float voids=1.-smoothstep(-.291,-.097,scatter);
      diffuseColor.rgb*=1.+proximity*(scatter*.76+.162*mica-.21*voids);
      diffuseColor.rgb+=vec3(.015,.013,.010)*mica*proximity;
      `
          : verge
            ? `
      diffuseColor.rgb*=1.+proximity*(scatter*1.32+.144*(grit.r-.49));
      `
            : `
      // Long water streaks follow the beam's brushed grain.
      float rubbed=smoothstep(.43,.72,.64*grit.r+.36*fine);
      diffuseColor.rgb*=1.+proximity*(scatter*.68+.16*(rubbed-.5));
      `
      }
    `
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      vec2 tile=vMapUv;
      float broad=texture2D(grainMap,tile*.0066).r;
      float patches=texture2D(grainMap,tile*.034).r;
      float fine=texture2D(grainMap,tile*.215).r;
      float pits=texture2D(grainMap,tile*1.81).r;
      float stain=pow(clamp(.92-.42*broad-.68*patches+.24*(fine-.5),0.,1.),2.);
      ${detail}
      diffuseColor.rgb *= 1.045-.225*stain+.085*(fine-.5)+.138*(pits-.5);
      ${
        verge
          ? `
        float dense=smoothstep(.23,.71,.41*broad+.36*patches+.23*fine);
        vec3 growth=texture2D(map,mat2(.6,.8,-.8,.6)*tile*.586+vec2(.2,.61)).rgb;
        diffuseColor.rgb=mix(diffuseColor.rgb,growth*diffuse,.31*smoothstep(.21,.69,patches));
        diffuseColor.rgb*=mix(vec3(.83,.689,.51),vec3(.38,.684,.44),dense)*(.51+.71*broad);
        diffuseColor.rgb*=.95-.28*stain+.094*(pits-.45);
      `
          : ''
      }
      ${
        paving
          ? `
        vec2 joint=tile*vec2(3.,6.);
        joint.x+=.5*mod(floor(joint.y),2.);
        float damp=texture2D(grainMap,(floor(joint)+.5)/256.).r;
        diffuseColor.rgb*=mix(vec3(.89,.87,.85),vec3(1.08,1.09,1.11),damp);
        diffuseColor.rgb*=1.-.13*stain;
      `
          : ''
      }
      ${
        road
          ? `
        float track=sin(tile.x*12.56637);
        float wear=track*track*(.5+.5*broad);
        diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.ggg,wear*.24+stain*.31);
        float skid=texture2D(grainMap,tile*vec2(.29,.016)).r;
        float seal=texture2D(grainMap,tile*vec2(.015625,.00390625)).r;
        diffuseColor.rgb*=.87+.26*wear-.27*stain+.13*(skid-.5);
        diffuseColor.rgb*=mix(vec3(.72,.76,.8),vec3(1.115,1.06,.98),smoothstep(.12,.82,seal));
      `
          : ''
      }
    `,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `
      #include <roughnessmap_fragment>
      roughnessFactor=clamp(roughnessFactor+(.5-fine)*.14-.21*stain-.079*abrasions-proximity*scatter*.17,.21,1.);
    `,
      )
    if (mat.userData.puddle) waterFilm(shader)
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `
      #include <normal_fragment_maps>
      #ifdef USE_NORMALMAP_TANGENTSPACE
        normal=normalize(normal+tbn*vec3(fineNormal*${mineral ? '.82' : verge ? '1.18' : '.39'},0.));
      #endif
    `,
    )
  }
}
function map(name: string, kind: 'color' | 'normal' | 'orm') {
  const key = name + '-' + kind
  if (!textures.has(key)) textures.set(key, new T.CompressedTexture([], 1, 1))
  return textures.get(key)!
}
export const construction = { color: map('construction', 'color'), surface: map('construction', 'orm') }
export function buildingFinish(name: string) {
  return map(name, 'color')
}
export function solid(color: T.ColorRepresentation, roughness = 0.65, metalness = 0) {
  const key = new T.Color(color).getHexString() + '-' + roughness + '-' + metalness
  if (!materials.has(key)) materials.set(key, new T.MeshStandardMaterial({ color, roughness, metalness }))
  return materials.get(key)!
}
function pbr(name: string, color: T.ColorRepresentation, relief = 1, roughness = 1) {
  const orm = map(name, 'orm')
  const material = new T.MeshStandardMaterial({
    color,
    map: map(name, 'color'),
    normalMap: map(name, 'normal'),
    normalScale: new T.Vector2(relief, relief),
    roughnessMap: orm,
    aoMap: orm,
    roughness,
    side: T.DoubleSide,
  })
  material.name = name
  if (name === 'steel') {
    material.metalness = 0.68
    material.metalnessMap = orm
  }
  wear(material, name)
  return material
}
export const surfaces = {
  pavers: pbr('pavers', 0xe3e4de, 0.94, 0.89),
  terra: pbr('sidewalk', new T.Color(1.29, 0.5, 0.44), 0.9, 0.93),
  ochre: pbr('pavers', new T.Color(1.14, 0.85, 0.59), 0.93, 0.88),
  walk: pbr('sidewalk', 0xffeedf, 0.89, 0.93),
  misaCycle: pbr('concrete', 0x824743, 0.83, 0.91),
  canalFoot: pbr('concrete', 0x96d4c1, 0.75, 0.94),
  misaFoot: pbr('concrete', 0x84a6ad, 0.73, 0.95),
  road: pbr('road', new T.Color(1.38, 0.66, 0.55), 0.84, 0.98),
  // The worn red lane on the pass is much narrower than the cycle path.
  // Share the aggregate maps instead of tiling a centre crack under each wheel.
  oxide: pbr('asphalt', new T.Color(2.08, 0.67, 0.48), 0.89, 0.98),
  asphalt: pbr('asphalt', new T.Color(1.04, 1.21, 1.37), 0.72),
  path: pbr('asphalt', new T.Color(1.62, 1.57, 1.51), 0.84),
  slab: pbr('concrete', 0xa49f98, 0.61, 0.9),
  deck: pbr('timber', 0xc5a582, 0.92),
  steel: pbr('steel', new T.Color(1.45, 1.21, 1.035), 0.57, 0.91),
  pier: pbr('pier', 0xe1e1df, 0.52, 0.98),
  formwork: pbr('formwork', 0xc6c5bf, 0.6, 0.91),
  cliff: pbr('cliff', 0xcac8ba, 1.14),
  chipseal: pbr('chipseal', 0xe0e4e7, 0.74),
  concrete: pbr('concrete', 0xfbfaf6, 0.65, 0.94),
  grass: pbr('grass', new T.Color(1.02, 1.31, 0.79), 0.91),
  verge: pbr('verge', 0x9abb89, 0.94),
  rock: pbr('stone', 0xa7a598, 0.87),
  timber: pbr('timber', new T.Color(1.17, 0.65, 0.35), 0.8),
}
export function canvasTexture(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const t = new T.CanvasTexture(canvas)
  t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  // Painted signs and stencils are immutable. The terrain atlas uses its
  // own live canvas because it changes as new squares arrive.
  t.onUpdate = () => {
    canvas.width = canvas.height = 1
    t.onUpdate = null
  }
  return t
}

// These immutable KTX2 textures belong to this renderer for its lifetime.
// After a successful upload WebGL owns the compressed mip chain. Do not
// keep a second full copy in ArrayBuffers. Context loss reloads the scene.
function onceUploaded(asset: T.Texture) {
  if (!(asset instanceof T.CompressedTexture) || asset.onUpdate) return
  asset.onUpdate = (t) => {
    t.mipmaps = []
    t.onUpdate = null
  }
}
// Lighting and material preload overlap. Reuse the workers and let their
// WASM heaps go when the last request finishes, including a sky change.
let active: KTX2Loader | undefined,
  clients = 0
async function withBasis<R>(renderer: T.WebGLRenderer, load: (basis: KTX2Loader) => Promise<R>) {
  const loader = (active ??= new KTX2Loader()
    .detectSupport(renderer)
    .setTranscoderPath('./basis/')
    .setWorkerLimit(compact ? 2 : 3))
  clients++
  try {
    return await load(loader)
  } finally {
    if (--clients === 0) {
      loader.dispose()
      active = undefined
    }
  }
}
export async function compressedSky(renderer: T.WebGLRenderer, name: string) {
  // Low-precision BC1 fallback can cause bands in log-encoded gradients.
  if (
    !renderer.extensions.has('EXT_texture_compression_bptc') &&
    !renderer.extensions.has('WEBGL_compressed_texture_astc')
  )
    return
  try {
    const map = await withBasis(renderer, (loader) => loader.loadAsync(assetBase + name + '.ktx2'))
    map.colorSpace = T.NoColorSpace
    map.name = 'sky-' + name
    onceUploaded(map)
    return map
  } catch {
    return
  }
}
// The seven pairs below have compatible UVs. Bilberry's second LOD
// depicts an entire shrub on a card, with a separate silhouette atlas.
const foliagePairs: Partial<Record<Model, Model>> = {
  'sugar-maple1': 'sugar-maple2',
  'plane-tree1': 'plane-tree2',
  'ginkgo-tree1': 'ginkgo-tree2',
  'hazel-shrub1': 'hazel-shrub2',
  'scots-pine1': 'scots-pine2',
  'juniper-shrub1': 'juniper-shrub2',
  aspen1: 'aspen2',
}
const basicPlants = new Set(Object.values(foliagePairs))
function sharePlantMaterials() {
  const key = (name: string) => name.replace(/_(?:lod)?[12]$/, '')
  for (const [detail, proxy] of Object.entries(foliagePairs)) {
    const lookup = new Map<string, T.Material>()
    library[detail as Model].scene.traverse((o) => {
      if (o instanceof T.Mesh)
        for (const mat of Array.isArray(o.material) ? o.material : [o.material])
          lookup.set(key(mat.name), mat)
    })
    const find = (m: T.Material) => {
      const owner = lookup.get(key(m.name))
      if (!owner) throw Error('Missing plant material for ' + m.name)
      m.dispose()
      return owner
    }
    library[proxy].scene.traverse((o) => {
      if (o instanceof T.Mesh)
        o.material = Array.isArray(o.material) ? o.material.map(find) : find(o.material)
    })
  }
}

// Nearby characters add a normal texture. Using the same shader variant
// on the distant meshes lets the first scene warm those programs without
// downloading the three close-up models. A flat texel fits in four bytes.
const flatNormal = new T.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1, T.RGBAFormat)
flatNormal.needsUpdate = true
function gltfLoader(basis: KTX2Loader) {
  const loader = new GLTFLoader().setKTX2Loader(basis).setMeshoptDecoder(MeshoptDecoder)
  // GLB embeds KTX2 as independent buffer views. Pass each view directly
  // to the decoder. Re-fetching a blob: URL duplicates the compressed bytes
  // and a fast page change can cancel the fetch while the model is parsing.
  return loader.register((parser) => {
    const fallback = parser.loadImageSource.bind(parser)
    const decoded = new Map<number, Promise<T.Texture>>()
    parser.loadImageSource = (index, reader) => {
      const image = parser.json.images[index]
      if (reader !== basis || image.mimeType !== 'image/ktx2' || image.bufferView === undefined)
        return fallback(index, reader)
      const prior = decoded.get(image.bufferView)
      if (prior) return prior.then((tex) => tex.clone())
      const job = parser
        .getDependency('bufferView', image.bufferView)
        .then(
          (bytes: ArrayBuffer) =>
            new Promise<T.CompressedTexture>((resolve, reject) => basis.parse(bytes, resolve, reject)),
        )
        .then((texture: T.CompressedTexture) => {
          Object.assign(texture.userData, image.extras, { mimeType: image.mimeType })
          return texture
        })
        .catch((error: unknown) => {
          console.error('Embedded KTX2 image failed', image.name ?? index, error)
          throw error
        })
      decoded.set(image.bufferView, job)
      return job
    }
    return { name: 'RealTourEmbeddedKTX2' }
  })
}
// Retain only the scene and clips. The parser holds a second set of
// binary buffers, decoded buffer views and transcoder promises.
async function readModel(loader: GLTFLoader, name: Model): Promise<Asset> {
  if (name === 'river-reeds' || name === 'river-reeds-distant') return reedBed(name === 'river-reeds-distant')
  const suffix = !compact && basicPlants.has(name) ? '-mesh.glb' : '.glb'
  const { scene, animations } = await loader.loadAsync('./models/' + name + suffix)
  if (name === 'concrete-utility-pole2') {
    // The model includes short hanging cable stubs. Our catenaries run
    // the full span to the next mast and need only the mast hardware.
    for (const obj of [...scene.children])
      if (['cables_east', 'cables_west', 'service_drops'].includes(obj.name)) obj.removeFromParent()
  }
  const bounds = new T.Box3().setFromObject(scene)
  const gltf = { scene, animations, size: bounds.getSize(new T.Vector3()), min: bounds.min }
  gltf.scene.traverse((o) => {
    if (!(o instanceof T.Mesh)) return
    preparePlant(o, gltf.size.y)
    o.castShadow = true
    o.receiveShadow = true
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
      if (!(m instanceof T.MeshStandardMaterial)) continue
      for (const t of Object.values(m)) if (t instanceof T.CompressedTexture) onceUploaded(t)
      // A single distant windscreen otherwise asks Three.js to render
      // the entire world again for every eye and planar reflection.
      if (m instanceof T.MeshPhysicalMaterial && m.transmission > 0 && m.name === 'glass') {
        m.transmission = 0
        m.color.set(0x1c292f)
        m.roughness = 0.16
        m.metalness = 0.29
        m.clearcoat = 0.78
        m.clearcoatRoughness = 0.12
      }
      if (m.name === 'lamp_led' || m.name === 'concrete_utility_pole') m.userData.timedLamp = true
      if (!compact && !m.normalMap && ['cyclist_lod2', 'hiker_lod2', 'road-bicycle_body2'].includes(m.name)) {
        m.normalMap = flatNormal
        m.normalScale.set(0, 0)
      }
      if (m.map) m.map.anisotropy = 4
      if (m.alphaTest) {
        // Multi-scale cutouts, with both sides visible in shadows.
        m.side = T.DoubleSide
        m.shadowSide = T.DoubleSide
        m.alphaTest = /^(maple|plane|ginkgo|hazel)_/.test(m.name) ? 0.47 : 0.34
        m.transparent = false
        m.userData.leaves = true
        m.roughness = 0.89
      }
    }
  })
  return gltf
}

// A shadow, a distant passer-by and a phone can use the small models.
// Only the current travel mode in a close-up needs the large atlases.
const closeUps = { 'road-bicycle0': 'road-bicycle2', hiker0: 'hiker2', cyclist0: 'cyclist2' } as const
export type CloseUp = keyof typeof closeUps
const requested = new Map<CloseUp, Promise<Asset>>()
export function closeModel(renderer: T.WebGLRenderer, name: CloseUp) {
  let job = requested.get(name)
  if (!job) {
    job = withBasis(renderer, async (basis) => {
      // A preview can disappear during decoder startup. Fail the optional
      // detail request as a unit in that case, keeping the textured low LOD
      // and its retry path instead of caching a mesh with missing materials.
      await basis.init()
      return readModel(gltfLoader(basis), name)
    })
    requested.set(name, job)
    job.then(
      (asset) => {
        library[name] = asset
      },
      () => requested.delete(name),
    )
  }
  return job
}
export function loadAssets(renderer: T.WebGLRenderer, onProgress: (n: number) => void) {
  return withBasis(renderer, async (basis) => {
    const loader = gltfLoader(basis)
    let finished = 0
    const aliases: Partial<Record<Model, Model>> = compact
      ? { ...foliagePairs, 'bilberry-bush1': 'bilberry-bush2', ...closeUps }
      : closeUps
    const loaded = new Map<string, Promise<Asset>>()
    const maps = Array.from(textures, async ([key, target]) => {
      const source = await basis.loadAsync(assetBase + key + '.ktx2')
      target.copy(source)
      target.colorSpace = key.endsWith('-color') ? T.SRGBColorSpace : T.NoColorSpace
      target.wrapS = target.wrapT = T.RepeatWrapping
      target.anisotropy = key.endsWith('-color') ? 8 : 4
      onceUploaded(target)
      target.name = key
      target.needsUpdate = true
    })
    const tasks = [
      loadAggregate(),
      ...maps,
      ...modelNames.map(async (name) => {
        const actual = aliases[name] ?? name
        if (!loaded.has(actual)) loaded.set(actual, readModel(loader, actual))
        const gltf = await loaded.get(actual)!
        library[name] = gltf
      }),
    ]
    await Promise.all(tasks.map((job) => job.then(() => onProgress(++finished / tasks.length))))
    if (!compact) sharePlantMaterials()
  })
}
