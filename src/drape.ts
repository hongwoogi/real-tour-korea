import { ShapeUtils, Vector2 } from 'three'
import type { GroundArea } from './atlas'

// Clip in map metres first, then evaluate the ground surface. A height
// lookup only at the outline lets large paved polygons cross the hillside.
function clip(input: number[], out: number[], dx: number, dz: number, limit: number) {
  out.length = 0
  const n = input.length
  if (n < 6) return
  let ax = input[n - 2],
    az = input[n - 1],
    p = dx * ax + dz * az - limit
  for (let i = 0; i < n; i += 2) {
    const bx = input[i],
      bz = input[i + 1],
      q = dx * bx + dz * bz - limit
    if ((p < 0 && q > 0) || (p > 0 && q < 0)) {
      const t = p / (p - q)
      out.push(ax + (bx - ax) * t, az + (bz - az) * t)
    }
    if (q <= 0) out.push(bx, bz)
    ax = bx
    az = bz
    p = q
  }
}

export type Emit = (points: number[], reverse: boolean) => void
// Sutherland-Hodgman against the exact 4 m and 8 m terrain triangles.
// Scratch arrays are per active generator. Never keep a global geometry
// cache for the hundreds of areas the player has already left behind.
export function* drape(plot: GroundArea, ox: number, oz: number, radius: number, emit: Emit) {
  const rings = plot[5].map((r) => {
    const path: Vector2[] = []
    for (let i = 0; i < r.length; i += 2) path.push(new Vector2(r[i] * 0.5, r[i + 1] * 0.5))
    return path
  })
  const faces = plot[7]
  const triangles = faces
    ? Array.from({ length: faces.length / 3 }, (_, i) => faces.slice(i * 3, i * 3 + 3))
    : ShapeUtils.triangulateShape(rings[0], rings.slice(1))
  yield* drapeFaces(rings.flat(), triangles, ox, oz, radius, emit)
}
export function* drapeFaces(
  pts: Vector2[],
  triangles: number[][],
  ox: number,
  oz: number,
  radius: number,
  emit: (points: number[], reverse: boolean, first: number) => void,
) {
  const triangle: number[] = [],
    work: number[] = [],
    strip: number[] = [],
    cell: number[] = [],
    piece: number[] = []
  let cost = 0
  for (const [a, b, c] of triangles) {
    const A = pts[a],
      B = pts[b],
      C = pts[c]
    const reversed = (B.x - A.x) * (C.y - A.y) > (C.x - A.x) * (B.y - A.y)
    triangle.length = 0
    triangle.push(A.x, A.y, B.x, B.y, C.x, C.y)
    const z0 = Math.min(A.y, B.y, C.y),
      z1 = Math.max(A.y, B.y, C.y)
    for (const step of [4, 8]) {
      const size = step === 4 ? 128 : radius
      const last = Math.min(oz + size, z1)
      for (let z = Math.max(oz - size, Math.floor(z0 / step) * step); z < last; z += step) {
        clip(triangle, work, 0, -1, -z)
        clip(work, strip, 0, 1, z + step)
        if (strip.length < 6) continue
        let x0 = Infinity,
          x1 = -Infinity
        for (let i = 0; i < strip.length; i += 2) {
          x0 = Math.min(x0, strip[i])
          x1 = Math.max(x1, strip[i])
        }
        const stop = Math.min(ox + size, x1)
        for (let x = Math.max(ox - size, Math.floor(x0 / step) * step); x < stop; x += step) {
          if (step === 8 && x >= ox - 128 && x < ox + 128 && z >= oz - 128 && z < oz + 128) continue
          if (++cost === 550) {
            cost = 0
            yield
          }
          clip(strip, work, -1, 0, -x)
          clip(work, cell, 1, 0, x + step)
          if (cell.length < 6) continue
          const edge = x + z + step
          clip(cell, piece, 1, 1, edge)
          if (piece.length >= 6) emit(piece, reversed, a)
          clip(cell, piece, -1, -1, -edge)
          if (piece.length >= 6) emit(piece, reversed, a)
        }
      }
    }
  }
}
