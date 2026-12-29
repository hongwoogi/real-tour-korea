import { clamp, lerp } from './route'

export const startArch = 15.6
export const endArchSetback = 16.3
// The orbit radius exceeds the opening in both arches. Ease the trailing
// eye onto the tangent until the rear wheel AND the camera have passed.
// Keep first-person look and the overhead view independent.
export function archApproach(m: number, total: number, direction: 1 | -1 = 1) {
  const d = direction * (m < total * 0.5 ? m - startArch : m - (total - endArchSetback))
  const t = clamp(Math.min(d + 9, 14 - d) / 7)
  return t * t * (3 - 2 * t)
}
export function archHeight(y: number, amount: number) {
  return lerp(y, clamp(y, 1.88, 2.047), amount)
}
