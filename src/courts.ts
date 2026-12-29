import type { GroundArea } from './atlas'
import { hasPoint } from './plots'

// Nominal envelopes include the run-out area. A court mapped separately
// always takes priority over any grid inferred for an enclosing venue.
const layouts: Record<string, [number, number, number, number]> = {
  tennis: [34, 16.6, 23.1, 10.6],
  basketball: [31, 17, 25, 13.5],
  badminton: [16.2, 8.7, 13, 6],
  volleyball: [22, 13, 17.5, 8.7],
  jokgu: [19, 9.6, 14, 6.4],
  foot_volleyball: [19, 9.6, 14, 6.4],
  footvolley: [19, 9.6, 14, 6.4],
}

export function courtLayout(p: GroundArea, around: GroundArea[]) {
  const [, , , , , , hx, hz, , size] = p[6]
  const target = layouts[p[2]]
  const parent =
    p[1] === 'pitch' &&
    around.some((q) => q[1] === 'pitch' && q[6][9] < size * 0.85 && hasPoint(p, q[6][4], q[6][5]))
  const layout = { parent, rotate: false, nx: 1, nz: 1 }
  if (p[1] !== 'pitch' || !target || parent || size < 3.6 * hx * hz) return layout
  const [long, short, minLong, minShort] = target
  let best = Infinity
  for (const turn of [false, true]) {
    const x = 2 * (turn ? hz : hx),
      z = 2 * (turn ? hx : hz)
    for (let i = 1; i <= Math.min(10, Math.ceil(x / long)); i++) {
      for (let j = 1; j <= Math.min(12, Math.ceil(z / short)); j++) {
        const a = x / i,
          b = z / j
        if (i * j > 28 || a < minLong || b < minShort) continue
        const cost = Math.log(a / long) ** 2 + Math.log(b / short) ** 2
        if (cost >= best) continue
        best = cost
        layout.nx = i
        layout.nz = j
        layout.rotate = turn
      }
    }
  }
  return layout
}
