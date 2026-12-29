import { clamp, type Frame, type Link, type Route, type TunnelRecord } from './route'

export function coveredLimits(route: Route, link: Link) {
  const record = route.context.dodong
  const shared = record && Math.abs(record.start - link.start) < 0.01 ? record : undefined
  const inset = shared ? Math.max(0, (link.end - link.start - shared.length) * 0.5) : 0
  return {
    start: link.start + inset,
    end: link.end - inset,
    shared,
    railway: link.segregated && link.end - link.start > 110,
  }
}

// Project the separate surveyed map axes onto one transverse section.
// The cycleway is the origin, so left/right are relative to the rider.
export function roadAxis(f: Frame, record: TunnelRecord) {
  let best = Infinity,
    side = 0
  for (let i = 1; i < record.axis.length; i++) {
    const [x, z] = record.axis[i - 1],
      dx = record.axis[i][0] - x,
      dz = record.axis[i][1] - z
    const t = clamp(((f.p.x - x) * dx + (f.p.z - z) * dz) / (dx * dx + dz * dz))
    const a = x + t * dx - f.p.x,
      b = z + t * dz - f.p.z,
      d = a * a + b * b
    if (d < best) {
      best = d
      side = f.right.x * a + f.right.z * b
    }
  }
  return side
}

export function crossSection(route: Route, m: number, f: Frame, record?: TunnelRecord) {
  if (record) {
    const road = roadAxis(f, record)
    const left = road - record.width * 0.5,
      right = 1.82
    // The registered clearance applies to traffic. The curved lining
    // continues above the clearance envelope at the centre of the arch.
    return {
      center: (left + right) * 0.5,
      width: (right - left) * 0.5,
      height: record.height + 1.46,
      spring: 2.48,
      road,
    }
  }
  const half = route.half(m)
  return { center: 0, width: half + 0.82, height: half > 2.65 ? 5.33 : 4.18, spring: 1.8, road: 0 }
}
