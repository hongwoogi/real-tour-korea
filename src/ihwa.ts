import { EarthBank } from './earth-bank'
import * as T from 'three'
import { canvasTexture, surfaces } from './assets'
import { type Batch, surface } from './geometry'
import type { Ground } from './terrain'
import { clamp } from './route'

// The city publishes lane widths, not barrier locations. Reconstruct the
// uphill catch fence, revetments and downhill W-beam from terrain and slope.
// One small cutout covers the wire diamonds and twisted horizontal cables.
let screen: T.MeshStandardMaterial | undefined
export function catchNet() {
  if (screen) return screen
  const map = canvasTexture(256, 256, (c) => {
    c.strokeStyle = '#6d7267'
    c.lineWidth = 1.7
    c.beginPath()
    for (let i = -8; i <= 16; i++) {
      for (const x of [-1, 1]) {
        c.moveTo(i * 32, 0)
        c.lineTo(i * 32 + x * 256, 256)
      }
    }
    c.stroke()
    for (let i = 0; i < 4; i++) {
      c.fillStyle = '#41463e'
      c.fillRect(0, i * 64 + 29, 256, 6)
      c.fillStyle = '#858b7f'
      c.fillRect(0, i * 64 + 29, 256, 2)
    }
  })
  map.wrapT = map.wrapS = T.RepeatWrapping
  return (screen = new T.MeshStandardMaterial({
    map,
    side: T.DoubleSide,
    alphaTest: 0.36,
    roughness: 0.76,
    metalness: 0.3,
  }))
}

export function passBarrier(
  batch: Batch,
  ground: Ground,
  start: number,
  from: number,
  to: number,
  side: number,
  near: boolean,
  mobile: boolean,
) {
  const track = ground.route,
    base = batch.root.position
  const points: number[] = [],
    uv: number[] = [],
    edges: number[] = []
  if (from >= to) return
  const forest = (m: number) => m < 252528
  const n = Math.ceil((to - from) / (near ? 3.2 : 5.34))
  function corner(d: number) {
    const m = start + d,
      f = track.frame(m),
      width = track.half(m)
    const q = f.offset(side * 18)
    const height = track.atlas.sample(q.x, q.z).bed - f.p.y
    // Continuous cap through chunk boundaries, even as the DEM slope varies.
    const wall = clamp((height - 7.9) * 0.46, 0, 2.5) * clamp((252528 - m) / 39)
    const at = (x: number, y: number) => f.offset(side * (width + x), y).sub(base)
    return { m, at, height, wall, yaw: f.yaw }
  }
  function post(p: ReturnType<typeof corner>, tall: boolean) {
    if (tall) {
      const top = 1.92 + p.wall
      batch.box(0x596157, p.at(0.75, (top - 0.26) / 2), 0.085, top + 0.26, 0.077, p.yaw, true)
      if (near) batch.box(0x838a83, p.at(0.75, top), 0.106, 0.039, 0.11, p.yaw, true)
    } else {
      batch.box(0x6c716e, p.at(0.69, 0.263), 0.134, 1.08, 0.128, p.yaw, true)
      if (near) {
        batch.box(0x808780, p.at(0.578, 0.551), 0.143, 0.225, 0.094, p.yaw, true)
        batch.box(0x5c5c50, p.at(0.405, 0.543), 0.031, 0.041, 0.037, p.yaw)
        if (Math.round(p.m / 3.2) % 4 === 1) {
          batch.box(0x585c5a, p.at(0.68, 0.881), 0.078, 0.18, 0.087, p.yaw, true)
          batch.box(0xe6ad4b, p.at(0.68, 0.917), 0.102, 0.081, 0.1, p.yaw)
        }
      }
    }
  }
  const fill = new EarthBank(batch.root, ground)
  function behind(p: ReturnType<typeof corner>, previous?: number) {
    const axis = track.frame(p.m).right
    const q = p.at(1.06, p.wall + 0.072).add(base)
    return fill.row(previous, q.x, q.y, q.z, axis.x, axis.z, 1, Math.max(0.04, p.wall))
  }
  let a = corner(from),
    chain = false,
    prior: number | undefined
  for (let i = 1; i <= n; i++) {
    const b = corner(from + (i * (to - from)) / n),
      m = (a.m + b.m) / 2
    const steep = side > 0 ? a.height + b.height > 5.3 : a.height + b.height < -5.88
    const keep = forest(m) || (steep && m < 253273)
    const open =
      !keep ||
      ground.connections.sideOpen(m, side, (b.m - a.m) * 0.5 + 0.5) ||
      track.stations.some((s) => Math.abs(s.at - m) < 8)
    if (open) {
      if (chain) post(a, side > 0)
      chain = false
      prior = undefined
      a = b
      continue
    }
    post(a, side > 0)
    chain = true
    if (side < 0) {
      batch.beam(near ? 0x777d7b : 0x939894, a.at(0.51, 0.54), b.at(0.51, 0.54), 0.06, 0.326)
      if (near)
        for (const y of [0.441, 0.641]) batch.beam(0xadb3ae, a.at(0.452, y), b.at(0.452, y), 0.072, 0.082)
    } else {
      const top = (p: ReturnType<typeof corner>, h: number) => p.at(0.709, p.wall + h)
      if (Math.max(a.wall, b.wall) > 0.005) {
        prior = behind(b, prior ?? behind(a))
        // Seal the uphill side with a solid toe and a slightly projecting cap.
        batch.beam(surfaces.pier, a.at(0.98, a.wall - 1.52), b.at(0.98, b.wall - 1.52), 0.88, 3.22)
        batch.beam(0x89847b, a.at(0.96, a.wall + 0.105), b.at(0.96, b.wall + 0.105), 0.938, 0.126)
      } else prior = undefined
      for (const y of near && !mobile ? [0.25, 0.43, 1.18, 1.818] : [0.25, 1.818])
        batch.beam(0x747b71, top(a, y), top(b, y), y === 0.25 ? 0.068 : 0.031, y === 0.25 ? 0.086 : 0.032)
      if (near) {
        const k = points.length / 3
        for (const p of [a, b]) {
          points.push(...top(p, 0.111).toArray(), ...top(p, 1.83).toArray())
          const u = (p.m - start) * 0.9375
          uv.push(u, 0, u, 1.625)
        }
        edges.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      }
    }
    a = b
  }
  if (chain) post(a, side > 0)
  fill.finish()
  if (edges.length) surface(batch.root, points, uv, edges, catchNet())
}
