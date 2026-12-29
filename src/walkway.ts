import type { Route, Link } from './route'
import { walkingStrip } from './roadside'

// Use only the separate pavement actually drawn by the renderer. A shared
// lane, tunnel, or a street with a sidewalk tag alone is not such a surface.
export function footway(link: Link | undefined) {
  return (
    !!link &&
    walkingStrip(link) &&
    !link.deck &&
    !link.noFoot &&
    link.name !== '팔당대교' &&
    link.name !== '수산대교'
  )
}
const smooth = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t))
export const anyangRamp = (side: number) => (side < 0 ? 10.5 : 13)
export function anyangLanding(route: Route, m: number) {
  return (
    route.link(m + anyangRamp(-1) + 0.8).name === '안양천교' ||
    route.link(m - anyangRamp(1) - 0.8).name === '안양천교'
  )
}

export function walkingPosition(route: Route, m: number, direction: 1 | -1 = 1) {
  const index = route.linkIndex(m)
  const link = route.links[index]
  const before = route.links[index - 1],
    after = route.links[index + 1]
  const deck =
    link.name === '안양천교'
      ? link
      : before?.name === '안양천교'
        ? before
        : after?.name === '안양천교'
          ? after
          : null
  if (deck && m > deck.start - anyangRamp(-1) - 15 && m < deck.end + anyangRamp(1) + 15) {
    // The bridge's 3 m sidewalk is raised 37 mm. Its two approach
    // slabs taper over different lengths (see anyang.ts).
    const d = Math.max(0, deck.start - m, m - deck.end)
    const length = anyangRamp(m < deck.start ? -1 : 1)
    const t = smooth(d / length)
    const w = smooth(1 - (d - length) / 15)
    const x = -4.08 * (1 - t) + (-route.half(m) + 0.44) * t
    return { x: w * x + (1 - w) * route.rideOffset(m, direction), up: w * (0.037 - 0.024 * t) }
  }
  if (!footway(link) || m < 384 || m > route.total - 56) return { x: route.rideOffset(m, direction), up: 0 }
  // Connect adjacent footways across map and construction boundaries.
  // Enter on the cycleway side of the 1.85 m strip. Allow room for
  // pedestrians travelling in the other direction nearer the outside edge.
  const reach = 18
  let first = index,
    last = index
  while (first > 0 && m - route.links[first].start < reach && footway(route.links[first - 1])) first--
  while (last + 1 < route.links.length && route.links[last].end - m < reach && footway(route.links[last + 1]))
    last++
  const distance = Math.min(
    m - route.links[first].start,
    route.links[last].end - m,
    m - 384,
    route.total - 56 - m,
  )
  const weight = smooth(distance / reach)
  const x = -route.half(m) - 0.68
  return {
    x: weight === 1 ? x : weight * x + (1 - weight) * route.rideOffset(m, direction),
    up: 0.001 * weight,
  }
}
