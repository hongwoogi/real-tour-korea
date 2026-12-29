import type { Point, RoadDeck } from './route'

// At Bakjin the mapped vertices bow up to 7.2 m north of the chord.
// The deck visible over open water in the Sentinel-2 median and the four
// published tracks instead sit south of the chord. Use a conservative
// straight estimate. This is not a surveyed bridge centreline.
export const bakjinShift = 5.25
export const bakjinWay = 37398218

export function bakjinAxis(points: Point[], at: number[], deck: RoadDeck) {
  const first = at.findIndex((m) => Math.abs(m - deck.start) < 0.005)
  const last = at.findIndex((m) => Math.abs(m - deck.end) < 0.005)
  if (first <= 0 || last <= first || last >= at.length - 1) throw Error('Bakjin bridge endpoints missing')
  const [x, z] = points[first]
  const dx = points[last][0] - x,
    dz = points[last][1] - z
  const length = Math.hypot(dx, dz)
  const sideX = -dz / length,
    sideZ = dx / length
  const path = points.slice()
  for (let i = first; i <= last; i++) {
    const f = (at[i] - at[first]) / (at[last] - at[first])
    path[i] = [x + f * dx + sideX * bakjinShift, z + f * dz + sideZ * bakjinShift]
  }
  // Blend on the ramps, including the sharp turn off the east end. Keep
  // original station metres and source vertices for progress and exports.
  for (const [index, sign, reach] of [
    [first, -1, 149],
    [last, 1, 93],
  ]) {
    for (let i = index + sign; i >= 0 && i < at.length; i += sign) {
      const f = Math.abs(at[i] - at[index]) / reach
      if (f >= 1) break
      const shift = bakjinShift * (1 - f * f * (3 - 2 * f))
      path[i] = [points[i][0] + sideX * shift, points[i][1] + sideZ * shift]
    }
  }
  return path
}
