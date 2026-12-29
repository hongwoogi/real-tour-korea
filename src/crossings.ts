import { isApron } from './wontong'
import { Batch, v, place, piece } from './geometry'
import type { Ground } from './terrain'
import { type Route } from './route'
import { surfaces, solid, canvasTexture } from './assets'
import * as T from 'three'

const rust = surfaces.steel
const black = solid(0x353838, 0.49, 0.61)
const mark = new T.MeshStandardMaterial({
  map: canvasTexture(96, 512, (c) => {
    c.fillStyle = '#9b2f21'
    c.fillRect(0, 0, 96, 512)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = 'bold 55px Pretendard, sans-serif'
    c.fillStyle = '#f8ead8'
    Array.from('추월금지').forEach((ch, i) => c.fillText(ch, 48, 95 + i * 107))
  }),
})
export function railwayBridge(batch: Batch, route: Route, start: number, detail: boolean) {
  const root = batch.root,
    base = root.position
  function p(m: number, x: number, y: number, z = 0) {
    return route.frame(m).offset(x, y, z).sub(base)
  }
  // Timber deck on the former railway. Riveted through-trusses over the channel.
  for (let m = Math.max(start, 84504); m < Math.min(start + 64, 85088); m += 2) {
    for (const s of [-1, 1]) {
      const x = s * 2.18
      batch.beam(black, p(m, x, 1.28), p(m + 2, x, 1.28), 0.086, 0.071)
      batch.beam(black, p(m, x, 0.11), p(m + 2, x, 0.11), 0.066, 0.067)
      batch.beam(black, p(m, x, -0.1), p(m + 2, x, -0.1), 0.048, 0.25)
      const n = detail ? 16 : 8
      for (let i = 0; i < n; i++) {
        const d = m + (i * 2) / n
        batch.bar(black, p(d, x, 0.06), p(d, x, 1.28), i === 0 ? 0.051 : detail ? 0.018 : 0.023, true)
      }
    }
    if (m % 8 !== 0) continue
    if (m >= 84688 && m < 84944) {
      const end = m + 8,
        y = 6.43
      const first = (m - 84688) % 64 === 0
      for (const s of [-1, 1]) {
        const x = s * 2.4
        batch.beam(rust, p(m, x, -0.48), p(end, x, -0.48), 0.4, 0.74)
        batch.beam(rust, p(m, x, y), p(end, x, y), 0.37, 0.396)
        batch.beam(rust, p(m, x, -0.58), p(m, x, y), 0.42, first ? 0.45 : 0.283)
        const diag = m % 16 === 0
        batch.beam(rust, p(m, x, diag ? -0.12 : y), p(end, x, diag ? y : -0.12), 0.271, 0.214)
        batch.beam(rust, p(m, x, 4.94), p(m, s * 1.08, y), 0.24, 0.213)
        if (detail) {
          const f = route.frame(m)
          for (const top of [-0.13, 5.84]) {
            batch.box(rust, p(m, x - 0.21 * s, top + 0.27), 0.063, 0.78, 0.77, f.yaw)
            for (const k of [-0.27, 0, 0.27])
              for (const l of [-0.21, 0, 0.21]) {
                batch.box(0x734c34, p(m, x - s * 0.248, top + 0.27 + k, l), 0.042, 0.047, 0.047, f.yaw)
              }
          }
        }
      }
      batch.beam(rust, p(m, -2.61, y), p(m, 2.61, y), 0.286, 0.435)
      batch.beam(rust, p(m, -2.36, y), p(end, 2.36, y), 0.161, 0.178)
      batch.beam(rust, p(m, 2.36, y), p(end, -2.36, y), 0.161, 0.178)
      if (m === 84688 || m === 84816) {
        const frame = place(root, route.frame(m), 2.4, 2.3)
        piece(frame, new T.PlaneGeometry(0.294, 1.511), mark, v(0, 0, 0.249))
      }
      if (end === 84944) {
        for (const s of [-1, 1]) batch.beam(rust, p(end, s * 2.4, -0.3), p(end, s * 2.4, y), 0.41, 0.4)
        batch.beam(rust, p(end, -2.6, y), p(end, 2.6, y), 0.37, 0.445)
      }
    }
  }
}

export function roadside(
  batch: Batch,
  route: Route,
  ground: Ground,
  start: number,
  side: (s: number) => number,
) {
  const base = batch.root.position
  // The roadside photos show the small distribution line on the left
  // uphill at Bakjin and opposite the netted slope on the Aengseong road.
  const verge = (s: number) =>
    route.link(s).survey === 'pass' || (s > 484570 && s < 484896) || (s > 164860 && s < 165224) ? -1 : side(s)
  const mast = (s: number, y: number, x = 0) =>
    route
      .frame(s)
      .offset(verge(s) * (route.half(s) + 1.57) + x, y)
      .sub(base)
  const hasPole = (s: number) => {
    const segment = route.link(s)
    if (segment.survey === 'pass' && (s < 250240 || (s < 252544 && s % 64 !== 0))) return false
    return (
      segment.structure === 0 &&
      (segment.code === 1 || isApron(segment)) &&
      ground.headroom(s) > 10.5 &&
      route.link(s + 9).structure === 0 &&
      route.link(s - 9).structure === 0 &&
      !route.stations.some((st) => Math.abs(st.at - s) < 5)
    )
  }
  for (let s = start; s < start + 64; s += 32) {
    if (!hasPole(s)) continue
    const p = mast(s, -0.81)
    batch.model('concrete-utility-pole2', p, 10.1, route.frame(s).yaw, 0xddd5cd, true)
    for (const j of [-1, 0, 1]) batch.bar(0x515654, mast(s, 8.68, j * 0.86), mast(s, 8.89, j * 0.86), 0.054)
    batch.beam(0x737a78, mast(s, 8.67, -1.03), mast(s, 8.67, 1.03), 0.094, 0.093)
    const next = s + (route.link(s).survey === 'pass' && s < 252544 ? 64 : 32)
    if (!hasPole(next) || verge(next) !== verge(s) || ground.headroom((s + next) * 0.5) < 10.5) continue
    for (const j of [-1, 0, 1]) {
      const a = mast(s, 8.89, j * 0.86),
        b = mast(next, 8.89, j * 0.86)
      const sag = Math.min(0.78, 0.00056 * a.distanceToSquared(b))
      const wire = (t: number) =>
        a
          .clone()
          .lerp(b, t)
          .add(v(0, -4 * sag * t * (1 - t)))
      for (let i = 0; i < 7; i++) batch.bar(0x272729, wire(i / 7), wire((i + 1) / 7), 0.017, true)
    }
  }
}
