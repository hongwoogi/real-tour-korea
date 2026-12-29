import { ShapeUtils, Vector2 } from 'three'
import { drapeFaces } from './drape'
import type { Ground } from './terrain'
import type { Building } from './atlas'

type Facade = {
  origin: Vector2
  dx: number
  dz: number
  nx: number
  nz: number
  length: number
  width: number
  kind: number
}
const faces = [
  [0, 1, 2],
  [0, 2, 3],
]
function apron(b: Building) {
  const use = b[2],
    name = b[9]?.[0]
  if (use === 2 || name === '공장' || name === '창고시설') return { kind: 22, width: 2.45 }
  if (use || (name && name !== '단독주택' && name !== '동물및식물관련시설')) return { kind: 21, width: 1.68 }
  return name === '단독주택' ? { kind: 21, width: 1.16 } : { kind: 23, width: 1.03 }
}

// A narrow inferred ground treatment at the wall foot. Its inner edge
// follows the mapped facade. It conveys contact and drainage, not a parcel
// boundary or evidence for a mapped sidewalk. Preserve mapped ground areas.
export function* wallFootings(
  ground: Ground,
  ox: number,
  oz: number,
  high: boolean,
  emit: (piece: number[], reverse: boolean, face: Facade) => void,
) {
  const reach = high ? 240 : 192
  const { x, z } = ground.origin
  let cost = 0,
    left = high ? 8800 : 4160
  const order = ground.buildings.nearby
    .map((b) => ({ b, d: (b[0][0] * 0.5 - x) ** 2 + (b[0][1] * 0.5 - z) ** 2 }))
    .filter(({ d }) => d < (reach + 54) ** 2)
    .sort((a, b) => a.d - b.d)
  for (const { b } of order) {
    const points: Vector2[] = []
    const p = b[0]
    for (let i = 0; i < p.length; i += 2) points.push(new Vector2(p[i] * 0.5, p[i + 1] * 0.5))
    const n = points.length
    if (n < 3) continue
    const sign = ShapeUtils.isClockWise(points) ? -1 : 1
    const { kind, width } = apron(b)
    const normals = points.map((pt, i) => {
      const end = points[(i + 1) % n]
      return new Vector2((end.y - pt.y) * sign, (pt.x - end.x) * sign).normalize()
    })
    const outer = points.map((pt, i) => {
      const a = normals[(i + n - 1) % n],
        b = normals[i]
      const mitre = a.clone().add(b).normalize()
      return pt.clone().addScaledVector(mitre, width / Math.max(0.69, mitre.dot(b)))
    })
    for (let i = 0; i < n; i++) {
      if (++cost % 27 === 0) yield
      const next = (i + 1) % n
      const a = points[i],
        b = points[next],
        normal = normals[i]
      const length = a.distanceTo(b)
      if (length < 0.67 || length > 205) continue
      const mx = (a.x + b.x) * 0.5 + normal.x * width * 0.5,
        mz = (a.y + b.y) * 0.5 + normal.y * width * 0.5
      if (Math.abs(mx - ox) > reach || Math.abs(mz - oz) > reach || ground.plots.occupy(mx, mz)) continue
      const where = ground.near(mx, mz)
      if (
        !where.closest ||
        where.distance > 65 ||
        where.distance < ground.route.half(where.closest.station) + 0.2
      )
        continue
      if (ground.route.atlas.sample(mx, mz).bank < 1.3) continue
      // Concave returns sometimes have shorter jambs than the offset.
      // Skip folded strips instead of filling across a doorway or notch.
      const dx = (b.x - a.x) / length,
        dz = (b.y - a.y) / length
      if ((outer[next].x - outer[i].x) * dx + (outer[next].y - outer[i].y) * dz <= 0.12) continue
      const face = { origin: a, dx, dz, nx: normal.x, nz: normal.y, length, width, kind }
      yield* drapeFaces([a, b, outer[next], outer[i]], faces, ox, oz, reach, (piece, reverse) => {
        if (left <= 0) return
        left -= piece.length / 2
        emit(piece, reverse, face)
      })
      if (left <= 0) return
    }
  }
}
