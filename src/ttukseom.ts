import { v } from './geometry'
import { clamp, lerp } from './route'
import type { Vector3 } from 'three'

// The opposite sides of OSM 275617366 narrow into the glazed passage.
// Share the centreline with the ramp generator so that a bridge shaft
// cannot pass through the viewing gallery.
export const galleryOrigin = v(40700, 10.99, 3100)
export const gallerySpine = [
  v(54, 9.95, 185),
  v(50.1, 9.08, 199),
  v(51.45, 9.47, 214.6),
  v(63, 9.78, 227.4),
  v(81, 9.927, 233.31),
  v(97, 9.64, 229.19),
  v(109.28, 9.315, 214.33),
  v(121, 9.144, 184.77),
  v(142.65, 9.248, 124.76),
  v(158.73, 9.1, 79.82),
]

export function crossesGallery(x: number, z: number, margin: number) {
  x -= galleryOrigin.x
  z -= galleryOrigin.z
  if (x < 28 || x > 178 || z < 58 || z > 257) return false
  for (let i = 1; i < gallerySpine.length; i++) {
    const a = gallerySpine[i - 1],
      b = gallerySpine[i]
    const dx = b.x - a.x,
      dz = b.z - a.z
    const t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz))
    const r = (i < 8 ? 11.09 : 5.87) + margin
    if ((x - a.x - dx * t) ** 2 + (z - a.z - dz * t) ** 2 < r * r) return true
  }
  return false
}

// The western part of Ttukseom Hangang Park (OSM 172203046) covers
// the booth and the ramp loop. Replace the coarse crop fallback here.
const park = [
  [40201, 3048],
  [40500, 3238],
  [40618, 3307],
  [40887, 3430],
  [41002, 3473],
  [41002, 3233],
  [40826, 3167],
  [40771, 3165],
  [40543, 3081],
  [40238, 2967],
]
export function inTtukseomPark(x: number, z: number) {
  if (x < 40201 || x > 41002 || z < 2967 || z > 3473) return false
  let inside = false
  for (let i = 0, j = park.length - 1; i < park.length; j = i++) {
    const [a, b] = park[i],
      [c, d] = park[j]
    if (b > z !== d > z && x < a + ((z - b) * (c - a)) / (d - b)) inside = !inside
  }
  return inside
}

// OSM's layer 3 road 202271438 spans both the public gallery and the
// layer 2 motorway. The terrain samples here measure the park underneath.
// These are estimated deck levels (metres ASL), at equal fractions of
// each approach. Keep shared nodes and the outer ends continuous.
// Never change the atlas, the cycling profile, or the journey distance.
const approaches: Record<number, number[]> = {
  46709876: [20, 22.16, 25.89, 28.12, 29.8],
  565664982: [24.1, 26.83, 25.26, 22.82, 19.7],
  202271437: [24.1, 24.02, 25.63],
  1590343352: [25.63, 28.72, 31.38],
  202271436: [31.38, 33.83],
  202271438: [33.83, 34.61, 33.57, 30.88, 28.56],
  202271433: [28.56, 26.94, 26.19, 26.32],
  202271440: [16.9, 20.73, 24.79, 26.29],
  218871491: [26.32, 29.8],
}
export function cheongdamDeck(id: number, points: Vector3[], stations: number[], oy: number) {
  const levels = approaches[id]
  if (!levels) return false
  const last = levels.length - 1
  const length = stations[stations.length - 1]
  for (let i = 0; i < points.length; i++) {
    const s = (stations[i] * last) / length
    const j = Math.min(last - 1, Math.floor(s))
    points[i].y = lerp(levels[j], levels[j + 1], s - j) - oy
  }
  return true
}
