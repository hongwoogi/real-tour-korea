import * as T from 'three'
import { Batch, piece, v } from './geometry'
import { solid, canvasTexture, surfaces } from './assets'
import type { Ground } from './terrain'
import type { Feature } from './atlas'
import { clamp } from './route'

const aluminium = solid(0xb3c0c3, 0.44, 0.66)
const frame = solid(0x35474b, 0.37, 0.64)
const glass = new T.MeshStandardMaterial({
  color: 0x679c99,
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
  roughness: 0.21,
  metalness: 0.16,
})
const blue = solid(0x215681, 0.53, 0.12)
type Spot = { x: number; y: number; z: number; yaw: number }
type Offset = (x: number, y: number, z?: number) => T.Vector3

function plate(batch: Batch, p: T.Vector3, yaw: number, title: string, width: number, stop: string) {
  // Sign maps live only on the active landscape. release() disposes both
  // the geometry and the texture, including a cancelled landscape build.
  const texture = canvasTexture(320, 128, (c) => {
    c.fillStyle = '#f4f5ed'
    c.fillRect(0, 0, 320, 128)
    c.fillStyle = '#195882'
    c.fillRect(0, 0, 320, 41)
    c.fillStyle = '#fbfbf7'
    c.font = '700 24px Pretendard,sans-serif'
    c.fillText('버스정류장', 14, 29)
    c.font = '600 17px Pretendard,sans-serif'
    c.textAlign = 'right'
    c.fillText(stop, 304, 27, 156)
    c.textAlign = 'center'
    c.fillStyle = '#152935'
    c.font = '800 49px Pretendard,sans-serif'
    c.fillText(title, 160, 101, 291)
    c.fillStyle = '#1e9298'
    c.fillRect(0, 120, 320, 8)
  })
  const mat = new T.MeshStandardMaterial({ map: texture, roughness: 0.68 })
  const front = piece(batch.root, new T.PlaneGeometry(width, width * 0.4), mat, p)
  front.rotation.y = yaw
  front.castShadow = false
  front.userData.ownedSign = mat
}

function waitingArea(b: Batch, q: Offset, yaw: number, label: string, id: string, near: boolean) {
  // The back faces the trail. The shelter type is visible in the road view,
  // but its dimensions and details are estimates.
  b.box(surfaces.pavers, q(0, -0.39), 5.52, 0.78, 1.964, yaw)
  b.box(0x8b4b3d, q(0, 0.004), 5.34, 0.027, 1.874, yaw)
  for (const s of [-1, 1]) {
    for (const j of [-1, 1]) b.box(frame, q(s * 1.799, 1.194, j * 0.656), 0.107, 2.39, 0.121, yaw)
    b.box(glass, q(s * 1.799, 1.307), 0.024, 1.866, 1.22, yaw)
    b.box(glass, q(s * 0.9, 1.307, -0.656), 1.72, 1.874, 0.021, yaw)
    for (const y of [0.34, 1.09, 2.222]) {
      b.box(y === 1.09 ? aluminium : frame, q(s * 1.799, y), 0.074, 0.055, 1.32, yaw)
      b.box(y === 1.09 ? aluminium : frame, q(s * 0.9, y, -0.659), 1.81, 0.055, 0.074, yaw)
    }
    b.box(frame, q(s * 0.984, 0.229, -0.28), 0.122, 0.464, 0.446, yaw)
  }
  b.box(frame, q(0, 1.186, -0.655), 0.081, 2.37, 0.117, yaw)
  for (let i = -2; i <= 2; i++)
    b.box(surfaces.timber, q(0, 0.491, -0.28 + i * 0.086), 2.677, 0.069, 0.076, yaw)
  b.box(surfaces.timber, q(0, 0.825, -0.499), 2.68, 0.217, 0.078, yaw)
  b.box(frame, q(0, 2.382), 3.95, 0.186, 1.683, yaw)
  b.box(aluminium, q(0, 2.505), 4.015, 0.066, 1.73, yaw)
  b.box(blue, q(0, 2.24, 0.819), 3.872, 0.15, 0.076, yaw)
  if (near) {
    const side = yaw + Math.PI / 2
    b.box(blue, q(1.851, 1.87, 0), 0.063, 0.417, 0.995, yaw)
    b.box(blue, q(-1.851, 1.87, 0), 0.063, 0.417, 0.995, yaw)
    for (const s of [-1, 1])
      plate(b, q(s * 1.892, 1.87, 0), s === 1 ? side : side + Math.PI, label, 0.951, id)
    b.shadow(q(0, 0.024), 3.57, 1.34, yaw, 0.31, 0.35)
  }
}

function choose(g: Ground, feature: Feature): Spot | undefined {
  const [, x, z, , , , , , , ref] = feature
  const [id, , along] = ref!
  const shelter = id === 'CHB272032032'
  const origin = g.origin
  const { closest } = g.near(x, z)
  const path = g.route
  if (shelter) {
    const f = path.frame(along),
      p = f.offset(-2.981, 0.075)
    return { x: p.x, z: p.z, y: p.y, yaw: Math.atan2(-f.right.x, -f.right.z) }
  }
  const rx = x - origin.x,
    rz = z - origin.z
  const key = closest?.station ?? along
  const course = path.frame(key)
  let nx = course.right.x,
    nz = course.right.z
  let across = (x - course.p.x) * nx + (z - course.p.z) * nz
  let width = path.half(key)
  let best = Math.hypot(x - course.p.x, z - course.p.z) - width
  if (path.link(key).structure !== 0) best = Infinity
  for (const seg of g.beds) {
    if (seg.over || seg.road[1] < 2.6) continue
    const a = seg.start.centre,
      b = seg.end.centre
    if (Math.abs(rx - a.x) > 31 || Math.abs(rz - a.z) > 31) continue
    const dx = b.x - a.x,
      dz = b.z - a.z,
      length = Math.hypot(dx, dz)
    if (length < 0.08) continue
    const u = ((rx - a.x) * dx + (rz - a.z) * dz) / (length * length)
    const off = (rx - a.x) * (-dz / length) + (rz - a.z) * (dx / length)
    const error = Math.hypot(off, (u - clamp(u)) * length) - seg.half
    if (error >= best) continue
    best = error
    nx = -dz / length
    nz = dx / length
    across = off
    width = seg.half
  }
  if (best > 9) return
  const dir = across >= 0 ? 1 : -1
  const step = Math.max(0, width + 1.04 - Math.abs(across))
  const yaw = Math.atan2(-dir * nx, -dir * nz)
  for (const delta of [0, 0.63, 1.23, 1.88, 2.48, 3.24, 4.01, 4.63]) {
    const shift = step + delta
    if (shift > 5) break
    const u = x + nx * dir * shift,
      w = z + nz * dir * shift
    const q = g.point(u, w)
    const near = g.near(u, w).closest
    if (
      q.bank < 0.5 ||
      (near && q.distance < path.half(near.station) + 1.22) ||
      g.reserved(u, w, 0.88) ||
      g.buildings.near(u, w, 0.84) ||
      g.connections.occupies(u, w, 0.49) ||
      g.plots.occupy(u, w)
    )
      continue
    const h = g.onMesh(u, w)
    const y =
      near && q.distance < path.half(near.station) + 3.02 && !near.span ? Math.max(h, near.y - 0.121) : h
    if (g.beneath(u, h, w, 2.9, 0.41)) continue
    return { x: u, y, z: w, yaw }
  }
}

export function busStops(b: Batch, g: Ground) {
  const base = b.root.position
  for (const tile of g.route.atlas.local)
    for (const entry of tile.features) {
      const [, x, z, , , , , , , ref] = entry
      if (!ref || ref[0] !== ref[5]) continue
      const distance = Math.hypot(x - base.x, z - base.z)
      if (distance > 303 || g.stops.some((a) => (x - a.x) ** 2 + (z - a.z) ** 2 < 4.5 ** 2)) continue
      const p = choose(g, entry)
      if (!p) continue
      const shelter = ref[0] === 'CHB272032032',
        label = entry[4]!
      const { yaw } = p,
        c = Math.cos(yaw),
        s = Math.sin(yaw)
      const q: Offset = (u, y, w = 0) =>
        v(p.x - base.x + c * u + s * w, p.y - base.y + y, p.z - base.z - s * u + c * w)
      g.stops.push({ id: ref[0], x: p.x, z: p.z, shift: Math.hypot(x - p.x, z - p.z), shelter })
      if (shelter) {
        waitingArea(b, q, yaw, label, ref[0], distance < 178)
        continue
      }
      b.box(surfaces.pier, q(0, -0.267), 0.24, 0.697, 0.253, yaw)
      b.bar(aluminium, q(0, -0.09), q(0, 2.416), 0.044)
      b.box(blue, q(0, 2.235), 0.793, 0.343, 0.074, yaw)
      b.box(blue, q(0, 1.385), 0.263, 0.685, 0.086, yaw)
      b.box(0xdee2dd, q(0, 1.374, 0.049), 0.232, 0.599, 0.021, yaw)
      if (distance < 145) plate(b, q(0, 2.235, 0.041), yaw, label, 0.753, ref[0])
    }
}
