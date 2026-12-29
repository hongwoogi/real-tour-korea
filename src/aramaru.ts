import { shelf, shelves } from './canal-slope'
import * as T from 'three'
import { araX, araZ, falls, skywalk, normalWater } from './ara-levels'
import { cascades, flowAt, crestAt, waterfall, type Spill } from './ara-cascade'
import { type Batch, surface, v } from './geometry'
import { surfaces } from './assets'
import { random } from './route'
import type { Ground } from './terrain'

const guard = new T.MeshStandardMaterial({
  color: 0x72a4b1,
  metalness: 0.31,
  roughness: 0.32,
  transparent: true,
  opacity: 0.45,
  depthWrite: false,
  side: T.DoubleSide,
  forceSinglePass: true,
})
const pointAt = (base: T.Vector3) => (m: number, n: number, y: number) =>
  v(araX(m, n) - base.x, y - base.y, araZ(m, n) - base.z)
const steel = 0x3476a3

// The deck outside diameter, width and height come from the construction
// description. The support locations and glass length are photo estimates.
function outlook(b: Batch, g: Ground, near: boolean) {
  const { m, n, diameter, width } = skywalk
  const deck = normalWater + skywalk.height,
    r = (diameter - width) / 2
  const p = pointAt(b.root.position)
  const at = (a: number, d: number, h: number) => p(m + d * Math.sin(a), n - d * Math.cos(a), deck + h)
  const count = near ? 80 : 40
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const pane = (a: T.Vector3, q: T.Vector3, c: T.Vector3, d: T.Vector3) => {
    const k = positions.length / 3
    positions.push(...a.toArray(), ...q.toArray(), ...c.toArray(), ...d.toArray())
    uv.push(0, 0, 1, 0, 0, 1, 1, 1)
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2,
      z = ((i + 1) / count) * Math.PI * 2
    const glass = Math.cos((a + z) / 2) > 0.61
    b.beam(steel, at(a, r, -1.57), at(z, r, -1.57), width, 0.25)
    b.beam(0x2672a3, at(a, r, -0.82), at(z, r, -0.82), 2.65, 1.43)
    b.beam(0x828d8a, at(a, r, -0.124), at(z, r, -0.124), width, 0.25)
    if (near) b.beam(glass ? 0x628892 : 0x987858, at(a, r, 0.023), at(z, r, 0.023), 2.82, 0.051)
    for (const side of [-1, 1]) {
      const d = r + side * 1.439
      b.beam(0x879290, at(a, d, 1.27), at(z, d, 1.27), 0.087, 0.084)
      b.bar(0x879290, at(a, d, 0), at(a, d, 1.296), 0.046, true, true)
      if (near) {
        pane(at(a, d, 0.116), at(z, d, 0.116), at(a, d, 1.21), at(z, d, 1.21))
        b.beam(0x4075a0, at(a, d, -0.79), at(z, d, -0.79), 0.1, 1.22)
        b.beam(0x7e9299, at(a, d, -0.16), at(z, d, -0.16), 0.13, 0.091)
      }
    }
  }
  if (positions.length) surface(b.root, positions, uv, indices, guard).name = '아라마루 유리 난간'
  benches(b, g, near)
  for (const a of [-2.3, -1.34, 1.34, 2.3]) {
    const high = at(a, r, -1.51)
    const low = high.clone()
    low.y = g.onMesh(high.x + b.root.position.x, high.z + b.root.position.z) - b.root.position.y - 2.1
    if (low.y >= high.y) continue
    const top = high.clone().sub(v(0, 0.85))
    b.bar(surfaces.pier, low, high, 1.04)
    b.bar(surfaces.formwork, top, high, 1.48)
    const bottom = low.clone().add(v(0, 2.42))
    b.bar(surfaces.formwork, low, bottom, 1.87)
  }
}

// The engineered north bank is cut in benches. Follow local DEM contours
// rather than putting a line of floating boulders across the broad slope.
function benches(b: Batch, g: Ground, near: boolean) {
  const base = b.root.position,
    p = pointAt(base)
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  for (let j = 0; j < shelves.length; j++) {
    const count = near ? 168 : 74
    for (let i = 0; i <= count; i++) {
      const u = i / count,
        m = skywalk.m + (u - 0.5) * 324
      const { step, low, high, lift } = shelf(g, m, j)
      const heights = [
        [step - 0.39, low - 0.89],
        [step + 1.13, low + lift],
        [step + 6.86, high - 0.46],
      ]
      for (const [k, [w, h]] of heights.entries()) {
        const a = xyz.length / 3
        xyz.push(...p(m, w, h).toArray())
        uv.push(m * 0.102 + j + 0.168 * Math.sin(h * 0.46 + j), h * 0.168 + k * 0.103 + step * 0.065)
        if (i && k) indices.push(a - 4, a - 1, a, a - 4, a, a - 3)
      }
    }
  }
  surface(b.root, xyz, uv, indices, surfaces.cliff).name = '아라마루 하안 절개면'
}

// A recessed, jagged rock face behind each sheet. Build rows independently
// of the stream mesh so the falling water can detach from the cornice.
function rocks(b: Batch, g: Ground, s: Spill, high: boolean, upper: boolean) {
  const p = pointAt(b.root.position),
    rng = random(upper ? 448 : 982)
  const { top, bottom, left, right, crest } = s
  const edge = upper ? 17.5 : 11
  const count = Math.ceil((right - left + 2 * edge) / (high ? 1.15 : 2.32))
  const rows = Math.ceil((top - bottom) / (high ? 1.63 : 2.9))
  const back = high ? 7 : 4,
    stride = rows + back + 1
  const xyz: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const falloff = (x: number) => Math.min(1, Math.max(0, x))
  for (let i = 0; i <= count; i++) {
    const m = left - edge + ((right - left + edge * 2) * i) / count
    const length = falloff(Math.min(m - left + edge, right + edge - m) / edge)
    const fade = falloff(length * 1.49)
    const gap = 1 - flowAt(s, m)
    const peak = crestAt(s, m) + (top - bottom) * (length - 1) * 0.65 + gap * (1.36 + 1.3 * Math.sin(m * 1.6))
    const a = rng() - 0.5,
      d = rng() - 0.5
    let lip = peak,
      side = crest
    for (let k = 0; k <= rows; k++) {
      const t = k / rows
      const h = bottom - 0.65 + (peak + 0.52 - bottom) * t
      const ragged = 0.36 * Math.sin(h * 0.67 + m * 0.31) + 0.28 * Math.cos(m * 2) + a * 0.79
      const n =
        crest +
        0.8 +
        ragged +
        Math.pow(1 - t, 1.8) * 1.27 -
        gap * (1.26 + 2.1 * Math.sin(Math.PI * (t * 0.82 + 0.13)) + a * 0.94)
      const first = xyz.length / 3
      const sampleM = m + 0.22 * Math.sin(h * 0.35) + 0.11 * d
      const floor = g.onMesh(araX(sampleM, n), araZ(sampleM, n)) - 0.6
      lip = floor + fade * (h - floor + (rng() - 0.5) * 0.73)
      side = n
      xyz.push(...p(sampleM, n, lip).toArray())
      uv.push(m * 0.083, h * 0.116)
      if (i && k) {
        const prev = first - stride
        indices.push(prev - 1, first - 1, first, prev - 1, first, prev)
      }
    }
    // Continue down to the measured terrain in broken ledges. A single
    // polygon from lip to bank stretches one stone across the entire flank.
    const end = crest + (upper ? 12.7 : 13.7) + 1.83 * Math.sin(m * 0.58)
    const seam = g.onMesh(araX(m, end), araZ(m, end))
    for (let k = 1; k <= back; k++) {
      const idx = xyz.length / 3,
        t = k / back
      const crestDist = side + t * (end - side)
      const ripple = Math.sin(t * Math.PI)
      const longitudinal = m + ripple * (0.57 * Math.sin(1.42 * m + 3 * t) + 0.67 * Math.cos(1.7 * k + m))
      const stone =
        ripple * fade * (0.83 * Math.cos(m * 1.43 - t * 2.19) + 0.44 * Math.sin(k * 1.44 - m * 2.05))
      const h = lip + (Math.min(lip - 0.25, seam - 0.51) - lip) * t + stone
      xyz.push(...p(longitudinal, crestDist, h).toArray())
      uv.push(m * 0.083, peak * 0.116 + t * Math.hypot(lip - seam, end - side) * 0.11 + 0.19 * stone)
      if (i) {
        const prev = idx - stride
        indices.push(prev - 1, idx - 1, idx, prev - 1, idx, prev)
      }
    }
  }
  surface(b.root, xyz, uv, indices, surfaces.cliff).name = '아라폭포 암벽'
  for (let m = left - 1; m < right + 2; m += 2.45 + rng() * 4) {
    const size = 0.88 + rng() * 2.2
    b.rock(p(m, crest + 1.64 + rng() * 2, crestAt(s, m) - 0.53), size, rng)
    if (high) b.rock(p(m + rng() * 1.56, crest - 0.14, bottom - 0.05), size * 0.71, rng)
  }
}

export function* aramaru(b: Batch, g: Ground, water: T.ShaderMaterial, high: boolean) {
  const distance = Math.abs(g.centre - falls.m)
  const span = Math.abs(g.centre - skywalk.m)
  if (span < 1110) {
    outlook(b, g, span < 490)
    yield
  }
  if (distance > 1050) return
  const near = distance < 558
  const p = pointAt(b.root.position)
  const railing = (left: number, right: number, n: number, h: number) => {
    const count = Math.ceil((right - left) / (near ? 3.8 : 7.5))
    for (let i = 0; i <= count; i++) {
      const m = left + (i * (right - left)) / count
      b.bar(0x4f514e, p(m, n, h - 0.055), p(m, n, h + 1.17), 0.068, true, true)
    }
    for (const y of near ? [0.28, 0.688, 1.125] : [1.125])
      b.beam(0x754632, p(left, n, h + y), p(right, n, h + y), 0.109, 0.094)
  }
  for (const [i, s] of cascades.entries()) {
    const { left, right, bottom, crest } = s
    rocks(b, g, s, high && near, !!i)
    // Service walk at the foot and the cross-slope path at n=126.5 m
    // from OSM 1531925403 and 1531925419.
    const a = i ? 10338 : left - 6.2,
      z = i ? 10502 : right + 6.9
    const n = i ? 126.5 : 95.3
    const rim = bottom + 0.17
    b.beam(surfaces.pier, p(a, n, bottom - 1.19), p(z, n, bottom - 1.19), 7.22, 2.49)
    b.beam(surfaces.pavers, p(a, n, bottom + 0.115), p(z, n, bottom + 0.115), 7.31, 0.107)
    railing(a, z, n - 3.59, rim)
    if (near) railing(a, z, n + 3.54, rim)
    b.beam(
      0x799394,
      p(left, crest - 3.09, bottom - 0.164),
      p(right, crest - 3.09, bottom - 0.164),
      7.21,
      0.31,
    )
    yield
  }
  if (near) {
    const steps = high ? 88 : 46
    for (let i = 0; i <= steps; i++) {
      const f = i / steps,
        m = 10521 - 18 * f,
        n = 98 + 28 * f
      const h = falls.bottom + 0.22 + 17 * f
      b.box(0x8c6953, p(m, n, h - 0.18), 3.08, 0.46, 40 / steps, 0.6)
    }
    for (const s of [-1, 1]) {
      const a = p(10521 + s * 1.04, 98 - s * 0.85, falls.bottom + 0.16)
      const end = p(10503 + s * 1.04, 126 - s * 0.85, falls.step + 0.16)
      b.beam(0x6b4832, a.clone().add(v(0, 1.21)), end.clone().add(v(0, 1.21)), 0.105, 0.101)
      for (let i = 0; i <= 18; i++) {
        const q = a.clone().lerp(end, i / 18)
        b.bar(0x654738, q, q.clone().add(v(0, 1.28)), 0.099, true)
      }
    }
  }
  waterfall(b.root, water, high, near)
}
