import * as T from 'three'
import { surfaces, solid } from './assets'
import { v, surface } from './geometry'
import type { CenterKit } from './center-kit'

// The lower deck, path to shore and old intake follow way 855314298.
// The staggered blue glazing, siding and rooftop look-out were studied
// from Yangsan's photos. Height and rear volumes are approximations.
const windowMat = new T.MeshStandardMaterial({
  color: 0x205273,
  metalness: 0.233,
  roughness: 0.265,
  side: T.DoubleSide,
})
windowMat.userData = { variant: 'yangsan-intake', glazing: 'station' }
const hand = solid(0xafbec2, 0.38, 0.58)
const panel = 0x9da7a8,
  seam = 0x737e82,
  white = 0xdadee1,
  cedar = 0x7a503b,
  dark = 0x3d4950

export function yangsanHall(k: CenterKit) {
  const { b, d, group, signs } = k
  k.clear(0, 0, 18.37, 17.83)
  k.clear(-3.646, 26.957, 6.116, 42)
  b.bar(surfaces.pier, v(0, -16), v(0, -0.58), 6.703)
  b.bar(0xa6a9a5, v(0, -0.713), v(0, -0.216), 7.877)
  b.box(surfaces.pier, v(-0.32, -0.238, -0.14), 14.35, 0.492, 13.527)
  for (const s of [-1, 1]) {
    b.box(0x747b7f, v(5.913 * s, -3.762, 2.226), 0.287, 7.181, 0.218)
    b.box(0x747b7f, v(6.043 * s, -3.878, 1.99), 0.239, 7.361, 0.232)
  }
  // Three changing heights and the diagonal metal-and-glass break
  // across the fronts. Use explicit triangular panels, never an alpha mask.
  function bay(x: number, z: number, w: number, l: number, y: number, top: number) {
    const min = x - w * 0.5,
      max = x + w * 0.5,
      end = z + l * 0.5
    b.box(panel, v(x, (top + y) / 2, z), w, top - y, l)
    b.box(0xc2cbd0, v(x, top + 0.061, z), w + 0.156, 0.176, l + 0.219)
    b.box(0x6c797f, v(x, top - 0.067, end + 0.096), w + 0.193, 0.146, 0.182)
    const low = top - 5.285
    const field = [
      v(min, top - 0.124, end + 0.062),
      v(max, top - 0.124, end + 0.062),
      v(max, low, end + 0.062),
    ]
    surface(
      group,
      field.flatMap((p) => p.toArray()),
      [0, 2, 4, 2, 4, 0],
      [0, 1, 2],
      windowMat,
    )
    b.beam(hand, field[0], field[2], 0.14, 0.132)
    for (const side of [-1, 1]) {
      const u = x + side * w * 0.5
      b.box(windowMat, v(u, top - 2.804, z), 0.103, 5.315, l - 0.097)
      for (let j = 0; j <= 3; j++) d.box(hand, v(u, top - 2.744, z + l * (j / 3 - 0.5)), 0.147, 5.527, 0.075)
      b.box(hand, v(u, (top + y) / 2, end + 0.144), 0.151, top - y, 0.136)
      for (let j = 1; j < 3; j++) d.box(hand, v(u, top - 1.755 * j, z), 0.142, 0.082, l)
    }
    for (let j = 0; j < 5; j++) {
      const u = (j + 0.88) / 5
      b.box(hand, v(min + w * u, top - 2.589 * u, end + 0.126), 0.061, 5.124 * u, 0.079)
      d.box(
        seam,
        v(min + w * u, y + 0.5 * (top - y - 5.524 * u), end + 0.037),
        0.039,
        top - y - 5.524 * u,
        0.076,
      )
    }
    const rows = Math.round((top - y) / 0.429)
    for (let j = 1; j < rows; j++) d.box(seam, v(x, y + ((top - y) * j) / rows, end + 0.035), w, 0.034, 0.031)
  }
  bay(-2.847, -2.452, 5.256, 6.517, 0.024, 8.541)
  bay(0.056, 0.54, 5.263, 6.459, 0.021, 8.908)
  bay(2.629, 2.839, 5.941, 5.324, 0.011, 6.462)
  // Recessed entrance, glazing and the vertical name beside it.
  b.box(dark, v(1.44, 1.491, 5.726), 3.836, 3.011, 0.571)
  for (const s of [-1, 1]) {
    b.box(windowMat, v(1.44 + s * 0.833, 1.225, 6.021), 1.582, 2.194, 0.121)
    b.box(white, v(1.44 + s * 0.166, 1.14, 6.091), 0.051, 0.648, 0.081)
  }
  b.box(white, v(1.439, 2.925, 6.047), 4.075, 0.185, 0.879)
  b.box(0x2e526b, v(4.912, 3.848, 5.72), 0.857, 5.096, 0.237)
  for (const [i, s] of Array.from('물문화전시관').entries())
    signs.label(s, '#e8eeef', '', 80, 80)(v(4.91, 5.969 - i * 0.797, 5.858), 0.743, 0.801)
  for (const s of [-1, 1]) {
    b.box(hand, v(-2.823, 9.389, -2.444 + s * 3.054), 5.187, 0.087, 0.089)
    b.box(hand, v(-2.823 + s * 2.51, 9.389, -2.444), 0.083, 0.095, 6.117)
    for (let i = 0; i < 6; i++)
      d.box(hand, v(-2.823 + s * 2.51, 8.984, -5.502 + i * 1.217), 0.055, 0.982, 0.055)
  }
  // Canopy, viewing rail and binocular pedestal on the riverside deck.
  b.box(0x428780, v(2.592, 3.631, -4.08), 5.621, 0.181, 4.96)
  for (const s of [-1, 1])
    for (const a of [-1, 1])
      b.bar(
        hand,
        v(2.602 + a * 2.551, 0, -4.16 + s * 2.206),
        v(2.602 + a * 2.551, 3.688, -4.16 + s * 2.206),
        0.071,
      )
  b.bar(hand, v(4.684, 0, -6.228), v(4.684, 1.244, -6.228), 0.085)
  for (const s of [-1, 1])
    d.bar(hand, v(4.684 + 0.112 * s, 1.278, -6.051), v(4.684 + 0.112 * s, 1.309, -6.562), 0.119)
  for (const s of [-1, 1]) {
    const x = -0.33 + 6.954 * s
    for (let j = 0; j <= 8; j++)
      b.bar(hand, v(x, 0, -6.633 + j * 1.613), v(x, 1.14, -6.633 + j * 1.613), 0.042)
    for (const y of [0.411, 0.749, 1.13]) b.box(hand, v(x, y, -0.182), 0.069, 0.064, 12.964)
  }
  // Access follows the angled mapped pier before reaching the
  // unmarked part of the bank immediately left of the racks.
  const steps = [
    [-0.069, 6.43],
    [-3.71, 25.387],
    [-5.313, 46.882],
  ]
  for (let j = 1; j < steps.length; j++) {
    const [x, z] = steps[j - 1],
      [u, a] = steps[j]
    const length = Math.hypot(u - x, a - z)
    const point = (t: number, s = 0, h = 0) => v(x + (u - x) * t + s, h, z + (a - z) * t)
    const n = Math.ceil(length / 2.325)
    b.beam(surfaces.deck, point(0, 0, -0.079), point(1, 0, -0.079), 3.046, 0.154)
    for (const s of [-1, 1]) {
      const p = (i: number, h = 0) => point(i, s * 1.389, h)
      b.beam(dark, p(0, -0.334), p(1, -0.334), 0.283, 0.461)
      b.bar(hand, p(0, -0.566), p(1, -0.566), 0.155)
      for (const h of [0.152, 0.537, 0.925, 1.237]) b.beam(cedar, p(0, h), p(1, h), 0.101, 0.113)
      for (let i = 0; i < n; i++) {
        const foot = i / n
        b.bar(cedar, p(foot, -0.169), p(foot, 1.329), 0.143, true)
        if (i % 2 === 0) {
          b.bar(surfaces.pier, p(foot, -14.983), p(foot, -0.286), 0.237)
          b.bar(dark, p(foot, -0.986), p(foot, -0.562), 0.34)
        }
        for (let l = 1; l < 7; l++) {
          const t = (i + l / 7) / n
          d.bar(cedar, p(t, 0.083), p(t, 1.187), 0.08, true)
        }
      }
    }
  }
}
