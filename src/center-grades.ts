import type { Frame, Route, Station } from './route'
import { clamp, lerp } from './route'

// Small cuts in the DEM underneath photographed level landings. Relative
// heights are estimates against the local road profile, not survey marks.
// id, maximum soil level above the route, flat radius, transition width.
const levels = [
  [2, -0.83, 5.2, 3.2],
  [11, -0.919, 4.63, 3.1],
  [12, -0.645, 5.28, 2.9],
  [13, -0.83, 5.17, 3.54],
  [14, -0.64, 14.8, 4.2],
  [15, 0.32, 4.75, 3.2],
  [16, -0.67, 6.72, 3.65],
  [17, -0.08, 5.93, 4.12],
  [18, -0.99, 6.31, 4.84],
  [22, -0.45, 4.48, 2.23],
  [23, 1.524, 4.74, 3.946],
] as const

// Centre the 5.69 m wide deck between the neighbouring facade and the
// cycleway. Its posts follow the embankment, the floor follows the road.
export function gumiDeck(s: Station, frame: Frame) {
  const [x, z] = s.pos
  const p = frame.p.clone().set(x + 2.5, frame.p.y + 0.032, z - 0.1)
  return { p, yaw: Math.atan2(frame.p.x - x, frame.p.z - z) }
}

export function centerGrade(route: Route, m: number) {
  if (route.excursion) return
  const s = route.stamps.find((a) => Math.abs(m - a.at) < 700)
  if (!s) return
  if (s.stamp === 2) {
    const c = Math.cos(0.4009),
      t = Math.sin(0.4009)
    return (x: number, z: number, y: number) => {
      const a = (x - 17266.42) * c - (z + 4517.82) * t
      const b = (x - 17266.42) * t + (z + 4517.82) * c
      const f = clamp(Math.max(Math.abs(a) - 95.71, Math.abs(b) - 28.96) / 5.17)
      return lerp(Math.min(y, 11.893), y, f * f * (3 - 2 * f))
    }
  }
  if (s.stamp === 6) {
    // Cut the coarse hillside to fit the eastern railcar. Never fill
    // the lower western verge where the path descends past the tracks.
    const c = Math.cos(0.8247),
      t = Math.sin(0.8247)
    return (x: number, z: number, y: number) => {
      const dx = x - 61181.005,
        dz = z - 4099.955
      const a = dx * c - dz * t,
        b = dx * t + dz * c
      const f = clamp(Math.max((Math.abs(a) - 45.76) / 8.12, (-b - 3.7) / 3.011, (b - 16.932) / 2.411))
      return lerp(Math.min(41.381, y), y, f * f * (3 - 2 * f))
    }
  }
  if (s.stamp === 8) {
    const cos = Math.cos(0.474),
      sin = Math.sin(0.474)
    return (x: number, z: number, y: number) => {
      const dx = x - 83055.75,
        dz = z - 17239.92
      const a = dx * cos - dz * sin,
        b = dx * sin + dz * cos
      // The levee carries the route. The floodplain under the lookout
      // sits below the access bridge and rises towards the eastern bank.
      if (a > 42 || a < -98 || b > 65 || b < -45) return y
      const f = clamp(
        Math.max((a - 10.74) / 30.5, (-a - 46.12) / 51.31, (-b - 15.584) / 29.216, (b - 30.319) / 34.137),
      )
      const terrace = 28.356 + Math.max(0, a - 9.828) * 0.161
      return lerp(Math.min(y, terrace), y, f * f * (3 - 2 * f))
    }
  }
  if (s.stamp === 9) {
    const cos = Math.cos(-0.8737),
      sin = Math.sin(-0.8737)
    return (x: number, z: number, y: number) => {
      const dx = x - 88395.9,
        dz = z - 25880.59
      const a = dx * cos - dz * sin,
        b = dx * sin + dz * cos
      const t = clamp(Math.max(Math.abs(a - 41.7) - 52.86, Math.abs(b + 0.22) - 16.825) / 8.187)
      return lerp(Math.min(y, 43.947), y, t * t * (3 - 2 * t))
    }
  }
  // The measured footprint at Gangcheon extends across several DEM
  // samples. The low terrace and its entrance must be on the same datum.
  if (s.stamp === 10) {
    const cos = Math.cos(1.922),
      sin = Math.sin(1.922)
    return (x: number, z: number, y: number) => {
      const dx = x - 95142.73,
        dz = z - 31388.07
      if (Math.abs(dx) > 51 || Math.abs(dz) > 64) return y
      const a = Math.abs(dx * cos - dz * sin) - 45.6
      const b = Math.abs(dx * sin + dz * cos) - 23.85
      const t = clamp(Math.max(a, b) / 7.8)
      return lerp(Math.min(y, 50.25), y, t * t * (3 - 2 * t))
    }
  }
  if (s.stamp === 19) {
    // The lot below the brown handrail is a separate terrace. The coarse
    // DEM averages the embankment into the parking surface (OSM 901165090).
    const { p, yaw } = gumiDeck(s, route.frame(s.at))
    const cos = Math.cos(yaw),
      sin = Math.sin(yaw)
    return (x: number, z: number, y: number) => {
      const dx = x - p.x,
        dz = z - p.z
      const a = dx * cos - dz * sin,
        b = dx * sin + dz * cos
      if (b > 1.86 || b < -61 || a < -146 || a > 108) return y
      const fade = clamp(Math.max((a - 76) / 32, (-a - 114) / 32, (-b - 36) / 25, (b + 2.916) / 4.776))
      return lerp(Math.min(y, p.y - 3.14), y, fade * fade * (3 - 2 * fade))
    }
  }
  if (s.stamp === 24) {
    // The river entrance, detached cycle office and management centre
    // occupy one terrace. The DEM blends it into the steep hill behind.
    const cos = Math.cos(2.81402838),
      sin = Math.sin(2.81402838)
    const [x0, z0] = s.pos
    return (x: number, z: number, y: number) => {
      const dx = x - x0,
        dz = z - z0
      const a = dx * cos - dz * sin,
        b = dx * sin + dz * cos
      if (a < -35 || a > 75 || b > 9 || b < -69) return y
      const left = clamp((-a - 21.69) / 13.27)
      const far = clamp((-b - 43.65) / 25.32)
      const t = clamp(Math.max(left, (a - 64.003) / 10.741, far, (b - 5.39) / 3.518))
      // Smooth the service road, which climbs behind the site. Keeping
      // the DEM at its junction would put a full storey beneath the exit.
      const frontage = clamp((a + 13.384) / 11.98)
      const target = 17.592 + Math.max(0, -b - 2.396 - 19.46 * frontage) * 0.155
      return lerp(Math.min(y, target), y, t * t * (3 - 2 * t))
    }
  }
  const level = levels.find((a) => s.stamp === a[0])
  if (!level) return
  const [id, offset, radius, fade] = level
  const [cx, cz] = s.pos,
    floor = route.elevation(s.at) + offset
  const limit = (radius + fade) ** 2
  const cos = Math.cos(1.9708),
    sin = Math.sin(1.9708)
  return (x: number, z: number, y: number) => {
    if (id === 12) {
      // Clear only the memorial base, keeping the wooded hillside.
      const r = Math.hypot(x - 114967.06, z - 63466.07)
      if (r < 15.4) {
        const f = clamp((r - 9.26) / 6.1)
        return lerp(Math.min(y, 108.26), y, f * f * (3 - 2 * f))
      }
    }
    if (id === 11) {
      const dx = x - 106690.5,
        dz = z - 49889.1
      const a = 0.42122 * dx + 0.90692 * dz,
        b = -0.90692 * dx + 0.42122 * dz
      const t = clamp(Math.max(Math.abs(a) - 15.916, Math.abs(b - 7.24) - 14.992) / 10.412)
      y = lerp(60.877, y, t * t * (3 - 2 * t))
    }
    if (id === 15) {
      const dx = x - 136477.44,
        dz = z - 100254.72
      const u = dx * cos - dz * sin,
        w = dx * sin + dz * cos
      const edge = Math.max(Math.abs(u - 17.537) - 52, Math.abs(w + 12.193) - 3.835)
      const station = Math.max(Math.abs(u) - 18.31, Math.abs(w + 0.68) - 11.105)
      const t = clamp(Math.min(station, edge) / 6.17)
      y = lerp(Math.min(y, 100.894), y, t * t * (3 - 2 * t))
    }
    const dx = x - cx,
      dz = z - cz,
      d2 = dx * dx + dz * dz
    // Cut just the width of the second stair flight into the river bank.
    if (id !== 18 && d2 >= limit) return y
    const along = dx * 0.997 - dz * 0.077
    const across = dx * 0.077 + dz * 0.997
    if (id === 18 && along > 3.5 && along < 17.5 && Math.abs(across + 2.16) < 5.8) {
      const a = clamp((Math.abs(across + 2.16) - 2.72) / 3.05)
      const b = clamp((along - 13.62) / 3.88)
      const t = Math.max(a, b)
      const cut = floor + 2.048 + clamp((along - 6.11) * 0.52, 0, 2.987)
      y = lerp(Math.min(y, cut), y, t * t * (3 - 2 * t))
    }
    if (d2 >= limit) return y
    const t = clamp((Math.sqrt(d2) - radius) / fade)
    const rise = id === 18 ? clamp((along - 1.04) * 0.451, 0, 2.09) : 0
    return lerp(Math.min(y, floor + rise), y, t * t * (3 - 2 * t))
  }
}
