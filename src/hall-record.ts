import { northSuffix, rideTrace } from './hall-trace'

export type Group = 'normal' | 'boost' | 'saved'
type Leg = {
  position: number
  ms: number
  dm: number
  stamps: string[]
  ticket?: string
}
export type Result = {
  course: string
  main: Leg
  north: Leg
  seconds: number
  dm: number
  group: Group
}

function completed(leg: string, count: number): Leg | undefined {
  try {
    const data = JSON.parse(localStorage.getItem('realtour.v1.' + leg) || 'null')
    if (
      !data ||
      !Number.isFinite(data.elapsed) ||
      !(data.elapsed > 0) ||
      !Number.isFinite(data.travelled) ||
      !(data.travelled > 0) ||
      !Number.isFinite(data.position) ||
      !Array.isArray(data.stamps) ||
      data.stamps.length !== count ||
      !data.stamps.every((d: unknown) => typeof d === 'string' && d.length)
    )
      return
    return {
      position: data.position,
      ms: Math.round(data.elapsed * 1000),
      dm: Math.round(data.travelled * 10),
      stamps: data.stamps,
    }
  } catch {
    return
  }
}

// Revisit timers, preview positions and the 633 km guide scale are deliberately
// excluded. The two persisted Rust odometers and moving clocks are the result.
export async function personalResult(course: string, count: number): Promise<Result | undefined> {
  if (count !== 26) return
  const main = completed(course, 25)
  const north = completed(course + northSuffix, 1)
  if (!main || !north) return
  const a = rideTrace(course)
  const b = rideTrace(course + northSuffix)
  let group: Group = 'saved'
  if (a && b && a.state.run === b.state.run) {
    await Promise.all([a.flush(), b.flush()])
    const valid = (s: typeof a.state, leg: Leg) =>
      !s.failed && s.ticket && s.pending.length === 0 && leg.dm === s.dm && leg.ms === s.ms
    if (valid(a.state, main) && valid(b.state, north)) {
      main.ticket = a.state.ticket
      north.ticket = b.state.ticket
      group = a.state.boost || b.state.boost ? 'boost' : 'normal'
    }
  }
  return {
    course,
    main,
    north,
    group,
    dm: main.dm + north.dm,
    seconds: Math.floor((main.ms + north.ms) / 1000),
  }
}
