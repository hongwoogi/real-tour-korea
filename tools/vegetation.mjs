// Pack the flat, static tevy tree models without re-encoding their KTX2 or
// meshopt data. The desktop loader assigns the detailed model's materials
// to the smaller geometry for matching atlases. Bilberry has an independent
// cutout in LOD2. Phones always use the self-contained LOD2 file.
import assert from 'node:assert/strict'

export const plants = [
  'sugar-maple',
  'plane-tree',
  'ginkgo-tree',
  'hazel-shrub',
  'scots-pine',
  'aspen',
  'juniper-shrub',
  'bilberry-bush',
]
function encode(doc, bytes) {
  const json = Buffer.from(JSON.stringify(doc))
  const aligned = (json.length + 3) & ~3
  const out = Buffer.alloc(28 + aligned + bytes.length, 32)
  out.write('glTF', 0)
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(aligned, 12)
  out.write('JSON', 16)
  json.copy(out, 20)
  out.writeUInt32LE(bytes.length, 20 + aligned)
  out.writeUInt32LE(0x004e4942, 24 + aligned)
  bytes.copy(out, 28 + aligned)
  return out
}

export function plantFile(bytes, geometryOnly = false) {
  const n = bytes.readUInt32LE(12)
  const doc = JSON.parse(bytes.subarray(20, 20 + n).toString('utf8'))
  const payload = bytes.subarray(28 + n)
  if (geometryOnly)
    assert(
      !doc.images?.some((image) => image.name?.includes('impostor')),
      'Keep the independent impostor atlas',
    )
  assert(doc.scene === 0 && doc.scenes.length === 1 && doc.nodes.every((node) => !node.children))
  // The summer and autumn maple nodes contain the exact same triangles.
  // An ornamental ginkgo grate is inappropriate on a grass embankment.
  const nodes = doc.nodes.filter((v) => !/^leaves_autumn|^tree_grate/.test(v.name))
  const meshes = nodes.map((n) => doc.meshes[n.mesh])
  const prims = meshes.flatMap((m) => m.primitives)
  const used = Array.from(new Set(prims.map((p) => p.material))).sort((a, b) => a - b)
  doc.nodes = nodes
  doc.scenes[0].nodes = nodes.map((node, i) => {
    node.mesh = i
    return i
  })
  doc.meshes = meshes
  doc.materials = used.map((i) => doc.materials[i])
  for (const p of prims) p.material = used.indexOf(p.material)
  const oldTextures = doc.textures,
    oldImages = doc.images
  const textures = new Map(),
    images = new Map()
  doc.textures = []
  doc.images = []
  if (geometryOnly) {
    // Names are the join keys. No dormant samplers or texture uploads.
    doc.materials = doc.materials.map((m) => ({ name: m.name }))
    delete doc.samplers
    for (const key of ['extensionsRequired', 'extensionsUsed'])
      doc[key] = doc[key].filter((x) => x !== 'KHR_texture_basisu' && x !== 'KHR_materials_specular')
  } else {
    for (const m of doc.materials) {
      for (const [key, tex] of Object.entries({ ...m, ...m.pbrMetallicRoughness })) {
        if (!key.endsWith('Texture')) continue
        const id = tex.index
        if (!textures.has(id)) {
          const texture = oldTextures[id],
            ktx = texture.extensions.KHR_texture_basisu
          if (!images.has(ktx.source)) images.set(ktx.source, doc.images.push(oldImages[ktx.source]) - 1)
          ktx.source = images.get(ktx.source)
          textures.set(id, doc.textures.push(texture) - 1)
        }
        tex.index = textures.get(id)
      }
    }
  }
  const keep = new Set([...doc.images, ...doc.accessors].map((a) => a.bufferView))
  const views = new Map(),
    parts = []
  let length = 0
  doc.bufferViews = doc.bufferViews.filter((v, index) => {
    if (!keep.has(index)) return false
    const src = v.buffer === 0 ? v : v.extensions.EXT_meshopt_compression
    assert(src.buffer === 0)
    const from = src.byteOffset || 0
    const part = payload.subarray(from, from + src.byteLength)
    assert.equal(part.length, src.byteLength)
    src.byteOffset = length
    const pad = (4 - (part.length % 4)) % 4
    parts.push(part, Buffer.alloc(pad))
    length += part.length + pad
    views.set(index, views.size)
    return true
  })
  doc.buffers[0].byteLength = length
  for (const entry of [...doc.images, ...doc.accessors]) entry.bufferView = views.get(entry.bufferView)
  if (!doc.images.length) {
    delete doc.images
    delete doc.textures
  }
  return encode(doc, Buffer.concat(parts))
}
