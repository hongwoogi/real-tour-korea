import type { Vector3 } from 'three'
import type { Route, Link, Frame } from './route'

export const chunkSize = 64

export function waterSide(track: Route, m: number) {
  const d = track.shore(m)
  return m < 350 ? 1 : m >= 3030 && m < 18300 ? -1 : Math.abs(d) < 180 ? Math.sign(d) : 0
}

export function walkingStrip(road: Link) {
  return road.segregated && road.structure !== 2 && !road.shared && road.name !== '북한강철교'
}

// A tile boundary has no geographic meaning. Retain even the shortest span
// so the approach rail, bridge deck, footway, verge and portal agree.
export function roadSpans(track: Route, start: number) {
  const spans = []
  const end = Math.min(start + chunkSize, track.total)
  let p = start
  for (let i = track.linkIndex(p); p < end && i < track.links.length; i++) {
    const way = track.links[i],
      q = Math.min(end, way.end)
    const mid = (p + q) * 0.5
    const entrance = start === 320
    const coast = start < 320
    const tunnel = way.structure === 2
    const bridge = way.structure === 1 || way.name === '수산대교 진출로'
    const approach = !bridge && mid >= track.total - 56
    const side = waterSide(track, mid),
      shore = Math.abs(track.shore(mid))
    const deck = bridge || (!coast && !entrance && !tunnel && !approach && overWater(track, p, q))
    const path = walkingStrip(way) && !coast && !entrance && !approach
    const rail = deck
      ? 2
      : coast || tunnel || approach || entrance
        ? 0
        : shore < 32 || (mid > 3030 && mid < 18300) || way.code === 3
          ? side
          : 0
    spans.push({ way, begin: p - start, end: q - start, shore, side, deck, tunnel, path, rail, approach })
    p = q
  }
  return spans
}

function overWater(track: Route, a: number, b: number) {
  // Some paths over sluices have no bridge tag. Require water on most of the
  // span, and never allow this fallback to leak through a tagged boundary.
  let wet = 0
  for (const u of [0.24, 0.5, 0.76]) {
    const { x, z } = track.pos(a + u * (b - a))
    if (track.atlas.sample(x, z).bank < -0.8) wet++
  }
  return wet >= 2
}

export function boothOffset(track: Route, m: number) {
  if (m > track.total - 1) {
    const f = track.frame(track.total),
      [x, z] = track.stations.at(-1)!.pos
    return (x - f.p.x) * f.right.x + (z - f.p.z) * f.right.z
  }
  if (m < 20) return 5.02
  const a = track.frame(m - 9).f,
    b = track.frame(m + 9).f
  const bend = a.x * b.z - a.z * b.x
  const frame = track.frame(m),
    site = track.stations.find((st) => st.at === m)
  const lateral = site
    ? (site.pos[0] - frame.p.x) * frame.right.x + (site.pos[1] - frame.p.z) * frame.right.z
    : 0
  const side =
    Math.abs(bend) > 0.35
      ? -Math.sign(bend)
      : Math.abs(lateral) > 1.2
        ? Math.sign(lateral)
        : waterSide(track, m) === -1
          ? 1
          : -1
  const extra = side < 0 && walkingStrip(track.link(m)) ? 1.99 : 0
  return side * (track.half(m) + 1.83 + extra)
}

// Stations bracket visible features in the reference views. These intervals,
// bar heights and materials are an interpretation, not an inventory of assets.
export const cuts = [
  { from: 133245, to: 133493, side: 1, mesh: true },
  { from: 164947, to: 165195, side: 1, mesh: true },
  { from: 164964, to: 165184, side: -1, mesh: false },
  { from: 484584, to: 484826, side: 1, mesh: true },
  { from: 484616, to: 484703, side: -1, mesh: false },
  { from: 484718, to: 484856, side: -1, mesh: true },
]
export const canalCut = (m: number) => m >= 9152 && m < 11520
export const atFence = (m: number, side: number) =>
  cuts.some((r) => m >= r.from && m < r.to && r.side === side)
export const clearBank = (m: number, side: number) => (side > 0 && canalCut(m)) || atFence(m, side)
// Keep the low chase camera on the rider's side of a wire screen or a
// cutting. Preserve orbit distance by retreating along the road. Fades
// overlap chunk ends, so rotating while riding through a portal is smooth.
export function clearCutting(eye: Vector3, m: number, frame: Frame, half: number) {
  const x = (eye.x - frame.p.x) * frame.right.x + (eye.z - frame.p.z) * frame.right.z
  const side = Math.sign(x)
  let weight = 0
  let inset = 0.06
  if (m > 9132 && m < 11540 && side > 0) {
    inset = -0.69
    weight = Math.min(m - 9132, 11540 - m) / 13
  } else {
    for (const r of cuts)
      if (r.mesh && side === r.side && m > r.from - 21 && m < r.to + 21) {
        weight = Math.max(weight, Math.min(m - r.from + 21, r.to + 21 - m) / 12)
      }
  }
  if (weight <= 0) return
  const over = Math.abs(x) - half + inset
  if (over <= 0) return
  const t = Math.min(1, weight),
    dx = side * (over - 0.17 * Math.tanh(over / 0.17)) * t * t * (3 - 2 * t)
  const z = (eye.x - frame.p.x) * frame.f.x + (eye.z - frame.p.z) * frame.f.z
  const length = Math.sqrt(z * z + dx * (2 * x - dx))
  eye.addScaledVector(frame.right, -dx).addScaledVector(frame.f, -length - z)
}
