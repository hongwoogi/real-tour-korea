import { surfaces } from './assets'
import { type Batch, v } from './geometry'
import {
  crestStart,
  dx,
  dz,
  damGates,
  gatePitch,
  gateStart,
  gateEnd,
  gateWidth,
  gateHeight,
} from './paldang-levels'

// Radial gates and buttresses seen from the old railway. Plan position,
// individual opening size and number of gates are sourced. The curve,
// trunnions, machinery, deck elevation and colours are visual estimates.
export function* paldangDam(batch: Batch, profile: number[]) {
  const origin = batch.root.position
  const pt = (s: number, y: number, d: number) =>
    v(crestStart[0] + dx * s + dz * d - origin.x, y - origin.y, crestStart[1] + dz * s - dx * d - origin.z)
  const yaw = -Math.atan2(dz, dx)
  const box = (
    finish: Parameters<Batch['box']>[0],
    s: number,
    y: number,
    d: number,
    length: number,
    h: number,
    w: number,
  ) => batch.box(finish, pt(s, y, d), length, h, w, yaw)
  const level = (s: number) => {
    const along = (s * (profile.length - 1)) / Math.hypot(264, 429)
    const i = Math.floor(along)
    return 0.1 * (profile[i] + (profile[i + 1] - profile[i]) * (along - i))
  }
  const concrete = surfaces.formwork
  const pier = surfaces.pier
  const metal = 0x4c5f62,
    gate = 0x324c4e
  const thick = gatePitch - gateWidth
  const top = 26.72,
    low = top - gateHeight
  const edge = (u: number) => -7 - 3.3 * 4 * u * (1 - u)
  for (let i = 0; i <= damGates; i++) {
    const s = gateStart + i * gatePitch
    const deck = level(s)
    const range = pt(s, 22, 4).length()
    if (range > 1500) continue
    if (i % 4 === 0) yield
    box(concrete, s, deck * 0.5 - 1, -5, thick, deck + 0.2, 30)
    box(pier, s, deck * 0.5 - 1, 11, thick - 0.32, deck - 0.3, 3)
    box(0x73766b, s, 6.57, 12.55, thick - 0.25, 1.56, 0.18)
    box(0xc3bfae, s, deck - 0.32, -5, thick + 0.42, 0.56, 18)
    if (range < 740) {
      box(0xb1b2a7, s, deck + 1.01, -5.5, 3.65, 2.3, 3.2)
      box(0x566b6e, s, deck + 2.25, -5.5, 3.95, 0.27, 3.5)
      box(0x273d43, s, deck + 1.4, -3.86, 2.83, 0.6, 0.07)
      batch.beam(pier, pt(s, 8.5, 19), pt(s, deck - 1, 9), thick - 0.38, 1.56)
    }
    if (i === damGates) continue
    const centre = s + gatePitch / 2
    // Spillway crest and curved steel skin, with an apron below the low pool.
    box(concrete, centre, 4.49, -8.5, gateWidth + 0.2, 11, 27)
    batch.beam(pier, pt(centre, 9.09, 3.5), pt(centre, 4.35, 20), gateWidth, 0.95)
    const count = range < 780 ? 6 : 2
    for (let j = 0; j < count; j++) {
      const u = j / count,
        w = (j + 1) / count
      batch.beam(
        gate,
        pt(centre, low + gateHeight * u, edge(u)),
        pt(centre, low + gateHeight * w, edge(w)),
        gateWidth + 0.06,
        0.52,
      )
      if (count === 6) {
        box(metal, centre, low + gateHeight * u, edge(u) + 0.51, gateWidth, 0.34, 0.81)
        for (const shift of [-6.9, 6.9]) {
          const m = centre + shift
          batch.beam(
            metal,
            pt(m, low + gateHeight * u, edge(u) + 0.79),
            pt(m, low + gateHeight * w, edge(w) + 0.79),
            0.42,
            1,
          )
        }
      }
    }
    if (range >= 725) continue
    for (const shift of [-7.45, 7.45]) {
      const m = centre + shift,
        hub = pt(m, 17.8, 8.6)
      for (const fraction of [0.16, 0.5, 0.84])
        batch.beam(metal, pt(m, low + gateHeight * fraction, edge(fraction) + 0.5), hub, 0.56, 0.69)
      batch.bar(0x6d7770, hub, pt(centre + Math.sign(shift) * 10.41, 17.8, 8.6), 1.32)
    }
    box(0x6f8885, centre, 28.35, -4.6, gateWidth, 0.94, 1.2)
    for (const y of [29.02, 29.64]) box(0xc5c5bb, centre, y, -4.15, gateWidth, 0.09, 0.09)
  }
  // Four turbine outlets at the right bank. Keep the mapped powerhouse
  // buildings, which are generated separately from their individual footprints.
  if (pt(430, 22, 5).length() > 1480) return
  box(concrete, 8, 13, 0, 15, 29, 48)
  for (let i = 0; i < 4; i++) {
    const s = gateEnd + 11.5 + 18 * i
    const roof = level(s) - 1.14
    box(concrete, s, roof * 0.5 - 1, -4, 18.05, roof + 1.9, 37)
    box(0x223033, s, 5.3, 14.7, 13, 7.1, 0.4)
    box(pier, s, 9.62, 15.7, 18, 1.68, 4)
    box(0x808480, s, 13.4, 14.63, 17.9, 0.62, 0.56)
    for (const offset of [-8.2, 8.2]) {
      box(pier, s + offset, 9, 18.6, 1.68, 18, 13.8)
      batch.beam(concrete, pt(s + offset, 18, 24.55), pt(s + offset, roof - 1, 14), 1.68, 2.8)
    }
  }
  box(concrete, gateEnd + 79.5, 13.8, 1, 13, 31, 40)
}
