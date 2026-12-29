import * as T from 'three'
import { type Batch, up, v } from './geometry'
import type { Ground } from './terrain'
import type { CrossingWay } from './route'
import { surfaces } from './assets'

// The first and last cuts are measured on the route axis. Keep the median
// clear between two carriageways, even when they share a single OSM way.
type Band = (
  material: T.Material,
  left: number,
  right: number,
  yl: number,
  yr: number,
  period: number,
  from: number,
  to: number,
  physical?: number,
) => void
export function crosswalkSurface(
  band: Band,
  groups: CrossingWay[],
  start: number,
  begin: number,
  end: number,
  half: number,
  mat: T.Material,
  period: number,
) {
  let cursor = begin
  for (const group of groups) {
    if (group.end <= start + begin || group.start >= start + end) continue
    for (const [left, right] of group.paint) {
      const a = Math.max(cursor, left - start),
        b = Math.min(end, right - start)
      if (a >= b) continue
      if (a > cursor) band(mat, -half, half, 0, 0, period, cursor, a)
      band(group.mode === 'cycle' ? surfaces.road : surfaces.asphalt, -half, half, 0, 0, 4.41, a, b)
      cursor = b
    }
  }
  if (cursor < end) band(mat, -half, half, 0, 0, period, cursor, end)
}

const lens = new T.MeshStandardMaterial({
  color: 0x6df3bd,
  emissive: 0x28be7c,
  emissiveIntensity: 1.28,
  roughness: 0.4,
})
function signal(batch: Batch, ground: Ground, base: T.Vector3, m: number, dir: number, near: boolean) {
  // The presence of a light is mapped. Its mounting side, height and
  // phase are illustrative. Leave out the post if the corner is occupied.
  const { route } = ground,
    head = route.frame(m).yaw + (dir < 0 ? Math.PI : 0)
  for (const side of [dir, -dir])
    for (const d of [1.28, 2.25, 3.28, 4.57]) {
      const station = m + dir * d
      const f = route.frame(station)
      const q = f.offset(
        side * (route.half(station) + (side < 0 && route.link(station).segregated ? 3.2 : 0.94)),
      )
      const { x, z } = q
      if (
        ground.connections.occupies(x, z, 0.45) ||
        ground.reserved(x, z, 1.2) ||
        ground.buildings.near(x, z, 1) ||
        ground.near(x, z).distance < route.half(station) + 0.4 ||
        ground.hasLamp(x, q.y, z, 1.04) ||
        ground.beneath(x, q.y, z, 3.7, 0.42)
      )
        continue
      const y = ground.onMesh(x, z)
      if (Math.abs(y - q.y) > 1.41 || route.atlas.sample(x, z).bank < 0.2) continue
      const foot = q.clone().sub(base)
      const p = (a: number, b: number, c = 0) => v(a, b, c).applyAxisAngle(up, head).add(foot)
      const bottom = Math.min(y - q.y - 0.1, -0.42)
      batch.bar(0x939d99, p(0, bottom), p(0, 3.18), 0.074, false, true)
      batch.bar(0x525b55, p(0, bottom), p(0, 0.38), 0.099)
      batch.box(0x293738, p(0, 2.71, 0.175), 0.45, 0.88, 0.24, head)
      for (const height of [2.51, 2.91]) {
        batch.bar(0x101d1c, p(0, height, 0.282), p(0, height, 0.313), 0.172)
        batch.box(0x242d2c, p(0, height + 0.177, 0.388), 0.395, 0.031, 0.222, head)
      }
      batch.bar(lens, p(0, 2.607, 0.314), p(0, 2.607, 0.326), near ? 0.025 : 0.088)
      if (near) {
        const light = (a: number, b: number, c: number, d: number) =>
          batch.bar(lens, p(a, 2.51 + b, 0.319), p(c, 2.51 + d, 0.319), 0.013)
        light(0.01, 0.069, -0.018, -0.006)
        light(0.008, 0.053, 0.07, 0.007)
        light(0.008, 0.053, -0.069, 0.018)
        light(-0.018, -0.004, 0.052, -0.095)
        light(-0.018, -0.004, -0.073, -0.103)
        batch.bar(0xdee0cc, p(0, 0.8), p(0, 0.88), 0.076)
      }
      return
    }
}

export function drawCrosswalks(
  band: Band,
  batch: Batch,
  ground: Ground,
  base: T.Vector3,
  start: number,
  stripe: T.Material,
  near: boolean,
) {
  for (const group of ground.connections.longitudinal) {
    if (group.end < start || group.start >= start + 64) continue
    for (const [a, b] of group.paint) {
      if (a >= start + 64 || b <= start) continue
      const half = ground.route.half((a + b) * 0.5)
      const n = Math.max(2, Math.round((b - a) / 0.94)),
        step = (b - a) / n
      // Phase is local to the complete crossing, not to the road chunk.
      // A block split by a chunk boundary is clipped on both sides.
      for (let j = 0; j < n; j++) {
        const from = Math.max(0, a + (j + 0.22) * step - start),
          to = Math.min(64, a + (j + 0.78) * step - start)
        if (from >= to) continue
        if (group.mode === 'foot') band(stripe, -half + 0.12, half - 0.12, 0.006, 0.006, 2.6, from, to, half)
        else
          for (const side of [-1, 1])
            band(stripe, side * (half - 0.06), side * (half - 0.36), 0.006, 0.006, 2.6, from, to, half)
      }
    }
    if (group.control !== 'traffic_signals') continue
    for (const dir of [-1, 1]) {
      const at = dir === 1 ? group.paint.at(-1)![1] : group.paint[0][0]
      if (at >= start && at < start + 64) signal(batch, ground, base, at, dir, near)
    }
  }
}
