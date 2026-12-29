import type { Vector3 } from 'three'
import { clamp } from './route'
import type { RoadBed } from './roadbed'
import type { Ground } from './terrain'

type Sample = { x: number; z: number; along: number }
type Lip = { width: number; y: number }
type Join = {
  left: Lip
  right: Lip
  half: number
  axisX: number
  axisZ: number
  distance: number
  heights: number[]
  grade: number
  reverse: boolean
  station: number
}
export type Branch = {
  way: number
  half: number
  points: Sample[]
  kind: number
  oneway: number
  x: number
  z: number
  join?: Join
}

// The same edge must close both meshes, including where the shoulder
// slopes into a ditch. Keep this calculation independent of draw order.
export function roadLip(
  row: RoadBed['start'],
  half: number,
  sign: number,
  base: Vector3,
  ground: Ground,
): Lip {
  let width = half + 0.66,
    y = row.elevation[sign < 0 ? 0 : 4]
  if (row.centre.lengthSq() < 180 ** 2) {
    const x = base.x + row.centre.x,
      z = base.z + row.centre.z
    const floor = () => ground.onMesh(x + sign * width * row.side.x, z + sign * width * row.side.z) - base.y
    const gap = y - floor()
    if (gap < 1.07) {
      width += clamp(gap + 0.24, 0, 0.96)
      y = clamp(floor() - 0.09, y - 1.57, y + 0.12)
    }
  }
  return { width, y }
}

// A junction starts with precise 10 cm points. The same OSM way may also
// be present in the 1 m street layer with a separate bridge elevation.
// Weld their first common cross-section, retaining the survey axis next
// to the camera and the surrounding street beyond the join.
export function joinArms(arms: Branch[], ground: Ground, base: Vector3) {
  const byId = new Map<number, Branch[]>()
  for (const p of arms) {
    if (p.kind !== 0 || p.points.at(-1)!.along < 23) continue
    if (Math.hypot(p.points[0].x - base.x, p.points[0].z - base.z) > 380) continue
    let list = byId.get(p.way)
    if (!list) byId.set(p.way, (list = []))
    list.push(p)
  }
  if (!byId.size) return
  const candidates = new Map<number, RoadBed[]>()
  for (const row of ground.beds) {
    const id = row.road[6]?.[0] ?? row.road[4]
    if (!id || !byId.has(id) || row.road[6]?.[6]) continue
    let list = candidates.get(id)
    if (!list) candidates.set(id, (list = []))
    list.push(row)
  }
  const skip = new Set<RoadBed>()
  for (const [key, beds] of candidates) {
    const street = beds[0].road,
      line = street[0]
    let length = 0
    for (let i = 2; i < line.length; i += 2)
      length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1])
    for (const arm of byId.get(key)!) {
      const front = Math.hypot(line[0] - arm.x, line[1] - arm.z)
      const back = Math.hypot(line.at(-2)! - arm.x, line.at(-1)! - arm.z)
      const reverse = back < front
      if (Math.min(front, back) > 1.18 || Math.abs(arm.half - beds[0].half) > 0.022) continue
      const pts = arm.points
      const limit = Math.min(32, pts.at(-1)!.along - 0.33, length * 0.5 - 1)
      if (limit < 19) continue
      const orientation = reverse ? -1 : 1
      const distance = (k: RoadBed) => (reverse ? length - k.end.along : k.start.along)
      for (let n = 0; n < beds.length; n++) {
        const bed = beds[reverse ? beds.length - n - 1 : n]
        const d = distance(bed)
        if (d > limit || bed.over) break
        if (d < 19) continue
        const row = reverse ? bed.end : bed.start,
          other = reverse ? bed.start : bed.end
        const x = row.centre.x + base.x,
          z = row.centre.z + base.z
        let i = 1
        while (i < pts.length && pts[i].along < d) i++
        if (i >= pts.length) break
        const a = pts[i - 1],
          b = pts[i],
          dx = b.x - a.x,
          dz = b.z - a.z
        const t = (d - a.along) / (b.along - a.along)
        if (Math.hypot(x - a.x - t * dx, z - a.z - t * dz) > 1.4) continue
        const axisX = orientation * row.side.x,
          axisZ = orientation * row.side.z
        if (dx * axisZ - dz * axisX < 0.934 * Math.hypot(dx, dz)) continue
        const near = ground.near(x, z)
        if (near.distance < 14 + arm.half) continue
        // Preserve the central crown and both edges. There may be no
        // single-sided shoulder where an approach is already elevated.
        const heights = [row.elevation[1], row.elevation[2], row.elevation[3]]
        if (reverse) heights.reverse()
        const grade = clamp(
          (other.centre.y - row.centre.y) / Math.max(0.2, Math.abs(other.along - row.along)),
          -0.16,
          0.16,
        )
        if (t < 0.24) i--
        pts.length = i
        pts.push({ x, z, along: d })
        arm.join = {
          half: bed.half,
          left: roadLip(row, bed.half, -orientation, base, ground),
          right: roadLip(row, bed.half, orientation, base, ground),
          axisX,
          axisZ,
          heights,
          grade,
          reverse,
          station: row.along,
          distance: d,
        }
        for (const prior of beds) if (distance(prior) < d) skip.add(prior)
        break
      }
    }
  }
  if (!skip.size) return
  let out = 0
  for (const row of ground.beds) if (!skip.has(row)) ground.beds[out++] = row
  ground.beds.length = out
}
