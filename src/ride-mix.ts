import { startArch } from './arches'
import { coveredLimits } from './bore'
import { canalCut } from './roadside'
import { clamp } from './route'
import type { Trip } from './trip'
import { walkingPosition } from './walkway'

// The bike in traveler.ts has a wheel radius of 336 mm. Use the same radius
// for a 24-tooth freehub.
const clicksPerMetre = 24 / (2 * Math.PI * 0.336)

export type Motion = Pick<Trip, 'speed' | 'cadence' | 'crank' | 'braking' | 'driveForce' | 'freewheelSpeed'> &
  Partial<Pick<Trip, 'pace'>>
export type RoadSound = {
  surface: number
  cover: number
  wet: number
}

export function roadSound(t: Trip, wet: boolean): RoadSound {
  const m = t.position
  const way = t.route.link(m)
  // Match the special paving used at the gate and the two bridge approaches.
  let surface = way.code
  if (way.deck || way.name === '팔당대교' || m >= t.route.total - 56) surface = 0
  else if (m < startArch || way.name === '수산대교') surface = 4
  else if (m >= 133245 && m < 133493) surface = 2
  let cover = 0
  if (way.structure === 2) {
    const tube = coveredLimits(t.route, way)
    cover = clamp(Math.min(m - tube.start, tube.end - m) / 7)
    surface = 0
  }
  const water = t.options.condition === 'rain' ? 0.38 + t.options.intensity * 0.62 : wet ? 0.18 : 0
  return { surface, cover, wet: water * (1 - cover) }
}

// Order of the first five groups in tools/footsteps.py. Water is a separate
// layer, so a wet board still sounds like a board.
export const footSurfaces = ['아스팔트', '콘크리트', '보도블록', '나무 데크', '자갈길'] as const
export function walkingGround(t: Trip, wet: boolean) {
  const road = roadSound(t, wet)
  const m = t.position
  const { x, up } = walkingPosition(t.route, m, t.direction)
  // The approach can straddle both lanes. Wait until the walker has
  // actually crossed the edge, including the raised Anyang bridge ramp.
  if (m >= t.route.total - 56 || up > 0.001) road.surface = 4
  else if (up > 0 && x < -t.route.half(m))
    road.surface = canalCut(m) || t.route.link(m).name === '선동~미사동' ? 2 : 4
  const { surface, cover } = road
  const material = surface === 6 ? 4 : surface === 3 ? 3 : surface === 4 ? 2 : surface === 2 ? 1 : 0
  return { material, cover, wet: road.wet }
}
export type WalkingGround = ReturnType<typeof walkingGround>

// The real-time and offline mixers both use the physics clock, never a
// position delta. A 20 km jump in a short journey must not create a gust.
export function rideLevels(t: Motion, road: RoadSound) {
  const { cadence, crank, driveForce, braking, freewheelSpeed: slip } = t
  const v = t.pace ?? t.speed
  const { surface, wet, cover } = road
  const wood = surface === 3,
    block = surface === 4,
    stone = surface === 6
  const moving = clamp(v / 0.7)
  const spin = clamp(cadence / 5.7)
  const load = clamp(driveForce / 86)
  const stroke = 1 - 0.15 * Math.cos(2 * (crank + 0.61))
  const roll = Math.sqrt(clamp(v / 6, 0, 2.25)) * moving
  const breeze = clamp(v / 6.4, 0, 2.2) ** 1.48
  const roughness = stone ? 1.39 : block ? 1.12 : wood ? 0.85 : surface === 2 ? 0.81 : 1
  return {
    chain: moving * Math.sqrt(spin) * (0.16 + 0.096 * load) * stroke,
    chainRate: clamp(0.28 + cadence * 0.102, 0.36, 1.48),
    hub: moving * Math.sqrt(clamp((slip - 0.14) / 3.2)) * 0.216,
    clicks: slip * clicksPerMetre,
    tire: roll * 0.327 * roughness,
    tireRate: 0.46 + 0.53 * clamp(v / 5.6, 0, 2),
    brightness: (wood ? 1800 : surface === 2 ? 2750 : 4100) + 225 * v + 1850 * wet,
    spray: roll * 0.19 * wet,
    gravel: stone ? roll * 0.28 : 0,
    joints: roll * (wood ? 0.195 : block ? 0.091 : 0),
    // Approximate twelve joints per 1.86 m of deck, fewer on paving stones.
    jointRate: Math.max(0.1, v / ((wood ? 0.155 : 0.31) * 30)),
    brake: braking ? Math.sqrt(moving) * (0.27 + roll * 0.16) : 0,
    wind: breeze * 0.217 * (1 - 0.54 * cover),
    windRate: 0.83 + clamp(v / 16) * 0.45,
    reflection: cover * 0.56,
  }
}

export type RideLevels = ReturnType<typeof rideLevels>

// An isolated six-second listen in Settings. It never advances the trip,
// so it works even before departure or after the finish.
export function listenMotion(seconds: number): Motion {
  const driving = 1 - clamp((seconds - 2.2) / 0.45)
  const speed = (4.1 + Math.min(seconds, 2.2) * 0.94) * clamp((6 - seconds) / 1.6)
  return {
    speed,
    cadence: 7.4 * driving,
    crank: seconds * 7.4,
    driveForce: 38 * driving,
    braking: seconds >= 4.4,
    freewheelSpeed: speed * (1 - driving),
  }
}
