import type { Material } from 'three'
import type { Link, RoadDeck, Route } from './route'
import { Batch } from './geometry'
import { solid, surfaces } from './assets'

type Band = (
  material: Material,
  left: number,
  right: number,
  yl: number,
  yr: number,
  period: number,
  from: number,
  to: number,
  half: number,
) => void
const zinc = solid(0xb5c3c2, 0.48, 0.5)
const enamel = solid(0xd1d8d6, 0.47, 0.29)
const orange = 0xe56837

// Place the reported number of spans between the actual OSM abutments.
// With only a maximum and a count, shorten the two ends equally when
// that fits. No surveyed pier positions are available here.
export function pierDistances(deck: RoadDeck) {
  const { length, spans, longest, start, end } = deck
  const mid = Math.max(length / spans, Math.min(longest, length / (spans - 0.7)))
  const gap = (length - mid * (spans - 2)) * 0.5
  return Array.from({ length: spans - 1 }, (_, k) => start + ((gap + k * mid) * (end - start)) / length)
}

export function roadDeck(
  batch: Batch,
  route: Route,
  way: Link,
  deck: RoadDeck,
  start: number,
  begin: number,
  end: number,
  near: boolean,
  mobile: boolean,
  band: Band,
  white: Material,
  yellow: Material,
  blue: Material,
  joint: Material,
) {
  const divided = deck.paint === 'divided'
  const base = batch.root.position,
    outer = deck.width * 0.5,
    h = deck.effective * 0.5 - (divided ? 0.31 : 0)
  const posts = deck.paint === 'posts',
    one = deck.paint === 'oneway'
  const inside = h - deck.shoulder
  const red = deck.paint === 'red',
    split = red || posts || one
  const finish = deck.paint === 'plain' ? surfaces.path : surfaces.asphalt
  const strip = (mat: Material, x: number, z: number, y: number, to = y, repeat = 3.84, u = begin, w = end) =>
    band(mat, x, z, y, to, repeat, u, w, deck.effective * 0.5)
  const line = (x: number, mat: Material, width = 0.117) =>
    strip(mat, x - width * 0.5, x + width * 0.5, 0.005)
  if (split) {
    strip(finish, one ? -h : -inside, inside, 0, 0, 4.6)
    for (const side of one ? [1] : [-1, 1]) {
      strip(red ? surfaces.road : surfaces.path, side * inside, side * h, 0, 0, 3.76)
      if (red) line(side * (inside + 0.126), blue, 0.092)
      line(side * inside, white)
    }
  } else {
    strip(finish, -h, h, 0, 0, 4.86)
    if (deck.paint !== 'plain') {
      for (const side of [-1, 1]) {
        line(side * inside, white)
        if (deck.paint === 'double') line(side * (inside + 0.164), white, 0.089)
      }
    }
  }
  if (divided) {
    for (const side of [-1, 1]) {
      line(side * 0.48, yellow, 0.114)
      const x = side * (inside + 0.48) * 0.5
      for (
        let mark = 6 * Math.floor((begin + start - way.start) / 6);
        mark < end + start - way.start;
        mark += 6
      ) {
        const at = mark + way.start - start
        const u = Math.max(begin, at),
          w = Math.min(end, at + 2.86)
        if (w > u) strip(white, x - 0.057, x + 0.057, 0.005, 0.005, 2.68, u, w)
      }
    }
  } else if (one) line(-h + 0.195, yellow)
  else line(0, yellow, 0.142)
  const frame = (a: number) => route.frame(start + a)
  const point = (a: number, x: number, y: number) => frame(a).offset(x, y).sub(base)
  const concrete = surfaces.formwork
  const height = deck.structure.includes('박스') ? 1.81 : deck.structure === '라멘교' ? 0.88 : 1.32
  const underside = -height - 0.48
  strip(surfaces.pier, -outer, outer, -0.51)
  const rail = deck.rail
  const peak = rail === 'box' ? 0.83 : rail === 'fins' ? 1.25 : 1.09
  const cap = outer - 0.157
  const local = start - way.start
  // Rail and marking pitches use metres along the whole bridge, even
  // when the adjacent road chunk is at another level of detail.
  const atSpacing = (spacing: number, offset: number, callback: (s: number, index: number) => void) => {
    for (let k = Math.ceil((local + begin - offset) / spacing); k * spacing + offset < local + end; k++) {
      callback(k * spacing + offset - local, k)
    }
  }
  const parts = Math.ceil((end - begin) / 4)
  for (let k = 0; k < parts; k++) {
    const u = begin + (k * (end - begin)) / parts,
      w = begin + ((k + 1) * (end - begin)) / parts
    const a = frame(u),
      b = frame(w)
    const beam = (mat: Parameters<Batch['beam']>[0], x: number, y: number, width: number, deep: number) =>
      batch.beam(mat, a.offset(x, y).sub(base), b.offset(x, y).sub(base), width, deep)
    if (divided) {
      beam(concrete, 0, 0.123, 0.55, 0.25)
      beam(concrete, 0, 0.525, 0.37, 0.575)
      beam(0x90918a, 0, 0.839, 0.39, 0.055)
    }
    for (const side of [-1, 1]) {
      const edge = side * cap
      beam(concrete, side * (h + outer) * 0.5, -0.2, outer - h, 0.694)
      beam(enamel, edge, peak, rail === 'box' ? 0.162 : 0.121, 0.123)
      beam(
        zinc,
        edge,
        rail === 'fins' ? 0.615 : 0.55,
        rail === 'fins' ? 0.195 : 0.12,
        rail === 'fins' ? 0.193 : 0.105,
      )
      if (near) {
        beam(0x64716e, edge, peak - 0.08, 0.105, 0.047)
        beam(0xd5dcda, edge, 0.275, 0.076, 0.064)
        if (rail === 'fins') beam(enamel, edge, 1.078, 0.11, 0.066)
        const box = deck.structure.includes('박스')
        const width = box ? deck.width * 0.29 : 0.602
        const girder = deck.structure.startsWith('강') ? 0x587872 : 0x878580
        beam(girder, side * deck.width * 0.235, -0.47 - height * 0.5, width, height)
        beam(girder, side * deck.width * 0.235, underside + 0.03, width + 0.184, 0.139)
      }
    }
  }
  const spacing = rail === 'fins' ? 2.5 : 2
  atSpacing(spacing, 0.117, (a, index) => {
    const f = frame(a)
    for (const side of [-1, 1]) {
      const x = side * cap
      batch.box(
        rail === 'fins' ? enamel : zinc,
        f.offset(x, peak * 0.5 + 0.079).sub(base),
        0.133,
        peak - 0.09,
        0.126,
        f.yaw,
      )
      if (!near) continue
      batch.box(0x617270, f.offset(x, 0.167).sub(base), 0.25, 0.095, 0.216, f.yaw)
      if (index % 3 === 0)
        batch.box(0xffdd86, f.offset(x - side * 0.071, peak - 0.21).sub(base), 0.088, 0.086, 0.056, f.yaw)
    }
  })
  if (near && rail === 'fins') {
    atSpacing(mobile ? 0.25 : 0.15625, 0.15, (a) => {
      const f = frame(a)
      for (const side of [-1, 1])
        batch.detailBox(
          0xdbdfdc,
          f.offset(side * cap, 0.84).sub(base),
          0.054,
          0.67,
          0.037,
          f.yaw,
          mobile ? 40 : 69,
        )
    })
  }
  if (divided) {
    atSpacing(32, 16, (a) => {
      const f = frame(a)
      const p = (x: number, y: number) => f.offset(x, y).sub(base)
      batch.bar(zinc, p(0, 0.76), p(0, 9.16), 0.147, !near)
      batch.bar(zinc, p(0, 0.84), p(0, 1.44), 0.245, !near)
      for (const side of [-1, 1]) {
        batch.bar(zinc, p(0, 8.47), p(side * 1.11, 9), 0.088, !near)
        batch.bar(zinc, p(side * 1.11, 9), p(side * 2.25, 9.07), 0.082, !near)
        batch.box(0x707d7c, p(side * 2.49, 9.045), 0.793, 0.124, 0.335, f.yaw)
        if (near) batch.box(enamel, p(side * 2.57, 8.98), 0.61, 0.038, 0.248, f.yaw)
      }
    })
    if (near)
      atSpacing(8, 0.26, (a) => {
        for (const side of [-1, 1])
          batch.box(0xf4c451, point(a, side * 0.19, 0.696), 0.028, 0.084, 0.208, frame(a).yaw)
      })
  }
  if (posts || one) {
    atSpacing(4, 1.95, (a, i) => {
      if (local + a < 9 || way.end - start - a < 9) return
      const f = frame(a)
      for (const side of one ? [1] : [-1, 1]) {
        const x = side * (inside + 0.109)
        const p = (y: number) => f.offset(x, y).sub(base)
        if (i % 2 === 0) batch.box(0xe4aa26, p(0.088), 0.235, 0.17, 1.66, f.yaw)
        else {
          batch.box(0x283235, p(0.048), 0.243, 0.085, 0.263, f.yaw)
          batch.bar(orange, p(0.079), p(0.763), 0.085, false)
          if (near) for (const y of [0.57, 0.69]) batch.bar(enamel, p(y), p(y + 0.046), 0.093)
        }
      }
    })
  }
  if ([37398218, 67478135, 693998557, 383333375, 360640854].includes(deck.way)) {
    const pitch = one ? 32 : 39
    atSpacing(pitch, 12, (a, i) => {
      const f = frame(a)
      const side = posts ? (i % 2 === 1 ? -1 : 1) : -1,
        edge = side * (outer - 0.282)
      const post = (y: number, dx = 0) => f.offset(edge - side * dx, y).sub(base)
      batch.bar(zinc, post(0.08), post(8.71), 0.137, !near)
      batch.bar(zinc, post(8.31), post(8.79, 1.91), 0.076, !near)
      batch.box(0x68736f, post(8.768, 2.15), 0.741, 0.105, 0.287, f.yaw)
      if (near) {
        batch.box(0xdee2da, post(8.71, 2.19), 0.572, 0.038, 0.223, f.yaw)
        batch.bar(zinc, post(0.145), post(1.11), 0.248)
      }
    })
  }
  const piers = pierDistances(deck)
  for (const m of [way.start, ...piers, way.end]) {
    const u = Math.max(begin, m - start - 0.044),
      w = Math.min(end, m - start + 0.044)
    if (w > u) strip(joint, -h, h, 0.007, 0.007, 1, u, w)
    if (m <= way.start || m >= way.end || m < start + begin || m >= start + end || !route.pierClear(m))
      continue
    const top = underside - 0.415
    const p = (x: number, y: number) => point(m - start, x, y)
    batch.beam(concrete, p(-outer + 0.32, top), p(outer - 0.32, top), 1.74, 0.88)
    for (const side of [-1, 1]) {
      const x = side * outer * 0.48
      batch.bar(surfaces.pier, p(x, top), p(x, top - 42), 1.22, !near)
      batch.beam(concrete, p(x, top - 1.38), p(x + side * 1.17, top), 1.14, 0.96)
    }
  }
}
