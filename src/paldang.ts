import { Batch } from './geometry'
import { solid, surfaces } from './assets'
import type { Link, Route, Frame } from './route'
import type { Vector3 } from 'three'

const green = solid(0x779989, 0.43, 0.39)
const silver = solid(0xd1d9d8, 0.47, 0.38)

const main = 73962,
  leave = 74362

// The third-person camera may orbit to the river side of the rider. A
// screen that high would otherwise pass between the camera and bicycle.
export function clearFence(position: Vector3, m: number, frame: Frame) {
  if (m < main - 17 || m > leave + 17) return
  const t = Math.max(0, Math.min(1, (m - main + 17) / 10, (leave + 17 - m) / 10))
  const x = (position.x - frame.p.x) * frame.right.x + (position.z - frame.p.z) * frame.right.z
  if (x <= 0.88) return
  const delta = (x - 0.88 - 0.18 * Math.tanh((x - 0.88) / 0.18)) * t * t * (3 - 2 * t)
  const z = (position.x - frame.p.x) * frame.f.x + (position.z - frame.p.z) * frame.f.z
  // Restore orbit distance when sliding along the screen. A lateral
  // clamp on its own would cut off the rider at wide viewing angles.
  const retreat = Math.sqrt(z * z + delta * (2 * x - delta)) - Math.abs(z)
  position.addScaledVector(frame.right, -delta).addScaledVector(frame.f, z < 0 ? -retreat : retreat)
}

// The 3 m OSM bicycle way includes both curved ramps. Only its middle
// follows the outside edge of the 24 m road bridge (record 115727).
export function paldang(
  batch: Batch,
  track: Route,
  way: Link,
  start: number,
  begin: number,
  end: number,
  detailed: boolean,
  mobile: boolean,
) {
  const base = batch.root.position
  const frame = (d: number) => track.frame(start + d)
  const p = (d: number, x: number, y: number) => frame(d).offset(x, y).sub(base)
  for (const [a, b, screen] of [
    [begin, Math.min(main - start, end), 0],
    [Math.max(main - start, begin), Math.min(leave - start, end), 1],
    [Math.max(leave - start, begin), end, 0],
  ]) {
    if (b - a < 0.001) continue
    const pieces = Math.ceil((b - a) / (screen ? 4 : 1.55))
    for (let i = 0; i < pieces; i++) {
      const u = a + ((b - a) * i) / pieces,
        w = a + ((b - a) * (i + 1)) / pieces
      const left = frame(u),
        right = frame(w)
      const beam = (finish: Parameters<Batch['beam']>[0], x: number, y: number, width: number, h: number) =>
        batch.beam(finish, left.offset(x, y).sub(base), right.offset(x, y).sub(base), width, h)
      beam(surfaces.formwork, 0.01, -0.31, 3.57, 0.55)
      beam(0x40605c, 0.04, -0.82, 2.16, 0.52)
      beam(0x66817d, 0.04, -1.11, 2.29, 0.099)
      for (const side of [-1, 1]) {
        const x = side * 1.623
        beam(surfaces.formwork, x, 0.056, 0.268, 0.171)
        if (screen && side === 1) {
          beam(silver, x, 0.384, 0.089, 0.077)
          beam(silver, x, 1.18, 0.085, 0.073)
          beam(silver, x, 1.91, 0.079, 0.073)
          beam(silver, x - 0.186, 2.37, 0.081, 0.082)
        } else {
          beam(green, x, 1.097, 0.108, 0.123)
          for (const y of detailed ? [0.33, 0.47, 0.61, 0.751] : [0.46, 0.73])
            beam(silver, x, y, 0.081, 0.068)
        }
      }
    }
    const spacing = 2.2
    const line = (d: number, side: number, large: boolean) => {
      const f = frame(d),
        x = 1.623 * side,
        wide = large ? 0.094 : 0.031
      const height = screen && side === 1 ? 1.913 : 1.111
      // Use the true curved segment frame so the angle of the wire stays
      // perpendicular to the path, including at the approach seam.
      const y = (height + 0.139) * 0.5
      batch.box(
        large ? (screen && side === 1 ? silver : green) : 0xcdd9da,
        f.offset(x, y).sub(base),
        wide,
        height - 0.139,
        wide,
        f.yaw,
      )
      if (screen && side === 1) {
        batch.beam(
          large ? silver : 0xcdd9da,
          f.offset(x, 1.9).sub(base),
          f.offset(x - 0.184, 2.374).sub(base),
          wide,
          wide,
        )
      }
      if (detailed && large) batch.box(0x596f73, f.offset(x, 0.16).sub(base), 0.174, 0.077, 0.23, f.yaw)
    }
    const from = way.start - start
    for (let i = Math.ceil((a - from) / spacing); i * spacing + from < b; i++) {
      const d = i * spacing + from
      if (d >= a - 0.0001) {
        line(d, -1, true)
        line(d, 1, true)
      }
    }
    if (screen) {
      const count = detailed ? (mobile ? 11 : 16) : 6
      const step = spacing / count
      for (let i = Math.ceil((a - from) / step); i * step + from < b; i++) {
        if (i % count) line(i * step + from, 1, false)
      }
    } else {
      // Independent support on the approach. Leave the lower route
      // completely free at the crossing. The vehicle deck has its own piers.
      const phase = a + start < main ? way.start : leave
      for (let m = phase + 13; m < b + start; m += 23) {
        if (m < a + start || !track.pierClear(m)) continue
        batch.bar(surfaces.pier, p(m - start, 0, -0.9), p(m - start, 0, -34), 1.17)
      }
    }
  }
}
