import { araX, araZ, skywalk, falls, normalWater } from './ara-levels'
import { random } from './route'
import type { Ground } from './terrain'

// Approximate the planted benches in the rock cut. Both the mesh and the
// roots use this same world-space section across detail levels and tiles.
export const shelves = [99, 111, 123, 135]
const clamp = (x: number) => Math.max(0, Math.min(1, x))
const height = (g: Ground, m: number, n: number) => g.onMesh(araX(m, n), araZ(m, n))
export function shelf(g: Ground, m: number, j: number) {
  const edge = clamp((162 - Math.abs(m - skywalk.m)) * 0.068)
  const variation =
    Math.sin(m * 0.065 + j * 4) + 0.44 * Math.sin(m * 0.205 + j * 8.2) + 0.19 * Math.cos(m * 0.486 + j)
  const step = shelves[j] + 1.23 * variation
  const low = height(g, m, step)
  const high = height(g, m, step + 6.8)
  const exposure = clamp(0.83 + 0.29 * Math.cos(m * 0.099 - j * 0.935) + 0.26 * Math.cos(m * 0.043 + j * 2))
  const lift =
    edge *
    exposure *
    Math.min(5.64, Math.max(0.22, high - low + 0.58)) *
    (0.94 + 0.106 * Math.sin(m * 0.97 + j))
  return { step, low, high, lift }
}

type Crown = (
  x: number,
  y: number,
  z: number,
  key: number,
  height: number,
  width: number,
  colour: number,
  tint: number,
) => void

// Shrub cover below the ring and on the margins of the artificial falls is
// visible in Incheon Tourism's photos. Use the 16 m canopy grid to vary the
// taller groups. The species and individual stem positions are illustrative.
// Reuse the same 12-byte instances and visible cells as the rest of the bank.
export function* canalGrowth(g: Ground, place: Crown) {
  const span = Math.abs(g.centre - skywalk.m)
  const distance = Math.abs(g.centre - falls.m)
  if (span > 1110 && distance > 1050) return
  const plant = (m: number, n: number, root: number, flow: number, limit: number, r: () => number) => {
    const x = araX(m, n),
      z = araZ(m, n)
    if (g.buildings.near(x, z, 1.85) || g.connections.occupies(x, z, 1.25)) return
    const cover = g.route.atlas.treeCover(x, z)
    const crown = cover > 0 ? (cover >>> 5) / 7 : 0
    const canopy = cover > 0 ? cover & 31 : 0
    const density = clamp(0.24 + flow + 0.31 * crown)
    if (r() > density) return
    const tree = canopy > 3 && r() < 0.08 + crown * 0.17 && limit > 5.2
    const h = tree
      ? Math.min(limit, canopy * (0.67 + r() * 0.27))
      : Math.min(limit, (1.09 + density * 1.45 + r() * 1.57) * (0.65 + 0.52 * r()))
    if (h < 0.72) return
    const width = tree ? 1.23 : 1.04 + r() * 0.94
    const y = root - h * (tree ? 0.09 : 0.197)
    place(x, y, z, tree ? (r() > 0.53 ? 1 : 2) : 4, h, width, 0.36 + r() * 0.48, r() * 2 - 1)
  }
  if (span < 1110) {
    for (let j = 0; j < shelves.length; j++) {
      const r = random(5734 + j * 391)
      for (let i = 0; i < 173; i++) {
        const m = skywalk.m + ((i + r()) / 173 - 0.5) * 320
        const { step, low, high, lift } = shelf(g, m, j)
        for (let k = 0; k < 3; k++) {
          const w = m + r() * 1.45
          const offset = 1.29 + (k + r()) * 3.25
          const n = step + offset
          const y = height(g, w, n)
          const t = clamp((offset - 1.13) / 5.73)
          const root = Math.max(y, low + lift + (high - 0.46 - low - lift) * t)
          const delta = Math.hypot(w - skywalk.m, n - skywalk.n)
          const limit = delta < 29 ? normalWater + skywalk.height - 2.18 - root : 8.42
          const clump =
            0.33 * Math.sin(w * 0.113 + j * 0.86) +
            0.31 * Math.cos(n * 0.58 - w * 0.062) +
            0.23 * Math.cos(n * 0.15 + w * 0.24)
          plant(w, n, root, 0.31 + clump, limit, r)
        }
      }
      yield
    }
  }
  if (distance < 1050) {
    const r = random(4829)
    for (let j = 0; j < 10; j++) {
      for (let i = 0; i < 121; i++) {
        const m = falls.m + ((i + r()) / 121 - 0.5) * 244
        const n = 103 + (j + r()) * 5.1
        if ((n > 121.5 && n < 131.4) || (m > 10500 && m < 10529 && n <= 131.5)) continue
        if ((Math.abs(m - falls.m) < 78 && n < 119) || (Math.abs(m - falls.upperM) < 24 && n < 147)) continue
        const spread = 0.41 * Math.cos(m * 0.104 + n * 0.079) + 0.39 * Math.sin(m * 0.132 - n * 0.27)
        plant(m, n, height(g, m, n), 0.26 + spread, n < 121.5 ? 2.41 : 7.92, r)
      }
      if (!(j % 3)) yield
    }
    // Keep the middle path, stair and the two catch basins clear.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 115; i++) {
        const upper = i < 63
        if (!upper && side === 1) continue
        const m = (upper ? falls.upperM : falls.m) + side * ((upper ? 25 : 81) + r() * 20)
        const n = (upper ? 134.39 : 101.69) + r() * (upper ? 15.42 : 18.69)
        plant(m, n, height(g, m, n), 0.73, upper ? 4.7 : 4.1, r)
      }
      yield
    }
  }
}
