import * as T from 'three'

// Terrain heights and normals are still built over the whole set of rings.
// Partition only after grading, so neighbouring patches share identical
// border vertices, including the odd samples between different LODs.
export const rings = [
  [0, 128, 4],
  [128, 384, 8],
  [384, 896, 16],
  [896, 2304, 32],
].map(([start, limit, step]) => {
  const half = limit / step,
    width = half * 2 + 1
  return { start, limit, step, half, width }
})
export const vertices = rings.reduce((n, r) => n + r.width * r.width, 0)
export const nearVertices = rings.slice(0, 2).reduce((n, r) => n + r.width * r.width, 0)
type Strip = { first: number; pitch: number; cols: number; rows: number }
function topology() {
  const strips: Strip[] = [],
    indices: number[] = []
  let base = 0,
    total = 0
  for (const { start, half, width, step } of rings) {
    const inner = start / step
    // Split along inner boundaries before subdividing, excluding the hole.
    const cut = inner ? [-half, -inner, inner, half] : [-half, half]
    const spans: [number, number][] = []
    for (let i = 1; i < cut.length; i++)
      for (let p = cut[i - 1]; p < cut[i]; p += 16) spans.push([p, Math.min(16, cut[i] - p)])
    for (const [j, h] of spans)
      for (const [i, w] of spans) {
        if (inner && i >= -inner && j >= -inner && i < inner && j < inner) continue
        const first = base + (j + half) * width + i + half
        strips.push({ first, pitch: width, rows: h + 1, cols: w + 1 })
        total += (w + 1) * (h + 1)
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const k = first + y * width + x
            indices.push(k, k + width, k + 1, k + 1, k + width, k + width + 1)
          }
      }
    base += width * width
  }
  if (vertices >= 65535 || total >= 65535) throw Error('Terrain index exceeds 16 bits')
  return { strips, total, indices: new Uint16Array(indices) }
}
const { strips, total, indices } = topology()
export const terrainIndices = indices

type Fields = { positions: Float32Array; directions: Int8Array; colors: Uint8Array; biome: Uint8Array }
function attributes({ positions, directions, colors, biome }: Fields) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(positions, 3))
  g.setAttribute('normal', new T.BufferAttribute(directions, 3, true))
  g.setAttribute('color', new T.BufferAttribute(colors, 3, true))
  g.setAttribute('groundData', new T.BufferAttribute(biome, 4, true))
  return g
}
function scratch(cols: number, rows: number) {
  const size = cols * rows
  const fields: Fields = {
    positions: new Float32Array(size * 3),
    directions: new Int8Array(size * 3),
    colors: new Uint8Array(size * 3),
    biome: new Uint8Array(size * 4),
  }
  const g = attributes(fields)
  const list = new Uint16Array((cols - 1) * (rows - 1) * 6)
  let at = 0
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i
      list[at++] = k
      list[at++] = k + cols
      list[at++] = k + 1
      list[at++] = k + 1
      list[at++] = k + cols
      list[at++] = k + cols + 1
    }
  g.setIndex(new T.BufferAttribute(list, 1))
  return { fields, g }
}
const templates = new Map<number, ReturnType<typeof scratch>>()

// BatchedMesh does a separate frustum test per patch for the eye, the
// oblique mirror and each shadow camera, with one WebGL multi-draw per pass.
// Devices lacking WEBGL_multi_draw retain a single conventional draw.
export function* terrainMesh(soil: T.Material, src: Fields, multiDraw: boolean) {
  if (!multiDraw) {
    const g = attributes(src)
    g.setIndex(new T.BufferAttribute(indices, 1))
    return new T.Mesh(g, soil)
  }
  const mesh = new T.BatchedMesh(strips.length, total, indices.length, soil)
  mesh.sortObjects = false
  let n = 0
  for (const { first, pitch, cols, rows } of strips) {
    if (n++ % 24 === 0) yield
    const key = cols * 64 + rows
    if (!templates.has(key)) templates.set(key, scratch(cols, rows))
    const { fields: f, g } = templates.get(key)!
    let lo = Infinity,
      hi = -Infinity
    for (let j = 0; j < rows; j++) {
      const k = first + j * pitch,
        u = j * cols
      for (let i = 0; i < cols; i++) {
        const a = (k + i) * 3,
          b = (u + i) * 3
        const y = src.positions[a + 1]
        lo = Math.min(lo, y)
        hi = Math.max(hi, y)
        for (let c = 0; c < 3; c++) {
          f.positions[b + c] = src.positions[a + c]
          f.directions[b + c] = src.directions[a + c]
          f.colors[b + c] = src.colors[a + c]
        }
        for (let c = 0; c < 4; c++) f.biome[(u + i) * 4 + c] = src.biome[(k + i) * 4 + c]
      }
    }
    const p = f.positions
    const bounds = (g.boundingBox ??= new T.Box3())
    bounds.min.set(p[0], lo, p[2])
    bounds.max.set(p[p.length - 3], hi, p[p.length - 1])
    bounds.getBoundingSphere((g.boundingSphere ??= new T.Sphere()))
    // addGeometry immediately copies all fields and bounds out of scratch.
    mesh.addInstance(mesh.addGeometry(g))
  }
  return mesh
}

// A broad water layer often has only a narrow canal through the centre.
// Remap only referenced vertices. Preserve fractional bank distance where
// land meets water. Distances beyond the shader's 5 m ramp are saturated.
export function waterGeometry(levels: Float32Array, shore: Float32Array, pool: Uint16Array, count: number) {
  const map = new Uint16Array(vertices)
  let used = 0
  for (let i = 0; i < count; i++) {
    const id = pool[i]
    if (!map[id]) map[id] = ++used
    pool[i] = map[id] - 1
  }
  const coords = new Float32Array(used * 3),
    bank = new Int8Array(used)
  for (let i = 0; i < vertices; i++) {
    const j = map[i] - 1
    if (j < 0) continue
    for (let c = 0; c < 3; c++) coords[j * 3 + c] = levels[i * 3 + c]
    bank[j] = Math.round(Math.max(-127, Math.min(127, shore[i] * 21)))
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(coords, 3))
  g.setAttribute('bank', new T.BufferAttribute(bank, 1))
  g.setIndex(new T.BufferAttribute(pool.slice(0, count), 1))
  return g
}

// Quantize the smaller banks, shoulders and tunnel covers after the last
// border interpolation, as on the main terrain. Retain float positions.
export function packGround(g: T.BufferGeometry) {
  const { normal, color } = g.attributes
  const direction = new Int8Array(normal.count * 3)
  const tint = new Uint8Array(direction.length)
  for (let i = 0; i < direction.length; i++) {
    direction[i] = Math.round(Math.max(-1, Math.min(1, normal.array[i])) * 127)
    tint[i] = Math.round(Math.max(0, Math.min(1, color.array[i])) * 255)
  }
  g.setAttribute('normal', new T.BufferAttribute(direction, 3, true))
  g.setAttribute('color', new T.BufferAttribute(tint, 3, true))
}
