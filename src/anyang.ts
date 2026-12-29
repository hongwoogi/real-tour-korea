import type { Material } from 'three'
import type { Link, Route } from './route'
import * as T from 'three'
import { Batch, v, surface } from './geometry'
import { surfaces } from './assets'
import { anyangRamp } from './walkway'

// Seoul project 2012023100599. Keep the OSM cycleway under the player.
// Looking east, the pedestrian path is on the Han River (north) side.
// Total width = 0.75 + 3 + 1 + 4 + 0.75 m. Piers and rails are approximate.
type Band = (
  material: Material,
  l: number,
  r: number,
  h0: number,
  h1: number,
  size: number,
  begin: number,
  end: number,
  physical: number,
) => void
export function anyang(
  b: Batch,
  track: Route,
  link: Link,
  start: number,
  begin: number,
  end: number,
  band: Band,
  near: boolean,
  mobile: boolean,
) {
  const base = b.root.position
  const strip = (mat: Material, l: number, r: number, top: number, bottom = top, period = 3.9) => {
    band(mat, l, r, top, bottom, period, begin, end, link.half)
  }
  strip(surfaces.terra, -6, -3, 0.037)
  strip(surfaces.concrete, -6.75, -6, 0.073)
  strip(surfaces.concrete, -6, -6, 0.037, 0.073)
  strip(surfaces.pier, -3, -2, 0.085)
  strip(surfaces.concrete, -3, -3, 0.085, 0.037)
  strip(surfaces.concrete, -2, -2, 0, 0.085)
  strip(surfaces.pier, 2, 2.75, 0.074)
  strip(surfaces.concrete, 2, 2, 0.074, 0)
  strip(surfaces.pier, -6.75, -6.75, 0.073, -0.836)
  strip(surfaces.pier, 2.75, 2.75, -0.836, 0.074)
  strip(surfaces.formwork, -6.75, 2.75, -0.835)
  const p = (d: number, x: number, h = 0) =>
    track
      .frame(start + d)
      .offset(x, h)
      .sub(base)
  // Both paths meet the approaches on the bank. The guide records
  // neither a junction radius nor a footpath centreline on dry land.
  for (const sign of [-1, 1]) {
    const endAt = sign < 0 ? link.start : link.end
    if (Math.abs(endAt - start - (sign < 0 ? begin : end)) > 0.001) continue
    const length = anyangRamp(sign)
    const steps = Math.ceil(length / 0.75)
    const xyz: number[] = [],
      uv: number[] = [],
      faces: number[] = []
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        blend = t * t * (3 - 2 * t)
      const d = endAt + length * t * sign
      const f = track.frame(d)
      const left = -6 + blend * (sign < 0 ? 2.25 : 2.4)
      const merge = Math.min(1, t * 2)
      const right = -3 + merge * merge * (3 - 2 * merge) * (3 - track.half(d) + 0.03)
      const h = 0.037 - 0.024 * t
      const edge = f.offset(left, h).sub(base),
        inner = f.offset(right, h).sub(base)
      xyz.push(...edge.toArray(), ...inner.toArray())
      uv.push(left / 3, (length * t) / 3, right / 3, (length * t) / 3)
      if (!i) continue
      const a = i * 2
      if (sign > 0) faces.push(a - 2, a - 1, a, a - 1, a + 1, a)
      else faces.push(a - 2, a, a - 1, a - 1, a, a + 1)
      const prev = new T.Vector3().fromArray(xyz, (a - 2) * 3)
      b.beam(surfaces.pier, prev.clone().add(v(0, -0.396)), edge.clone().add(v(0, -0.396)), 0.196, 0.803)
    }
    const walk = surface(b.root, xyz, uv, faces, surfaces.terra)
    walk.name = '안양천교 보행로 접속부'
  }
  const metal = 0x444c54
  for (const x of [-6.48, -2.51, 2.48]) {
    const divider = x === -2.51
    const top = divider ? 1.055 : 1.31
    const n = Math.ceil((end - begin) / 2)
    for (let i = 0; i <= n; i++) {
      const d = begin + (i * (end - begin)) / n
      const a = p(d, x),
        yaw = track.frame(start + d).yaw
      if (i < n || start + d >= link.end - 0.001) {
        b.box(metal, a.clone().add(v(0, (top + 0.05) * 0.5)), 0.084, top, 0.112, yaw)
        b.box(0x434b55, a.clone().add(v(0, 0.117)), 0.162, 0.114, 0.216, yaw)
        if (near && !(i % 3))
          b.box(divider ? 0xf7ce58 : 0xd6dadd, a.clone().add(v(0, top - 0.141)), 0.09, 0.067, 0.121, yaw)
      }
      if (i === n) break
      const z = p(begin + ((i + 1) * (end - begin)) / n, x)
      for (const t of near ? [0.189, 0.433, 0.701, 1] : [0.433, 1]) {
        const height = top * t
        b.beam(
          t === 1 ? 0x878a86 : metal,
          a.clone().add(v(0, height)),
          z.clone().add(v(0, height)),
          t === 1 ? 0.093 : 0.035,
          t === 1 ? 0.067 : 0.034,
        )
      }
      if (near && !divider && !mobile) {
        for (let j = 1; j <= 7; j++) {
          const mid = a.clone().lerp(z, j / 8)
          b.box(metal, mid.add(v(0, top * 0.448)), 0.023, top * 0.553, 0.022, yaw)
        }
      }
    }
  }
  for (let k = 1; k < 6; k++) {
    const d = link.start + ((link.end - link.start) * k) / 6 - start
    if (d < begin || d >= end) continue
    b.beam(surfaces.formwork, p(d, -6.31, -1.107), p(d, 2.31, -1.107), 1.37, 0.68)
    for (const x of [-4.7, 0.7]) b.bar(surfaces.pier, p(d, x, -1.26), p(d, x, -24), 0.61)
  }
}
