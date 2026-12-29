import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { StreetInfo } from './atlas'
import { type Batch, v } from './geometry'
import { lampPower } from './lamp-survey'
import { clamp, lerp } from './route'
import type { Ground } from './terrain'
import { compact } from './budget'

// A single instanced mast, including the optical window. The drawing
// dimensions and warm LED colour are estimates, not municipal attributes.
function mast() {
  const parts: T.BufferGeometry[] = []
  function part(geo: T.BufferGeometry, colour: number, lens = false) {
    const n = geo.getAttribute('position').count
    const c = new T.Color(colour),
      rgb = new Uint8Array(n * 3)
    for (let i = 0; i < n; i++) rgb.set([255 * c.r, 255 * c.g, 255 * c.b], 3 * i)
    geo.setAttribute('color', new T.Uint8BufferAttribute(rgb, 3, true))
    geo.setAttribute('lens', new T.Uint8BufferAttribute(new Uint8Array(n).fill(+lens), 1))
    parts.push(geo)
  }
  const up = v(0, 1, 0)
  function tube(a: T.Vector3, b: T.Vector3, r: number, r2: number, colour = 0x8e9799) {
    const g = new T.CylinderGeometry(r2, r, a.distanceTo(b), 9, 1, true)
    g.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()))
    const mid = a.clone().lerp(b, 0.5)
    part(g.translate(mid.x, mid.y, mid.z), colour)
  }
  part(new T.BoxGeometry(0.36, 0.16, 0.36).translate(0, 0.07, 0), 0x525b5e)
  tube(v(0), v(0, 0.87), 0.159, 0.128, 0x687377)
  tube(v(0, 0.85), v(0, 8.6), 0.108, 0.058)
  tube(v(0, 8.56), v(0, 9.13, 0.18), 0.061, 0.051)
  tube(v(0, 9.1, 0.15), v(0, 9.53, 0.65), 0.052, 0.049)
  tube(v(0, 9.51, 0.61), v(0, 9.93, 2.1), 0.05, 0.042)
  part(new T.BoxGeometry(0.484, 0.174, 1.11).rotateX(-0.102).translate(0, 9.97, 2.38), 0x646e72)
  part(new T.BoxGeometry(0.424, 0.067, 0.85).rotateX(-0.102).translate(0, 9.873, 2.445), 0xdedfd7, true)
  const geometry = mergeGeometries(parts)
  const material = new T.MeshStandardMaterial({ metalness: 0.46, roughness: 0.44, vertexColors: true })
  material.name = '서울시 도로 가로등'
  material.userData.variant = 'seoul-led'
  material.onBeforeCompile = (s) => {
    s.uniforms.lampPower = lampPower
    s.vertexShader =
      'attribute float lens; varying float emitting;\n' +
      s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nemitting=lens;')
    s.fragmentShader =
      'varying float emitting;uniform float lampPower;\n' +
      s.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=lampPower*emitting*vec3(18.,14.,9.);',
      )
  }
  return { geometry, material }
}

const fixture = mast()
type Row = { centre: T.Vector3; side: T.Vector3; elevation: number[] }
type Choice = {
  x: number
  z: number
  id: string
  score: number
  where?: T.Vector3
  dir?: T.Vector3
  street?: StreetInfo
  deck?: boolean
  shift?: number
}
type Pool = { x: number; z: number; y: number }
const cell = (x: number, z: number) => x * 65536 + z
const grid = (n: number) => Math.floor(n / 32)
const maxShift = 4.25

// Keep the spatial search local to the landscape build. Each light is
// matched to a kerb from the very road cross-sections sent to WebGL.
export class StreetLights {
  private cells = new Map<number, Choice[]>()
  private pools = new Map<number, Pool[]>()
  private base: T.Vector3
  constructor(
    private batch: Batch,
    private ground: Ground,
  ) {
    const base = (this.base = batch.root.position)
    for (const tile of ground.route.atlas.local) {
      if (!tile.lampSurvey) continue
      for (const lamp of tile.lampSurvey.near(base.x, base.z, compact ? 214 : 314)) {
        const x = lamp.x - base.x,
          z = lamp.z - base.z,
          k = cell(grid(x), grid(z))
        let items = this.cells.get(k)
        if (!items) this.cells.set(k, (items = []))
        items.push({ x, z, id: lamp.id, score: Infinity })
      }
    }
  }
  covered(p: T.Vector3) {
    if (!this.cells.size) return false
    const r = 13
    for (let x = grid(p.x - r); x <= grid(p.x + r); x++)
      for (let z = grid(p.z - r); z <= grid(p.z + r); z++) {
        if (this.cells.get(cell(x, z))?.some((c) => (c.x - p.x) ** 2 + (c.z - p.z) ** 2 < r * r)) return true
      }
    return false
  }
  edge(a: Row, b: Row, half: number, deck: boolean, info?: StreetInfo) {
    if (
      !this.cells.size ||
      !info ||
      half < 1.65 ||
      !['trunk', 'motorway', 'trunk_link', 'motorway_link', 'primary', 'primary_link', 'secondary'].includes(
        info[2],
      )
    )
      return
    for (const side of [-1, 1]) {
      const r = side * (half + 0.132),
        index = side < 0 ? 1 : 3
      const ax = a.centre.x + r * a.side.x,
        az = a.centre.z + r * a.side.z
      const bx = b.centre.x + r * b.side.x,
        bz = b.centre.z + r * b.side.z
      const dx = bx - ax,
        dz = bz - az,
        len = dx * dx + dz * dz
      if (len < 0.01) continue
      for (let i = grid(Math.min(ax, bx) - maxShift); i <= grid(Math.max(ax, bx) + maxShift); i++) {
        for (let j = grid(Math.min(az, bz) - maxShift); j <= grid(Math.max(az, bz) + maxShift); j++) {
          const candidates = this.cells.get(cell(i, j))
          if (!candidates) continue
          for (const item of candidates) {
            const k = clamp(((item.x - ax) * dx + (item.z - az) * dz) / len)
            const x = ax + dx * k,
              z = az + dz * k
            const error = (x - item.x) ** 2 + (z - item.z) ** 2
            if (error > maxShift ** 2) continue
            const named = info[1].length >= 3 && item.id.startsWith(info[1])
            const score = error - (named ? 2 : 0)
            if (score >= item.score) continue
            item.score = score
            item.shift = Math.sqrt(error)
            item.deck = deck
            item.street = info
            item.where = v(x, lerp(a.elevation[index], b.elevation[index], k), z)
            item.dir = a.side.clone().lerp(b.side, k).normalize().multiplyScalar(-side)
          }
        }
      }
    }
  }
  // On a stacked interchange an apparent kerb can be inside a second,
  // overlapping carriageway. Check the solid mast at the finished x/z
  // against every road layer before choosing among duplicate poles.
  private excludeConflicts(t: number[]) {
    if (!this.cells.size) return
    const inside = (p: T.Vector3, a: number, b: number, c: number) => {
      const x = p.x - t[a],
        z = p.z - t[a + 2]
      const dx = t[b] - t[a],
        dz = t[b + 2] - t[a + 2],
        ex = t[c] - t[a],
        ez = t[c + 2] - t[a + 2]
      const det = dx * ez - dz * ex
      if (Math.abs(det) < 1e-7) return false
      const u = (x * ez - z * ex) / det,
        v = (z * dx - x * dz) / det
      if (u < -0.0001 || v < -0.0001 || u + v > 1.0001) return false
      const height = t[a + 1] - p.y + u * (t[b + 1] - t[a + 1]) + v * (t[c + 1] - t[a + 1])
      return height > -0.68 && height < 11.4
    }
    // Ten vertices per segment, two paved strips. Exclude the outside
    // shoulders where a mast may legitimately stand.
    for (let offset = 0; offset < t.length; offset += 30) {
      const a = offset + 3,
        b = a + 6,
        c = a + 15,
        d = c + 6
      const x0 = grid(Math.min(t[a], t[b], t[c], t[d]) - maxShift)
      const x1 = grid(Math.max(t[a], t[b], t[c], t[d]) + maxShift)
      const z0 = grid(Math.min(t[a + 2], t[b + 2], t[c + 2], t[d + 2]) - maxShift)
      const z1 = grid(Math.max(t[a + 2], t[b + 2], t[c + 2], t[d + 2]) + maxShift)
      for (let i = x0; i <= x1; i++)
        for (let j = z0; j <= z1; j++) {
          const rows = this.cells.get(cell(i, j))
          if (!rows) continue
          for (const item of rows) {
            const p = item.where
            if (
              p &&
              (inside(p, a, a + 3, c) ||
                inside(p, c, a + 3, c + 3) ||
                inside(p, a + 3, b, c + 3) ||
                inside(p, c + 3, b, d))
            )
              item.where = undefined
          }
        }
    }
  }
  finish(...surfaces: number[][]) {
    for (const xyz of surfaces) this.excludeConflicts(xyz)
    const g = this.ground
    const sorted = Array.from(this.cells.values())
      .flat()
      .sort((a, b) => a.score - b.score)
    for (const item of sorted) {
      const { where: p, street, dir, id, deck, shift } = item
      if (!p || !street || !dir || shift == null) continue
      const x = p.x + this.base.x,
        y = p.y + this.base.y,
        z = p.z + this.base.z
      const { closest: q, distance } = g.near(x, z)
      const height = street[2] === 'trunk' || street[2] === 'motorway' ? 10.7 : 9
      if (q && distance < g.route.half(q.station) + 1.1 && y - q.y < 4.7 && q.y - y < height + 1.6) continue
      if (
        g.hasLamp(x, y, z, 4.2) ||
        g.buildings.near(x, z, 0.88) ||
        g.beneath(x, y + 0.72, z, height - 0.72, 0.41)
      )
        continue
      g.lights.push({ id, x, y, z, osm: street[0], height, deck: !!deck, shift })
      const scale = height * 0.1
      const matrix = new T.Matrix4()
        .makeRotationY(Math.atan2(dir.x, dir.z))
        .scale(v(scale, scale, scale))
        .setPosition(p)
      this.batch.modelMatrix(
        fixture.geometry,
        fixture.material,
        matrix,
        new T.Color(0xffffff),
        compact ? 208 : 297,
      )
      const cx = p.x + dir.x * 2.45 * scale,
        cz = p.z + dir.z * 2.45 * scale
      const light = { x: cx, z: cz, y: p.y }
      for (let i = grid(cx - 18); i <= grid(cx + 18); i++)
        for (let j = grid(cz - 18); j <= grid(cz + 18); j++) {
          const k = cell(i, j)
          let entries = this.pools.get(k)
          if (!entries) this.pools.set(k, (entries = []))
          entries.push(light)
        }
    }
  }
  // Store one byte per road vertex on illuminated roads. Attenuate using
  // the height of the road under the lamp, keeping the lower path dark.
  lighting(xyz: number[]) {
    if (!this.pools.size) return
    const out = new Uint8Array(xyz.length / 3)
    let any = false
    for (let i = 0; i < xyz.length; i += 3) {
      const x = xyz[i],
        y = xyz[i + 1],
        z = xyz[i + 2]
      const lights = this.pools.get(cell(grid(x), grid(z)))
      if (!lights) continue
      let sum = 0
      for (const light of lights) {
        const d = (x - light.x) ** 2 + (z - light.z) ** 2
        if (d >= 324 || Math.abs(y - light.y) > 2.7) continue
        sum += (1 - d / 324) ** 2 / (1 + d * 0.009)
      }
      if (sum > 0) {
        any = true
        out[i / 3] = Math.round(Math.min(1, sum) * 255)
      }
    }
    if (any) return new T.Uint8BufferAttribute(out, 1, true)
  }
}
