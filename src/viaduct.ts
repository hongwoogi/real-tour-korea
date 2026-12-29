import { cheongdamDeck, crossesGallery } from './ttukseom'
import { damWay } from './paldang-levels'
import { paldangDam } from './paldang-dam'
import { susanBridge } from './susan'
import { Group, type Vector3 } from 'three'
import type { Bridge } from './atlas'
import { Batch, v } from './geometry'
import { surfaces } from './assets'
import { type Ground } from './terrain'
import { clamp } from './route'
import { type Streets } from './streets'
import { bridgeSite, superstructure } from './bridge-sites'

/** Coordinates are the original, metre-rounded OSM vertices. Elevations are
 * in decimetres, subdivided in plan every <=24 m by tools/bridges.py. */
export function* viaduct(bridge: Bridge, batch: Batch, ground: Ground, streets: Streets) {
  const [line, width, profile, mode, oneway, id, canal, record, beside, info] = bridge
  const axis = ground.route.susan
  if (axis?.record.ways.includes(id)) {
    if (id === 784097963) yield* susanBridge(axis, batch, ground, streets)
    return
  }
  // The bicycle path and Yeongjong Bridge have dedicated meshes.
  if (mode === 2 || (line[0] < 300 && line[1] > 480 && line[1] < 2500)) return
  const { x: ox, y: oy, z: oz } = batch.root.position
  const rail = mode === 1,
    w = rail ? 4.5 : (beside?.[0] ?? Math.min(36, width))
  const from = (k: number) => v(line[k] - ox, 0, line[k + 1] - oz)
  const site = bridgeSite(id)
  const sangpung = id === 586759250
  const platform = id === 165287999 || id === 583559598
  const centres: Vector3[] = [],
    sides: Vector3[] = [],
    stations: number[] = [0]
  let total = 0,
    minDist = Infinity
  for (let k = 2; k < line.length; k += 2) {
    const a = from(k - 2),
      b = from(k)
    const len = a.distanceTo(b),
      parts = Math.max(1, Math.ceil(len / 24))
    for (let i = k === 2 ? 0 : 1; i <= parts; i++) {
      const p = a.clone().lerp(b, i / parts)
      minDist = Math.min(minDist, p.lengthSq())
      // The original remote DEM crosses the river surface near the
      // east bank. Preserve both approaches, smoothing the sag in
      // the estimated (not surveyed) deck for this steel-box crossing.
      if (sangpung && record?.heightModel) {
        const t = centres.length / (profile.length - 1)
        p.y = (profile[0] * (1 - t) + profile[profile.length - 1] * t) * 0.1 + 3.77 * t * (1 - t) - oy
      } else p.y = profile[centres.length] * 0.1 - oy
      centres.push(p)
      if (centres.length > 1) stations.push(total + (i * len) / parts)
    }
    total += len
  }
  if (minDist > 1590 ** 2 || centres.length < 2) return
  if (sangpung) {
    // The existing registered 12 spans are also the subject of the
    // Sangpunggyo stop. Do not overlay a second landmark bridge.
    const anchor = new Group()
    anchor.name = 'landmark:16'
    anchor.position.copy(centres[Math.floor(centres.length * 0.348)])
    batch.root.add(anchor)
  }
  const flyover = cheongdamDeck(id, centres, stations, oy)
  for (let i = 0; i < centres.length; i++) {
    const a = centres[Math.max(0, i - 1)],
      b = centres[Math.min(centres.length - 1, i + 1)]
    sides.push(v(a.z - b.z, 0, b.x - a.x).normalize())
  }
  if (beside) for (let i = 0; i < centres.length; i++) centres[i].addScaledVector(sides[i], beside[1])
  if (id === damWay) yield* paldangDam(batch, profile)
  const pierSpan = rail ? 31 : w > 7 ? 42 : 26
  // Distribute the reported span count over the full matched alignment.
  // A split OSM way starts partway through the structure. Keep the same
  // pier phase across pieces, including piers at a shared end node.
  const spacing = record ? record.total / record.spanCount : total / Math.max(1, Math.ceil(total / pierSpan))
  let pierAt =
    record && record.offset > 0
      ? Math.max(0, Math.ceil((record.offset - 0.04) / spacing) * spacing - record.offset)
      : spacing
  const box = record?.type.includes('박스') ?? false
  const slab = record?.type.includes('슬래브') || record?.type === '라멘교'
  const steel = record?.type.startsWith('강') ?? false
  const depth = rail
    ? 1.14
    : slab
      ? 0.72
      : box
        ? clamp(0.69 + spacing * 0.013, 1.25, 2.06)
        : w > 7
          ? 1.03
          : 0.78
  // When the cycle route merges with a bridge approach at deck level the
  // parapet must end before the junction (e.g. Susan Bridge in Miryang).
  const insideLane = (p: Vector3) => {
    const { closest: q, distance } = ground.near(p.x + ox, p.z + oz)
    return q && distance < ground.route.half(q.station) + 1.4 && Math.abs(p.y + oy - q.y) < 3.4
  }
  for (let i = 1; i < centres.length; i++) {
    if (i % 9 === 0) yield
    const a = centres[i - 1],
      b = centres[i]
    const offset = stations[i - 1],
      len = stations[i] - offset
    if (len < 0.01) continue
    const centre = a.clone().lerp(b, 0.5)
    const dist = centre.length()
    while (pierAt < offset) pierAt += spacing
    if (dist > 1660) continue
    const f = b.clone().sub(a).divideScalar(len),
      side = v(-f.z, 0, f.x)
    const left = sides[i - 1],
      right = sides[i]
    const near = ground.near(centre.x + ox, centre.z + oz)
    // Suppress coincident decks at a mapped shared crossing. An independent
    // viaduct can follow the trail for hundreds of metres overhead.
    if (
      !beside &&
      near.closest &&
      near.distance < w * 0.5 + 3.1 &&
      Math.abs(centre.y + oy - near.closest.y) < 4.8 &&
      Math.abs(near.closest.rx * f.x + near.closest.rz * f.z) < 0.46
    )
      continue
    if (dist < 411) ground.drives.deck(a, b, platform ? 13.5 : w * 0.5)
    if (dist < 655)
      ground.overhead(a, b, platform ? 13.5 : w * 0.5, batch.root.position, platform ? 4.04 : depth + 1.82)
    const below = v(0, -depth * 0.5 - 0.038)
    batch.beam(surfaces.formwork, a.clone().add(below), b.clone().add(below), w, depth)
    if (dist < 730) streets.deck(a, b, left, right, w, offset, len, rail, !!oneway, dist, info)
    if (dist < 485 && !slab) {
      const beams = box ? Math.max(1, Math.round(w / 7)) : Math.max(2, Math.floor(w / 2.65))
      for (let j = 0; j < beams; j++) {
        const shift = side
          .clone()
          .multiplyScalar(((j - (beams - 1) * 0.5) * w) / beams)
          .add(v(0, -depth - 0.32))
        const girder = box ? (w / beams) * 0.67 : 0.47
        const face = sangpung ? 0x286386 : steel ? 0x546766 : 0x777b78
        batch.beam(face, a.clone().add(shift), b.clone().add(shift), girder, 0.8)
        shift.y -= 0.34
        batch.beam(
          steel ? 0x6d8685 : 0x8d908b,
          a.clone().add(shift),
          b.clone().add(shift),
          girder + 0.38,
          0.125,
        )
      }
    }
    for (const sign of [-1, 1]) {
      const c = a.clone().addScaledVector(left, sign * (w * 0.5 - 0.21))
      const d = b.clone().addScaledVector(right, sign * (w * 0.5 - 0.21))
      const fascia = sangpung ? 0x306f94 : rail ? 0x657073 : w >= 8 ? 0x819394 : 0x899092
      batch.beam(fascia, c.clone().add(v(0, -0.46)), d.clone().add(v(0, -0.46)), 0.44, depth + 0.26)
      if (sangpung) {
        const bottom = v(0, -depth - 0.217)
        batch.beam(0x285376, c.clone().add(bottom), d.clone().add(bottom), 0.329, 0.216)
        // Transverse diaphragms and the narrow lower belt of the
        // steel box are visible against the water from the photo deck.
        for (let j = 0; j < 4; j++) {
          const h = c.clone().lerp(d, j / 4)
          batch.bar(0x557e94, h.clone().add(v(0, -0.135)), h.clone().add(bottom), 0.123, true)
        }
      }
      if (dist >= 930) continue
      let clipA = 0,
        clipB = 0
      if (near.distance < 25 + w * 0.5) {
        const tail = d.clone().sub(c).normalize()
        while (clipA < len && insideLane(c)) {
          c.addScaledVector(tail, 0.62)
          clipA += 0.62
        }
        while (clipB < len && insideLane(d)) {
          d.addScaledVector(tail, -0.62)
          clipB += 0.62
        }
        if (clipA + clipB > len - 0.2) continue
      }
      batch.beam(
        surfaces.pier,
        c.clone().add(v(0, 0.34)),
        d.clone().add(v(0, 0.34)),
        0.36,
        rail ? 0.45 : 0.77,
      )
      if (dist < 540) {
        batch.beam(0x73878a, c.clone().add(v(0, 1.02)), d.clone().add(v(0, 1.02)), 0.116, 0.094)
        for (let t = Math.ceil((offset + clipA) / 3.1); t * 3.1 < stations[i] - clipB; t++) {
          const p = c.clone().lerp(d, (t * 3.1 - offset - clipA) / (len - clipA - clipB))
          batch.bar(0x697a7d, p.clone().add(v(0, rail ? 0.52 : 0.69)), p.add(v(0, 1.07)), 0.074, true)
        }
      }
    }
    if (dist < 700) {
      const stride = rail ? 42 : 34
      if (
        !platform &&
        (!sangpung || i === 1 || i === centres.length - 1) &&
        (rail ? bridge[10]?.[1] : w >= 6)
      )
        for (let j = Math.ceil((offset - 6) / stride); j * stride + 6 < stations[i]; j++) {
          const t = (j * stride + 6 - offset) / len
          const p = a
            .clone()
            .lerp(b, t)
            .addScaledVector(side, w * 0.5 - 0.23)
          if (insideLane(p) || (!rail && streets.lights.covered(p))) continue
          const head = p.clone().add(v(0, rail ? 6.38 : 8.62))
          const end = head
            .clone()
            .addScaledVector(side, rail ? -3.17 : -1.76)
            .add(v(0, rail ? 0 : 0.43))
          batch.bar(0x697578, p, head, 0.09)
          batch.bar(0x687376, head, end, 0.069)
          if (rail) {
            if (dist < 360)
              batch.bar(
                0x697578,
                head.clone().add(v(0, -1.2)),
                end.clone().addScaledVector(side, 0.78),
                0.042,
              )
          } else batch.box(0xd2d5ce, end, 0.68, 0.12, 0.31, Math.atan2(f.x, f.z))
        }
      if (rail && bridge[10]?.[1])
        batch.bar(0x454849, a.clone().add(v(0, 6.12)), b.clone().add(v(0, 6.12)), 0.023)
    }
    for (
      ;
      pierAt < stations[i] && pierAt < (record ? record.total - record.offset : total) - 0.2;
      pierAt += spacing
    ) {
      if (id === damWay || platform || (site && site.openings.some(([s, e]) => pierAt > s && pierAt < e)))
        continue
      const p = a.clone().addScaledVector(f, pierAt - offset)
      if (crossesGallery(ox + p.x, oz + p.z, w * 0.19)) continue
      const q = ground.point(ox + p.x, oz + p.z)
      if (q.distance < Math.max(8.3, w * 0.48 + 4.2) || (canal && q.bank < 5)) continue
      const c = p.clone().add(v(0, -depth - 1.09))
      if (c.y + oy < q.y - 0.6) continue
      batch.beam(
        surfaces.formwork,
        c.clone().addScaledVector(side, -0.45 * w),
        c.clone().addScaledVector(side, 0.45 * w),
        2.25,
        1.41,
      )
      if (sangpung) {
        for (const dir of [-1, 1]) {
          const pad = c.clone().addScaledVector(side, dir * 2.682)
          batch.beam(surfaces.pier, c.clone().add(v(0, -2.391)), pad, 1.334, 0.936)
          batch.box(0x3b5359, pad.clone().add(v(0, 0.783)), 1.376, 0.235, 1.098, Math.atan2(f.x, f.z))
        }
      }
      const shaft = clamp(w * 0.136, 0.85, 1.83)
      const bottom = (q.bank < 0 ? q.level - 6 : Math.min(q.y, ground.onMesh(ox + p.x, oz + p.z)) - 1.5) - oy
      const columns = w >= 15 ? [-0.228, 0.228] : [0]
      for (const r of columns) {
        const col = c.clone().addScaledVector(side, r * w),
          toe = col.clone().setY(bottom)
        batch.bar(surfaces.pier, toe, col, shaft)
        if (q.bank < 0) {
          batch.bar(0x66695f, toe, toe.clone().setY(q.level + 0.77 - oy), shaft * 1.37)
          if (sangpung) {
            const plinth = toe.clone().setY(q.level + 0.129 - oy)
            batch.bar(
              surfaces.formwork,
              plinth.clone().add(v(0, -1.23)),
              plinth.clone().add(v(0, 0.412)),
              2.826,
            )
          }
        }
      }
    }
    // A split in the elevated loop is a shared deck joint, with no abutment.
    if (dist < 590 && !flyover)
      for (const k of [i - 1, i]) {
        if (k !== 0 && k !== centres.length - 1) continue
        const p = centres[k]
        if (crossesGallery(ox + p.x, oz + p.z, w * 0.5)) continue
        const q = ground.point(p.x + ox, p.z + oz)
        const axis = sides[k]
        if (q.distance < 0.6 * w + 6 || q.bank < 1.4 || p.y + oy - q.y < 0.64) continue
        const base = ground.onMesh(p.x + ox, p.z + oz) - oy - 0.84
        const mid = p.clone().setY((p.y + base) * 0.5 - 0.14)
        if (p.y - base > 0.35)
          batch.beam(
            surfaces.formwork,
            mid.clone().addScaledVector(axis, -w * 0.495),
            mid.addScaledVector(axis, w * 0.495),
            2.5,
            p.y - base - 0.28,
          )
      }
  }
  if (site) superstructure(batch, site, centres, stations, sides)
}
