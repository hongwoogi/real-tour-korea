import type { Relief } from './atlas'

// Centre of the public bridge, OSM 92185480. The dam body extends from
// about station 8 to 469 and from -30 m to +26 m (OSM 200227270).
export const damWay = 92185480
export const damGates = 15
export const gateStart = 17
export const gatePitch = 24.5
export const gateEnd = gateStart + gatePitch * damGates
export const gateWidth = 20
export const gateHeight = 16.75
export const crestStart = [59554, 3975] as const
const length = Math.hypot(264, 429)
export const dx = 264 / length,
  dz = -429 / length
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}

// Gyeonggi Research Institute 2017-75, table 3-16. One representative
// low-water state. Neither an instantaneous gauge reading nor a flood model.
export function atPaldang(x: number, z: number, s: Relief) {
  const u = x - crestStart[0],
    v = z - crestStart[1]
  const m = u * dx + v * dz,
    b = u * dz - v * dx // positive downstream
  const distance = Math.abs(b)
  if (m < -74 || m > 524 || distance >= 370) return
  const mix = (1 - smooth((distance - 180) / 190)) * smooth((m + 74) / 86) * smooth((524 - m) / 79)
  // Interpolate only under the concrete body. The exposed surface is level
  // on each side. Continue with the DEM away from the impoundment.
  // The crest lies behind the steel skin. Keep even the coarse 16 m terrain
  // cells away from the downstream face of the gates.
  const level = 25 - 19 * smooth((b + 28) / 10)
  s.level += (level - s.level) * mix
  if (m < 5 || m > 443 || distance > 77) return
  const shore = Math.max(Math.min(18 - b, 22 + b), 9 - m, m - 434)
  const change = (1 - smooth((distance - 34) / 43)) * smooth((m - 5) / 32) * smooth((443 - m) / 48)
  s.bank += (shore - s.bank) * change
  // Remove the banks interpolated through spillway bays by the DEM.
  const trim =
    smooth((m - 8) / 12) *
    smooth((gateEnd + 7 - m) / 10) *
    smooth((b + 30) / 12) *
    (1 - smooth((b - 28) / 28))
  s.bed += (Math.min(s.bed, 6.2) - s.bed) * trim
}
