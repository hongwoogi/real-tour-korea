import type { Vector3 } from 'three'
import { Batch, v } from './geometry'
import { surfaces } from './assets'
import { clamp } from './route'

type Style =
  | 'baekseok'
  | 'sicheon'
  | 'worldcup'
  | 'olympic'
  | 'hwamyeong'
  | 'godeok'
  | 'arch'
  | 'underArch'
  | 'bow'
type Site = {
  style?: Style
  centre: number
  offset: number
  half: number
  span: number
  height: number
  openings: number[][]
  arches?: number
  colour?: number
}
// Each entry uses chainage on the original OSM way. Paired carriageways
// share a single superstructure. Pier and cable positions are approximations.
// The two Sicheon and Godeok pylons follow mapped bridge:support locations.
const sites = new Map<number, Site>()
function crossing(
  id: number,
  style: Style,
  c: number,
  offset: number,
  half: number,
  span: number,
  height: number,
  other = 0,
  reverse = 0,
  arches = 1,
  colour = 0xdde1dc,
) {
  const open = span * arches * 0.5
  const extra =
    style === 'arch' || style === 'underArch'
      ? 0
      : style === 'godeok'
        ? 186
        : style === 'hwamyeong'
          ? 108
          : style === 'baekseok'
            ? 63
            : 0
  const definition = { centre: c, offset, half, span, height, arches, colour }
  sites.set(id, { ...definition, style, openings: [[c - open - extra, c + open + extra]] })
  if (other) sites.set(other, { ...definition, openings: [[reverse - open - extra, reverse + open + extra]] })
}
// Ara Waterway
crossing(148749426, 'baekseok', 535, -6.05, 17.4, 205, 64, 546778045, 215)
crossing(225527511, 'sicheon', 435, -6.6, 16.4, 150, 31, 1314761867, 150)
crossing(226732546, 'underArch', 102, 0, 5.18, 146, 17.3)
// Han River
crossing(153042830, 'worldcup', 360, -8.35, 14.8, 424, 100, 867638577, 771)
crossing(65390946, 'arch', 465, -11.95, 17.8, 110, 22, 585352847, 443, 5, 0x668da6)
crossing(85983767, 'olympic', 495, -6.8, 11.6, 300, 88, 85983771, 420)
crossing(1056163918, 'godeok', 358, -6.7, 15.4, 540, 145, 1056163919, 488)
crossing(205392118, 'arch', 290, 0, 5.1, 124, 22, 0, 0, 3, 0xdbdcce)
crossing(472321528, 'arch', 270, -5.4, 10.5, 131, 23, 1265795803, 312, 2, 0x8eabb0)
// Nakdong River
crossing(179082030, 'arch', 194, -5.55, 10.5, 116, 19, 1520352667, 202, 2, 0xd0d7ce)
crossing(164773656, 'hwamyeong', 425, -6.25, 12.9, 270, 65, 629747888, 575)
crossing(730442151, 'bow', 185, -5.95, 11.6, 304, 75, 730442152, 373)
export const bridgeSite = (id: number) => sites.get(id)

export function superstructure(
  batch: Batch,
  site: Site,
  centres: Vector3[],
  stations: number[],
  sides: Vector3[],
) {
  const { style, centre, span, half, height, offset, arches = 1, colour = 0xd6d8d3 } = site
  if (!style) return
  const deck = (s: number, x = 0, up = 0) => {
    const chain = centre + s
    let lo = 0,
      hi = stations.length - 1
    while (hi - lo > 1) {
      const i = (lo + hi) >> 1
      if (stations[i] < chain) lo = i
      else hi = i
    }
    const u = clamp((chain - stations[lo]) / Math.max(0.01, stations[hi] - stations[lo]), -6, 6)
    return centres[lo]
      .clone()
      .lerp(centres[hi], u)
      .addScaledVector(sides[lo].clone().lerp(sides[hi], u), x + offset)
      .add(v(0, up))
  }
  const white = 0xdadbd3,
    strand = 0xced4d4
  const support = (s: number, wide = false) => {
    const beam = deck(s, 0, -2.43)
    batch.beam(surfaces.formwork, deck(s, -half, -2.43), deck(s, half, -2.43), 4.1, 2.3)
    for (const side of [-1, 1]) {
      const x = side * half * 0.57
      const c = deck(s, x, -2.62)
      batch.bar(surfaces.pier, c.clone().add(v(0, -42)), c, wide ? 3.01 : 2.12)
      batch.bar(0xa6aca9, c, beam.clone().add(v(0, -5)), 1.88, true)
    }
  }
  if (style === 'arch' || style === 'underArch') {
    const under = style === 'underArch'
    for (let j = 0; j < arches; j++) {
      const start = (j - arches * 0.5) * span
      if (!under) support(start)
      for (const side of [-1, 1]) {
        const pt = (t: number) =>
          deck(
            start + t * span,
            side * half,
            height * (4 * t * (1 - t) - (under ? 1 : 0)) - (under ? 1.8 : 0),
          )
        for (let i = 0; i < 18; i++) {
          const a = pt(i / 18),
            b = pt((i + 1) / 18)
          batch.beam(colour, a, b, under ? 2.05 : 1.44, under ? 2.25 : 1.68)
          if (i > 0 && i % 2 === 0) {
            const hanger = deck(start + (span * i) / 18, side * half, under ? -1 : 0)
            batch.bar(under ? white : colour, a, hanger, under ? 1.26 : 0.124, under)
          }
        }
      }
    }
    if (!under) support(arches * span * 0.5)
    return
  }
  const twin = ['godeok', 'sicheon', 'hwamyeong', 'baekseok'].includes(style)
  const outer = style === 'baekseok'
  const tall = style === 'godeok'
  for (const axis of twin ? [-1, 1] : [0]) {
    const s = axis * span * 0.5
    support(s, true)
    const top = (t: number, x = 0) => {
      const sweep =
        style === 'worldcup' ? -height * t * 0.2126 : style === 'bow' ? height * (0.31 * t - 0.52 * t * t) : 0
      const p = deck(s, x, height * t),
        f = deck(s + 1)
          .sub(deck(s))
          .setY(0)
          .normalize()
      return p.addScaledVector(f, sweep)
    }
    const joint = style === 'sicheon' ? 0 : style === 'hwamyeong' ? 1.22 : 4.02
    if (style === 'olympic') {
      const f = deck(1).sub(deck(0)).setY(0).normalize()
      for (const side of [-1, 1])
        for (const sign of [-1, 1]) {
          const a = top(0, side * 2.42).addScaledVector(f, sign * 5.2)
          const b = top(1, side * 1.49).addScaledVector(f, sign * 1.7)
          batch.bar(white, a, b, 3.17, true)
        }
      batch.bar(0x737879, top(0.983), top(1.036), 4.46)
      for (let i = 0; i < 9; i++) {
        const phi = (2 * Math.PI * i) / 9
        const tip = top(1.115 + 0.044 * Math.sin(phi), Math.cos(phi) * 5.9).addScaledVector(
          f,
          Math.sin(phi) * 5.9,
        )
        batch.bar(0xac6335, top(1.02), tip, 1.48)
        batch.bar(0xd1884a, tip, tip.clone().add(v(0, 4)), 0.95)
      }
    } else if (style === 'bow') {
      for (let i = 0; i < 14; i++) batch.beam(white, top(i / 14), top((i + 1) / 14), 3.75, 5.1)
    } else if (style === 'sicheon') {
      batch.bar(white, top(-0.08), top(1), 3.62, true)
      for (const sign of [-1, 1]) batch.bar(white, top(0.86), top(1.09, sign * 2.39), 1.85, true)
    } else {
      for (const sign of [-1, 1]) {
        const a = outer ? half - 0.8 : style === 'hwamyeong' ? half * 0.88 : half
        const b = outer ? a + height * Math.tan((Math.PI * 7) / 180) : joint * 0.5
        batch.bar(white, top(-0.01, a * sign), top(1, b * sign), outer ? 3.18 : tall ? 6.02 : 4.31, true)
        if (!outer && style !== 'hwamyeong')
          batch.bar(
            0xbabdb7,
            top(0.41, sign * (a * 0.59 + b * 0.41)),
            top(0.96, sign * (a * 0.04 + b * 0.96)),
            1.4,
            true,
          )
        if (style === 'hwamyeong') batch.bar(0xbd9250, top(0.96, b * sign), top(1.1, sign * 3.89), 1.25, true)
      }
    }
    // Hang the stays from the actual inclined mast and fan them out to the
    // centre median, or the outer edges of the deck at Baekseok.
    for (const sign of [-1, 1]) {
      const outside = axis === sign
      const reach = outside ? (tall ? 185 : outer ? 65 : style === 'sicheon' ? 54 : 109) : span * 0.49
      const count = style === 'olympic' ? 12 : tall ? 23 : style === 'sicheon' ? 9 : 14
      for (let j = 1; j <= count; j++) {
        const t = j / count,
          u = 0.485 + 0.473 * t
        for (const side of outer ? [-1, 1] : [0]) {
          const end = s + sign * reach * (0.145 + 0.855 * t)
          if (centre + end < 0 || centre + end > stations.at(-1)!) continue
          const anchor = top(u, side * (half - 0.8 + height * u * Math.tan((Math.PI * 7) / 180)))
          const tip = deck(end, side * (half - 0.2), 0.68)
          batch.bar(strand, anchor, tip, tall ? 0.212 : 0.136)
          if (tip.lengthSq() < 520 ** 2)
            batch.bar(
              0x77868b,
              tip,
              tip.clone().lerp(anchor, Math.min(1, 3.25 / anchor.distanceTo(tip))),
              0.218,
            )
        }
      }
    }
  }
}
