import { packGround } from './ground-patches'
import * as T from 'three'
import { coveredLimits, crossSection } from './bore'
import { clamp, lerp } from './route'
import type { Ground } from './terrain'

const ease = (v: number) => {
  const t = clamp(v)
  return t * t * (3 - 2 * t)
}
const bin = (x: number, z: number) => Math.floor(x / 12) * 4096 + Math.floor(z / 12)
const columns = [
  -34, -30, -26, -22, -18, -15, -12, -9, -6, -4, -2, -1, 0, 1, 2, 4, 6, 9, 12, 15, 18, 22, 26, 30, 34,
]

// A tunnel has two surfaces at the same horizontal position. The floor and
// its approaches retain the cycle profile. A second surface closes the DEM
// above the bore, turning down only at a portal or at the edge of the cut.
export class TunnelHill {
  private cells = new Map<number, number[]>()
  private pos: Float32Array
  private index: Uint16Array
  constructor(
    private origin: T.Vector3,
    geometry: T.BufferGeometry,
  ) {
    this.pos = geometry.attributes.position.array as Float32Array
    this.index = geometry.index!.array as Uint16Array
    const p = this.pos
    for (let i = 0; i < this.index.length; i += 3) {
      const a = this.index[i] * 3,
        b = this.index[i + 1] * 3,
        c = this.index[i + 2] * 3
      const x0 = Math.floor(Math.min(p[a], p[b], p[c]) / 12),
        x1 = Math.floor(Math.max(p[a], p[b], p[c]) / 12)
      const z0 = Math.floor(Math.min(p[a + 2], p[b + 2], p[c + 2]) / 12),
        z1 = Math.floor(Math.max(p[a + 2], p[b + 2], p[c + 2]) / 12)
      for (let x = x0; x <= x1; x++)
        for (let z = z0; z <= z1; z++) {
          const key = x * 4096 + z
          let cell = this.cells.get(key)
          if (!cell) this.cells.set(key, (cell = []))
          cell.push(i)
        }
    }
  }
  // Anchor trees on the very triangles the camera sees, also at a steep
  // entrance where evaluating the source grid again could leave a trunk aloft.
  elevation(worldX: number, worldZ: number, base: number) {
    const x = worldX - this.origin.x,
      z = worldZ - this.origin.z
    const cell = this.cells.get(bin(x, z))
    if (!cell) return base
    const p = this.pos,
      t = this.index
    for (const i of cell) {
      const a = t[i] * 3,
        b = t[i + 1] * 3,
        c = t[i + 2] * 3
      const u = x - p[a],
        v = z - p[a + 2],
        dx = p[b] - p[a],
        dz = p[b + 2] - p[a + 2],
        ex = p[c] - p[a],
        ez = p[c + 2] - p[a + 2]
      const det = dx * ez - dz * ex
      if (Math.abs(det) < 1e-8) continue
      const s = (u * ez - v * ex) / det
      if (s < 0 || s > 1) continue
      const w = (v * dx - u * dz) / det
      if (w >= 0 && s + w <= 1)
        return Math.max(base, this.origin.y + p[a + 1] * (1 - s - w) + p[b + 1] * s + p[c + 1] * w)
    }
    return base
  }
}

export function* tunnelHills(root: T.Group, ground: Ground, soil: T.MeshStandardMaterial) {
  const { route, centre } = ground
  const origin = root.position
  for (const link of route.links) {
    if (
      link.structure !== 2 ||
      link.end - link.start < 100 ||
      link.start > centre + 650 ||
      link.end < centre - 650
    )
      continue
    const { start, end, shared } = coveredLimits(route, link)
    const vertices: number[] = [],
      faces: number[] = [],
      colors: number[] = [],
      data: number[] = []
    const n = Math.ceil((end - start) / 3.2),
      cols = columns.length
    for (let j = 0; j <= n; j++) {
      if (j % 13 === 0) yield
      const m = lerp(start + 0.38, end - 0.38, j / n),
        frame = route.frame(m)
      const { center, width, height } = crossSection(route, m, frame, shared)
      const depth = Math.min(m - start, end - m) - 0.38
      const slope = ease(depth / 21)
      const cap = width + 1.22
      for (let i = 0; i < cols; i++) {
        const c = columns[i]
        // Dense points over the vault. The outer edges sink into the same
        // graded triangles as the nearby road, even at an oblique heading.
        const r = Math.abs(c) <= 2 ? c * cap * 0.5 : c + Math.sign(c) * (cap - 2)
        const pt = frame.offset(center + r)
        const base = ground.onMesh(pt.x, pt.z),
          sample = route.atlas.sample(pt.x, pt.z)
        const above = Math.max(0, Math.abs(r) - cap)
        const portal = frame.p.y + height + 1.33
        const clearance = portal - 0.24 - 0.57 * above
        const hill = Math.max(clearance, sample.bed)
        const mouth = lerp(portal, base - 0.32, ease(above / 6.6))
        const blend = 1 - ease((Math.abs(r) - 22) / 11)
        const y = lerp(mouth, lerp(base - 0.45, hill, blend), slope)
        const shade = clamp(0.82 + 0.118 * Math.sin(pt.x * 1.39 + pt.z * 0.75) + 0.14 * Math.sin(pt.z * 0.32))
        vertices.push(pt.x - origin.x, y - origin.y, pt.z - origin.z)
        colors.push(0.102 * shade, 0.145 * shade, 0.048 * shade)
        data.push(255, 148, 0, 0)
        if (j > 0 && i > 0) {
          const k = j * cols + i
          faces.push(k - cols - 1, k - cols, k - 1, k - cols, k, k - 1)
        }
      }
    }
    // Close the two sloped wings beside each concrete headwall down to
    // the lower ground. A vertical face gets its own rock normal and UVs.
    for (const endFace of [false, true])
      for (const side of [-1, 1]) {
        const first = vertices.length / 3
        for (let k = 2; k <= 10; k++) {
          const j = (endFace ? n * cols : 0) + Math.floor(cols / 2) + side * k
          const x = vertices[3 * j],
            y = vertices[3 * j + 1],
            z = vertices[3 * j + 2]
          const base = ground.onMesh(x + origin.x, z + origin.z) - origin.y
          const a = first + (k - 2) * 2
          vertices.push(x, y, z, x, Math.min(base - 1, y - 0.12), z)
          colors.push(0.097, 0.14, 0.063, 0.048, 0.062, 0.03)
          data.push(200, 100, 0, 0, 200, 64, 0, 0)
          if (k > 2) {
            if (side > 0 !== endFace) faces.push(a - 2, a - 1, a, a, a - 1, a + 1)
            else faces.push(a - 2, a, a - 1, a, a + 1, a - 1)
          }
        }
      }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.setAttribute('groundData', new T.Uint8BufferAttribute(data, 4, true))
    geo.setIndex(faces)
    geo.computeVertexNormals()
    packGround(geo)
    const hill = new T.Mesh(geo, soil)
    hill.name = 'cover:' + (shared?.name || link.name)
    hill.castShadow = hill.receiveShadow = true
    root.add(hill)
    ground.hills.push(new TunnelHill(origin, geo))
    yield
  }
}
