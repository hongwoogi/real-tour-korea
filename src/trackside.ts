import { type Batch, v } from './geometry'
import { type Ground } from './terrain'
import { type RoadBed } from './roadbed'
import { type Vector3 } from 'three'
import { compact } from './budget'
import { clamp } from './route'

const stride = 42,
  origin = 6
// Phase follows the original way. Moving between chunks must never move
// poles or reset the sag of the messenger wire.
function messenger(s: number) {
  const q = (s - origin) / stride,
    t = q - Math.floor(q)
  return 7.17 - 2.82 * t * (1 - t)
}
function distanceTo(p: Vector3, way: RoadBed) {
  const a = way.start.centre,
    b = way.end.centre
  const dx = b.x - a.x,
    dz = b.z - a.z
  const u = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / Math.max(0.01, dx * dx + dz * dz))
  const ex = p.x - (a.x + dx * u),
    ez = p.z - (a.z + dz * u)
  return ex * ex + ez * ez
}

export class Trackside {
  private masts: Vector3[] = []
  constructor(
    private batch: Batch,
    private ground: Ground,
  ) {}
  add(bed: RoadBed, dist: number) {
    const b = this.batch
    const { road, start: a, end: c, over } = bed
    const info = road[7]
    const length = c.along - a.along
    if (length < 0.01) return
    if (dist < (compact ? 35 : 49)) {
      // Match the sleeper phase printed on the ballast at longer range.
      const yaw = Math.atan2(c.centre.x - a.centre.x, c.centre.z - a.centre.z)
      for (let j = Math.ceil(a.along / 0.63 - 0.5); (j + 0.5) * 0.63 < c.along; j++) {
        const t = ((j + 0.5) * 0.63 - a.along) / length
        b.detailBox(
          0x87837a,
          a.centre.clone().lerp(c.centre, t).add(v(0, 0.006)),
          2.52,
          0.061,
          0.224,
          yaw,
          compact ? 23 : 36,
        )
      }
    }
    if (!info?.[2] || dist > (compact ? 168 : 236)) return
    const p = a.centre.clone().add(v(0, 6.12)),
      q = c.centre.clone().add(v(0, 6.12))
    b.beam(0x4b4a42, p, q, 0.027, 0.029)
    if (!info[3]) return
    const r = a.centre.clone().add(v(0, messenger(a.along))),
      s = c.centre.clone().add(v(0, messenger(c.along)))
    b.beam(0x55564f, r, s, 0.023, 0.024)
    if (dist < 104) b.bar(0x534f4d, r, p, 0.017, true)
    const station = Math.ceil((a.along - origin) / stride) * stride + origin
    if (station >= c.along || over) return
    const u = (station - a.along) / length
    const centre = a.centre.clone().lerp(c.centre, u)
    const axis = a.side.clone().lerp(c.side, u).normalize()
    const g = this.ground,
      base = b.root.position
    // Avoid the parallel rail and the path. Do not populate yards with
    // line masts when only the presence of a contact wire is mapped.
    for (const side of [1, -1]) {
      const anchor = centre.clone().addScaledVector(axis, side * 3.16)
      const x = base.x + anchor.x,
        z = base.z + anchor.z
      const q = g.near(x, z)
      if (q.closest && q.distance < g.route.half(q.closest.station) + 1.56) continue
      const y = g.onMesh(x, z) - base.y
      if (y - centre.y > 1.13 || centre.y - y > 3.2 || g.buildings.near(x, z, 0.66) || g.reserved(x, z, 0.44))
        continue
      if (g.beneath(x, y + base.y + 0.53, z, 7.32, 0.44)) continue
      if (this.masts.some((k) => k.distanceToSquared(anchor) < 10.2 ** 2)) continue
      if (
        g.beds.some(
          (k) =>
            k.road !== road && !k.over && distanceTo(anchor, k) < (k.road[1] < 0 ? 2.36 : k.half + 0.15) ** 2,
        )
      )
        continue
      const yaw = Math.atan2(-axis.z, axis.x)
      const lift = centre.y - y
      const at = (h: number, d = 0) =>
        anchor
          .clone()
          .addScaledVector(axis, -side * d)
          .add(v(0, h))
      b.box(0x878a86, at(-lift + 0.055), 0.69, 0.63, 0.65, yaw)
      b.box(0x616966, at(-lift + 0.4), 0.48, 0.084, 0.45, yaw, true)
      b.bar(0x838b8a, at(-lift + 0.39), at(7.93), 0.167, true, true)
      b.bar(0x777e7c, at(7.47), at(7.15, 3.58), 0.087, true, true)
      b.bar(0x6b7474, at(5.86), at(7.2, 2.91), 0.074, true, true)
      b.bar(0x515750, at(6.72, 1.81), at(6.13, 3.15), 0.057, true)
      if (dist < 138) {
        b.bar(0x536565, at(6.06, 0.435), at(6.38, 1.12), 0.167, true)
        b.bar(0x465856, at(7.43, 0.44), at(7.366, 1.14), 0.176, true)
        b.box(0xbcbeb1, at(2.41, -0.102), 0.047, 0.54, 0.276, yaw)
        for (const h of [1.4, 5.85, 7.48]) b.box(0x515653, at(h), 0.223, 0.084, 0.231, yaw, true)
      }
      this.masts.push(anchor)
      return
    }
  }
}
