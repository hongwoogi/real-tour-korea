import * as T from 'three'
import { Batch, piece, v, up, surface } from './geometry'
import { drapeFaces } from './drape'
import { canvasTexture, solid, surfaces } from './assets'
import type { Ground } from './terrain'
import type { CityFacility } from './atlas'

const steel = solid(0xb1bbb7, 0.36, 0.65)
const glass = solid(0x3d5053, 0.21, 0.24)
type Point = (x: number, y: number, z: number) => T.Vector3
function panel(batch: Batch, p: T.Vector3, yaw: number, title: string, subtitle: string, green: boolean) {
  const map = canvasTexture(384, 128, (c) => {
    c.fillStyle = green ? '#137450' : '#1e4057'
    c.fillRect(0, 0, 384, 128)
    c.fillStyle = '#fcfaf1'
    c.textAlign = 'center'
    c.font = '720 52px Pretendard,sans-serif'
    c.fillText(title, 192, 61, 350)
    c.font = '560 32px Pretendard,sans-serif'
    c.fillText(subtitle, 192, 105, 356)
  })
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.48 })
  const sign = piece(batch.root, new T.PlaneGeometry(1.23, 0.41), mat, p)
  sign.rotation.y = yaw
  sign.userData.ownedSign = mat
}

// Drape the station apron over the same triangles as the visible
// embankment. Clip to its footprint, without extending a path to the road.
function apron(b: Batch, g: Ground, q: Point, yaw: number, halfWidth: number, depth: number) {
  const o = b.root.position
  const a = Math.round(o.x / 64) * 64,
    c = Math.round(o.z / 64) * 64
  const corners = [
    [-1, -1],
    [-1, 1],
    [1, 1],
    [1, -1],
  ].map(([u, w]) => {
    const p = q(u * halfWidth, 0, w * depth).add(o)
    return new T.Vector2(p.x, p.z)
  })
  const pos: number[] = [],
    uv: number[] = [],
    index: number[] = []
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  const draw = (points: number[], reverse: boolean) => {
    const begin = pos.length / 3
    for (let i = 0; i < points.length; i += 2) {
      const x = points[i],
        z = points[i + 1]
      pos.push(x - o.x, g.onMesh(x, z) - o.y + 0.029, z - o.z)
      const u = x - corners[0].x,
        w = z - corners[0].y
      uv.push((u * cos - w * sin) * 0.31, (w * cos + u * sin) * 0.31)
      if (i >= 4) {
        const k = begin + i / 2
        if (reverse) index.push(begin, k, k - 1)
        else index.push(begin, k - 1, k)
      }
    }
  }
  // Only two input faces, both within 8 m of the survey coordinate.
  for (const _ of drapeFaces(
    corners,
    [
      [0, 1, 2],
      [0, 2, 3],
    ],
    a,
    c,
    320,
    draw,
  )) {
    /* bounded work */
  }
  if (index.length) surface(b.root, pos, uv, index, surfaces.pavers).name = '공공자전거 거치대 바닥'
}

// One physical dock per installation slot. Values from the inventory have
// no live bike counts. Sample the bed along each row on sloping riverbanks.
function station(
  b: Batch,
  q: Point,
  yaw: number,
  survey: CityFacility,
  bed: (x: number, z: number) => number,
  close: boolean,
) {
  const [name, , , number, mode, capacity] = survey
  const lcd = mode === 'LCD',
    lanes = capacity > 16 ? 2 : 1,
    across = Math.ceil(capacity / lanes)
  const paint = lcd ? 0x677274 : 0x348867
  const h = lcd ? 0.94 : 0.69
  for (let i = 0; i < capacity; i++) {
    const row = i < across ? 0 : 1
    const a = ((i % across) - (across - 1) * 0.5) * 0.59,
      d = lanes === 1 ? 0 : (row - 0.5) * 2.52
    const y = bed(a, d),
      sign = row ? 1 : -1
    b.box(surfaces.concrete, q(a, y - 0.046, d), 0.588, 0.237, 0.78, yaw)
    const post = a - 0.128
    b.box(steel, q(post, y + h * 0.5, d), 0.095, h, 0.133, yaw)
    b.box(paint, q(post, y + h - 0.092, d), 0.121, 0.243, 0.153, yaw)
    if (close) {
      b.detailBox(0xe2ecdd, q(post, y + h + 0.024, d), 0.125, 0.028, 0.16, yaw, 53)
      b.detailBox(0x192923, q(post, y + h - 0.075, d - sign * 0.079), 0.07, 0.078, 0.014, yaw, 52)
      for (const off of [-0.068, 0.068]) {
        b.detailBox(0x858e8f, q(a + off, y + 0.128, d), 0.024, 0.039, 0.62, yaw, 60)
        b.detailBox(0x959f9e, q(a + off, y + 0.218, d + sign * 0.295), 0.024, 0.204, 0.025, yaw, 58)
      }
    }
  }
  const a = -(across - 1) * 0.295 - 0.61,
    y = bed(a, 0.27)
  b.box(0x343d3e, q(a, y + 1.17, 0.27), 0.117, 2.62, 0.132, yaw)
  b.box(steel, q(a, y + 2.28, 0.39), 1.27, 0.453, 0.085, yaw)
  if (close) panel(b, q(a, y + 2.28, 0.437), yaw, '따릉이  ' + number, name, true)
}

function riverside(b: Batch, q: Point, yaw: number, base: number, low: number, door: number, close: boolean) {
  // Raised modular block. The size, cladding and placement of doors
  // are illustrative. Public data records only a facility location.
  b.box(surfaces.formwork, q(0, (base + low) * 0.5 - 0.12, 0), 5.05, base - low + 0.24, 2.64, yaw)
  b.box(0x485055, q(0, base - 0.02, 0), 5.55, 0.24, 3.21, yaw)
  b.box(0xd6d4c8, q(0, base + 1.362, 0), 5.28, 2.59, 2.75, yaw)
  b.box(0x33434c, q(0, base + 2.67, 0), 5.72, 0.198, 3.16, yaw)
  b.box(steel, q(0, base + 2.791, 0), 5.76, 0.046, 3.24, yaw)
  b.box(0x224858, q(0, base + 2.34, 1.385), 5.31, 0.504, 0.056, yaw)
  b.box(surfaces.deck, q(0, base + 0.029, 1.69), 5.54, 0.158, 1.18, yaw)
  if (close) panel(b, q(0, base + 2.347, 1.421), yaw, '화장실', 'RESTROOM', false)
  const rise = base + 0.108 - door
  const n = Math.min(7, Math.max(1, Math.ceil(rise / 0.186)))
  for (let i = 0; i < n; i++) {
    const h = rise * (1 - (i + 1) / (n + 1))
    b.box(0x7f776c, q(0, door + h * 0.5 - 0.1, 2.33 + i * 0.247), 4.28, h + 0.21, 0.26, yaw)
  }
  for (const s of [-1, 1]) {
    b.box(0x394240, q(s * 1.625, base + 1.084, 1.398), 1.018, 2.016, 0.064, yaw)
    b.box(0x84898a, q(s * 1.625, base + 1.084, 1.447), 0.914, 1.963, 0.058, yaw)
    b.box(glass, q(s * 1.625, base + 1.69, 1.489), 0.69, 0.425, 0.026, yaw)
    b.box(0x3a484b, q(s * 2.65, base + 2.25, 0), 0.063, 0.428, 2.33, yaw)
    b.bar(
      steel,
      q(s * 2.23, door, 2.43 + (n - 1) * 0.247),
      q(s * 2.23, door + 0.924, 2.43 + (n - 1) * 0.247),
      0.038,
    )
    b.bar(steel, q(s * 2.23, base, 2.02), q(s * 2.23, base + 1.027, 2.02), 0.038)
    b.bar(steel, q(s * 2.23, base + 1.027, 2.02), q(s * 2.23, door + 0.924, 2.43 + (n - 1) * 0.247), 0.036)
    if (close) {
      b.detailBox(0x353733, q(s * 1.31, base + 1.03, 1.509), 0.039, 0.33, 0.06, yaw, 67)
      for (let i = 0; i < 5; i++)
        b.detailBox(0x68787b, q(s * 2.715, base + 2.07 + i * 0.087, 0), 0.073, 0.044, 2.37, yaw, 70)
      for (let i = 0; i < 6; i++)
        b.detailBox(
          i % 2 ? 0x886140 : 0x937253,
          q(s * (0.074 + i * 0.154), base + 1.12, 1.421),
          0.146,
          1.97,
          0.088,
          yaw,
          81,
        )
    }
  }
}

export function cityServices(batch: Batch, g: Ground, high: boolean) {
  if (g.centre < 18800 || g.centre > 71600) return
  const origin = batch.root.position
  for (const tile of g.route.atlas.local)
    for (const [kind, x, z, , , , , , survey] of tile.features) {
      if (!survey) continue
      const [name, , , id, mode, capacity] = survey
      const rental = kind === 'rental'
      if (!rental && (mode !== '공공개방' || !name.includes('한강공원'))) continue
      const dist = Math.hypot(x - origin.x, z - origin.z)
      if (dist > (high ? 243 : 197)) continue
      const extent = 0.295 * (capacity > 16 ? Math.ceil(capacity / 2) : capacity) + 1.17
      const depth = capacity > 16 ? 2.31 : 1.22
      const radius = rental ? Math.hypot(extent, depth) : 4.64
      const { closest, distance } = g.near(x, z)
      if (closest && distance < g.route.half(closest.station) + radius + 1.35) continue
      if (
        g.reserved(x, z, radius + 1.05) ||
        g.buildings.near(x, z, radius) ||
        g.connections.occupies(x, z, radius)
      )
        continue
      if (g.plots.occupy(x, z) || g.point(x, z).bank < radius + 0.2) continue
      const forward = closest ? Math.atan2(closest.x - x, closest.z - z) : 0
      const base = v(x, 0, z).sub(origin)
      const q = (u: number, h: number, d: number) => v(u, h, d).applyAxisAngle(up, forward).add(base)
      const bed = (u: number, d: number) => {
        const p = q(u, 0, d)
        return g.onMesh(p.x + origin.x, p.z + origin.z)
      }
      const heights = [bed(0, 0), bed(-2.53, -1.35), bed(-2.53, 1.35), bed(2.53, -1.35), bed(2.53, 1.35)]
      const low = Math.min(...heights),
        top = Math.max(...heights)
      if (top - low > (rental ? 1.88 : 1.32) || g.beneath(x, top, z, 3.57, radius)) continue
      const close = dist < 181
      if (rental) {
        apron(batch, g, q, forward, extent, depth)
        station(batch, q, forward, survey, bed, close)
      } else {
        const door = bed(0, 2.85)
        if (door > top + 0.08 || door < top - 1.18) continue
        riverside(batch, q, forward, top + 0.107, low, door, close)
      }
      g.city.push({ x, z, id, radius, kind })
    }
}
