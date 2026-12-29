import { tailor } from './tailor.mjs'
import { plantFile, plants } from './vegetation.mjs'
// Offline packaging. npm ci and the files in public/ suffice to run the app.
import fs from 'node:fs/promises'
import { compress, dir, skyTexture } from './compress.mjs'
import sharp from 'sharp'
import * as T from 'three'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

const maps = {
  pavers: 'concrete_pavement',
  sidewalk: 'square_brick_paving',
  road: 'asphalt_02',
  asphalt: 'asphalt_01',
  grass: 'grass_ground',
  verge: 'leafy_grass',
  stone: 'rocky_terrain_03',
  concrete: 'brushed_concrete',
  timber: 'weathered_brown_planks',
  steel: 'rusty_metal_04',
  pier: 'concrete_wall_006',
  formwork: 'concrete_layers_02',
  cliff: 'rock_face_04',
  chipseal: 'asphalt_04',
}
const skies = {
  morning: 'rustig_koppie',
  day: 'sunflowers',
  golden: 'table_mountain_1',
  dusk: 'qwantani_sunset',
  afternoon: 'qwantani_late_afternoon',
  overcast: 'kloofendal_overcast',
}
const models = [
  'hanging-vine-curtain1',
  'sugar-maple1',
  'plane-tree1',
  'ginkgo-tree1',
  'hazel-shrub1',
  'scots-pine1',
  'pruned-garden-pine1',
  'aspen1',
  'aspen2',
  'plane-tree2',
  'ginkgo-tree2',
  'juniper-shrub1',
  'bilberry-bush1',
  'wildflower-patch2',
  'cyclist0',
  'road-bicycle0',
  'hiker0',
  'scots-pine2',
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
]
await fs.mkdir('public/models', { recursive: true })
async function download(url, file) {
  try {
    return await fs.readFile(file)
  } catch {}
  const response = await fetch(url, {
    headers: { 'User-Agent': 'RealTour/1.0 local travel game asset preparation' },
  })
  if (!response.ok) throw Error(url + ' ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  await fs.writeFile(file, bytes)
  return bytes
}
async function fromPolyHaven(name, map, res, ext) {
  const meta = JSON.parse(
    await download('https://api.polyhaven.com/files/' + name, '.cache/' + name + '.files'),
  )
  return download(meta[map][res][ext].url, '.cache/' + name + '_' + map + '_' + res + '.' + ext)
}
await fs.mkdir('.cache', { recursive: true })
// Mip-filtered, linear RGBA. Keep the original random sequence in R so
// existing wind, puddle, shadow and vegetation placement stay reproducible.
// G contains high-pass albedo, BA the two components of the measured normal.
if (!process.argv[2] || process.argv.includes('--aggregate') || process.argv.includes('--textures')) {
  const id = 'gravelly_sand'
  const [colour, normals] = await Promise.all(
    ['Diffuse', 'nor_gl'].map((slot) => fromPolyHaven(id, slot, '1k', 'jpg')),
  )
  const n = 256
  const plane = () => sharp(colour).resize(n, n).greyscale()
  const [c, smooth, ng] = await Promise.all([
    plane().raw().toBuffer(),
    plane().blur(4.2).raw().toBuffer(),
    sharp(normals).resize(n, n).raw().toBuffer(),
  ])
  const data = Buffer.alloc(n * n * 4)
  const byte = (x) => Math.min(255, Math.max(0, Math.round(x)))
  let seed = 7211
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const p = y * n + x,
        i = (n - 1 - y) * n + x
      data[4 * p] = seed >>> 24
      data[4 * p + 1] = byte(128 + 3.17 * (c[i] - smooth[i]))
      data[4 * p + 2] = byte(128 + 1.68 * (ng[i * 3] - 128))
      data[4 * p + 3] = byte(128 + 1.68 * (ng[i * 3 + 1] - 128))
    }
  await fs.writeFile(dir + 'aggregate.bin', data)
}

for (const model of models) {
  const tree = plants.includes(model.slice(0, -1))
  if (
    process.argv[2] &&
    !process.argv.slice(2).includes(model) &&
    !(tree && process.argv.includes('--plants'))
  )
    continue
  const bytes = await download(
    'https://tevy.dev/models/' + model.slice(0, -1) + '/v1/lod' + model.at(-1) + '.glb',
    '.cache/' + model + '.glb',
  )
  if (bytes.toString('ascii', 0, 4) !== 'glTF') throw Error(model)
  const name = 'public/models/' + model
  const skin = /^(cyclist|hiker)[02]$/.test(model)
  await fs.writeFile(name + '.glb', tree ? plantFile(bytes) : skin ? await tailor(bytes, model) : bytes)
  if (tree && model.endsWith('2') && model !== 'bilberry-bush2')
    await fs.writeFile(name + '-mesh.glb', plantFile(bytes, true))
}
for (const [name, id] of Object.entries(maps)) {
  if (process.argv[2] && !process.argv.slice(2).includes(name) && !process.argv.includes('--textures'))
    continue
  console.log('Compressing', name)
  for (const [map, slot] of [
    ['Diffuse', 'color'],
    ['nor_gl', 'normal'],
    ['arm', 'orm'],
  ]) {
    const res = ['pavers', 'road'].includes(name) ? '2k' : '1k'
    const size = res === '2k' ? 1536 : 768
    const src = await fromPolyHaven(id, map, res, 'jpg')
    const low =
      res === '2k' ? 1024 : ['asphalt', 'chipseal', 'grass', 'timber', 'sidewalk'].includes(name) ? 512 : 384
    const compact = slot !== 'normal' && name !== 'road'
    await compress(src, slot, name, slot === 'orm' ? size / 2 : size, false, compact)
    await compress(src, slot, name, slot === 'orm' ? low / 2 : low, true, compact)
  }
}
if (process.argv.includes('--textures')) {
  for (const name of Object.keys(skies)) {
    await sharp('public/assets/' + name + '.webp')
      .resize(2048)
      .webp({ quality: 94 })
      .toFile(dir + 'mobile/' + name + '.webp')
  }
}
if (process.argv[2] && !process.argv.includes('--sky')) process.exit(0)
const dataFile = process.env.MATERIAL_OUT ? dir + 'sky-data.json' : 'src/sky-data.json'
const one = process.argv.find((x) => x.startsWith('--only-sky='))?.split('=')[1]
if (one && !(one in skies)) throw Error('Unknown sky ' + one)
const description = one ? JSON.parse(await fs.readFile(dataFile, 'utf8')) : {}
for (const [name, id] of Object.entries(skies)) {
  if (one && name !== one) continue
  console.log('Packing sky', name)
  const data = await fromPolyHaven(id + '_puresky', 'hdri', '4k', 'hdr')
  const {
    width: w,
    height: h,
    data: tex,
  } = new HDRLoader()
    .setDataType(T.FloatType)
    .parse(data.buffer.slice(data.byteOffset, data.byteOffset + data.length))
  // A shared per-channel log transfer keeps HDR cloud/sky ratios in a small texture.
  // The sun disk is simulated by a separate direct light, avoiding double counting.
  const vals = []
  let max = 0,
    index = 0
  for (let j = 0; j < (w * h) / 2; j++) {
    const y = tex[4 * j + 1]
    if (j % 133 === 0) vals.push(y)
    if (y > max) {
      max = y
      index = j
    }
  }
  const median = vals.sort((a, b) => a - b)[Math.floor(vals.length / 2)]
  const raw = Buffer.alloc((w * h * 3) / 2)
  for (let j = 0; j < (w * h) / 2; j++) {
    for (let c = 0; c < 3; c++) {
      const value = tex[j * 4 + c] / median
      raw[j * 3 + c] = Math.min(255, Math.round(Math.log2(1 + 4 * value) * 35))
    }
  }
  const image = () => sharp(raw, { raw: { width: w, height: h / 2, channels: 3 } })
  await skyTexture(image(), name, false)
  await skyTexture(image().resize(2048), name, true)
  description[name] = {
    sunU: ((index % w) + 0.5) / w,
    elevation: Math.PI * (0.5 - (Math.floor(index / w) + 0.5) / h),
  }
  await sharp(raw, { raw: { width: w, height: h / 2, channels: 3 } })
    .resize(2048)
    .webp({ quality: 94 })
    .toFile(dir + 'mobile/' + name + '.webp')
  await sharp(raw, { raw: { width: w, height: h / 2, channels: 3 } })
    .webp({ quality: 96, smartSubsample: true })
    .toFile(dir + name + '.webp')
}
await fs.writeFile(dataFile, JSON.stringify(description, null, 2))
