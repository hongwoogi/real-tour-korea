import { junction } from './wontong'
import { roadAxis } from './bore'
import type { Ground } from './terrain'
import type { Road } from './atlas'
import { clamp, lerp } from './route'
import * as T from 'three'

type Row = { centre: T.Vector3; side: T.Vector3; elevation: number[]; along: number; raised?: boolean }
export type RoadBed = {
  road: Road
  half: number
  start: Row
  end: Row
  over?: boolean
  cut?: [number, number, number]
}
export type Grid = { ox: number; oz: number; width: number; step: number; heights: Float32Array }
const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z)
const ease = (t: number) => {
  t = clamp(t)
  return t * t * (3 - 2 * t)
}

// Calculate cross-sections once, before capping the underlying terrain.
// All phases use the same samples for pavement, cars, shoulders and trees.
function* plan(ground: Ground, base: T.Vector3, road: Road) {
  const [line, width, entry, exit, way] = road
  const rail = width < 0
  // The small paths have an exact, separate layer. Only keep the old
  // 3 m proxy where it connects to a height-constrained bridge approach.
  if (!rail && !way && !road[6] && width <= 3 && entry == null && exit == null) return
  const tunnel = ground.route.context.dodong
  const portalIndex = tunnel?.approaches.indexOf(road[6]?.[0] ?? -1) ?? -1
  const portal =
    tunnel && portalIndex >= 0 ? ground.route.frame(portalIndex === 0 ? tunnel.start : tunnel.end) : undefined
  const roadPoint = portal && tunnel ? portal.offset(roadAxis(portal, tunnel), -0.132) : undefined
  const startGate = !!roadPoint && Math.hypot(roadPoint.x - line[0], roadPoint.z - line[1]) < 2.9
  const distinct = road[6] && !ground.route.ridden.has(road[6][0])
  const separation = distinct ? (way ? 1.02 + width * 0.5 : 0) : 3.25 + width * 0.5
  const { x: ox, y: oy, z: oz } = base
  const half = rail ? 2.25 : clamp(width * 0.5, 1.25, 17.5)
  let length = 0
  for (let i = 2; i < line.length; i += 2)
    length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1])
  const ramp = (target: number | null | undefined, i: number) => {
    if (target == null) {
      // A short approach with a mapped junction at only one end needs
      // an anchor there as well as the one on the raised bridge deck.
      if (way && distinct && (entry != null || exit != null)) {
        const q = ground.near(line[i], line[i + 1])
        if (q.closest && q.distance < 3.5)
          return { at: q.closest.y - oy - 0.42, reach: Math.min(124, length) }
      }
      return
    }
    const at = target * 0.1 - oy,
      bed = ground.onMesh(line[i], line[i + 1]) - oy
    return { at, reach: clamp(18 + Math.abs(at - bed) * 17, 26, 250) }
  }
  const start = ramp(entry, 0),
    end = ramp(exit, line.length - 2)
  const weight = (d: number, r?: { reach: number }) => (r ? ease(1 - d / r.reach) : 0)
  const track = road[7]?.[6]
  let index = 0
  let along = 0,
    prev: Row | undefined,
    cost = 0
  for (let i = 2; i < line.length; i += 2) {
    const x = line[i - 2],
      z = line[i - 1],
      dx = line[i] - x,
      dz = line[i + 1] - z
    const len = Math.hypot(dx, dz),
      offset = along
    along += len
    const gradeStart = index,
      steps = track ? Math.max(1, Math.ceil(len / 18 - 1e-9)) : 0
    index += steps
    if (len < 0.2 || Math.hypot(ox - x, oz - z) > 393 + len) {
      prev = undefined
      continue
    }
    const side = v(-dz / len, 0, dx / len)
    const joint = side.clone()
    if (i + 3 < line.length)
      joint.add(v(line[i + 1] - line[i + 3], 0, line[i + 2] - line[i]).normalize()).normalize()
    if (joint.lengthSq() < 0.01) joint.copy(side)
    const n = Math.ceil(len / 4.8)
    for (let k = prev ? 1 : 0; k <= n; k++) {
      const cx = x + (dx * k) / n,
        cz = z + (dz * k) / n
      if (cx < 325 && cz < 319 && cx >= 0 && cz >= 0 && Math.abs(cx - cz - 10) < 14) {
        prev = undefined
        continue
      }
      if ((ox - cx) ** 2 + (oz - cz) ** 2 > 390 ** 2) {
        prev = undefined
        continue
      }
      if (++cost % 96 === 0) yield
      const q = ground.point(cx, cz)
      const d = offset + (k * len) / n
      const startWeight = weight(d, start),
        endWeight = weight(length - d, end)
      const lift = Math.max(startWeight, endWeight)
      if (
        q.distance < (rail ? (track ? 0 : 5.5) : Math.max(0, separation)) ||
        (q.bank < 0.75 && lift < 0.005)
      ) {
        prev = undefined
        continue
      }
      // A cross slope of only a few percent is typical even on a steep bank.
      const height = (r: number) => ground.onMesh(cx + r * side.x, cz + r * side.z) - oy
      const a = height(-half),
        b = height(half)
      let cy = height(0) + (rail ? 0.185 : 0.103)
      if (track) {
        const s = (steps * k) / n,
          t = Math.min(steps - 1, Math.floor(s)),
          j = gradeStart + t
        cy = 0.01 * lerp(track[j], track[j + 1], s - t) - oy
      } else if (start && end && startWeight > 0 && endWeight > 0)
        cy = lerp(cy, lerp(start.at, end.at, d / length), Math.min(1, startWeight + endWeight))
      else if (lift > 0) cy = lerp(cy, (startWeight > 0 ? start! : end!).at, lift)
      // Enforce a ceiling for an adjoining carriageway that shares a
      // junction or passes under a hairpin. Its centreline stays in place.
      let raised = false
      if (track && q.distance < 14) {
        const way = ground.near(cx, cz).closest
        raised = !!way && cy + oy - way.y > 4.28 && q.distance < ground.route.half(way.station) + 9.6
        if (!raised && q.distance < 5.5) {
          prev = undefined
          continue
        }
      }
      const pos = v(cx - ox, 0, cz - oz)
      let axis = k === n ? joint : side
      if (distinct && q.distance < half + 15 && lift > 0.01) {
        const near = ground.near(cx, cz)
        const p = near.closest
        if (p) {
          const height = cy + oy - p.y
          const alignment = axis.x * p.rx + axis.z * p.rz
          const across = (cx - p.x) * p.rx + (cz - p.z) * p.rz
          const parallel = Math.abs(alignment) > 0.79
          // Interpolate the estimated road edge into the actual cycle
          // corridor. Reduce the disputed side first. A rising slip road
          // remains at its original position when fully overhead.
          if (parallel && Math.abs(across) > 0.45 && height > -0.42) {
            const room = ground.route.half(p.station) + 1.35
            const shift = Math.max(0, half + (room - Math.abs(across)) / Math.abs(alignment))
            const before = shift * ease((7.44 - height) / 2.86)
            if (before > 0.01) {
              const trim = Math.min(0.42 * half, 0.5 * before)
              pos.addScaledVector(axis, Math.sign(alignment * across) * (before - trim))
              axis = axis.clone().multiplyScalar(1 - trim / half)
            }
          }
          raised = height > 4.33 && q.distance < half + ground.route.half(p.station) + 8.6
        }
      }
      if (distinct && q.distance < half + 16 && !raised) {
        for (const r of [-half, 0, half]) {
          const nearby = ground.near(ox + pos.x + r * axis.x, oz + pos.z + r * axis.z)
          const cp = nearby.closest
          if (cp && nearby.distance < ground.route.half(cp.station) + (lift > 0.01 ? 0.975 : 4.6))
            cy = Math.min(cy, nearby.ceiling - oy + (cp.span ? 0.29 : 0.17))
        }
      }
      // The road continuing through the tunnel shares an endpoint with
      // the surface way. Ease its terrain-relative section into the surveyed
      // alignment, without dropping its last row underneath the barrier.
      const join = roadPoint ? ease(1 - (startGate ? d : length - d) / Math.min(24, 0.45 * length)) : 0
      if (portal && roadPoint && join > 0) {
        cy = lerp(cy, roadPoint.y - oy, join)
        if (join > 0.99999) {
          pos.set(roadPoint.x - ox, 0, roadPoint.z - oz)
          axis = portal.right.clone().multiplyScalar(axis.dot(portal.right) < 0 ? -1 : 1)
        }
      }
      let bank = track ? 0 : (1 - join) * clamp((b - a) * 0.5, -0.037 * half, 0.037 * half) * (1 - lift)
      const crown = rail ? 0 : 0.016 * Math.min(half, 5) * (1 - join)
      // On the paved shoulder of Jungwon-daero, the generic clearance
      // rule leaves a false trench. Sample the path elevation normal to the
      // actual street, and blend into the free road profile on both ends.
      if (road[6]?.[0] === junction.road && q.distance < 24) {
        const cp = ground.near(cx, cz).closest
        if (cp) {
          let m = cp.station
          for (let k = 0; k < 2; k++) {
            const { p, f } = ground.route.frame(m)
            m += (cx - p.x) * f.x + (cz - p.z) * f.z
          }
          const blend = ease((m - junction.start + 41) / 36) * ease((junction.stop + 60 - m) / 44)
          const goal = ground.route.pos(m).y - oy + 0.049
          cy = lerp(cy, goal, blend)
          bank *= 1 - blend
        }
      }
      const l = cy - crown - bank,
        r = cy - crown + bank
      const row: Row = {
        centre: pos.setY(cy),
        side: axis,
        elevation: [l - 0.27, l, cy, r, r - 0.27],
        along: d,
        raised,
      }
      if (prev && Math.abs(cy - prev.centre.y) < (rail ? 0.105 : 0.21) * Math.max(1, d - prev.along))
        ground.beds.push({ road, half, start: prev, end: row, over: prev.raised || row.raised })
      prev = row
    }
  }
}

// Two tracks in the same cutting can diverge more than the width of a
// ballast bed. Join the inner slopes on steep terrain. Beyond the outside
// rail bound the face grade by horizontal distance, avoiding single peaks
// of DEM left in the strip when it runs diagonally across the terrain grid.
function* railwayCuts(ground: Ground, base: T.Vector3) {
  const rails = ground.beds.filter((b) => b.road[7]?.[3] && !b.over)
  let count = 0
  for (const bed of rails) {
    if (++count % 32 === 0) yield
    const { start: a, end: b, road } = bed
    const info = road[7]!
    const x = (a.centre.x + b.centre.x) * 0.5,
      z = (a.centre.z + b.centre.z) * 0.5
    const y = base.y + (a.centre.y + b.centre.y) * 0.5
    const l = Math.hypot(b.centre.x - a.centre.x, b.centre.z - a.centre.z)
    if (l < 0.01) continue
    const nx = (a.centre.z - b.centre.z) / l,
      nz = (b.centre.x - a.centre.x) / l
    const flank = (r: number) => ground.onMesh(base.x + x + nx * r, base.z + z + nz * r) - y
    const rise = Math.max(flank(0), flank(-13), flank(13))
    if (rise < 1.95) continue
    let left = 0,
      right = 0
    if (info[1])
      for (const other of rails) {
        if (road === other.road || other.road[7]![1] !== info[1] || other.road[7]![4] !== info[4]) continue
        const s = other.start.centre
        const dx = s.x - x,
          dz = s.z - z
        if (dx * dx + dz * dz > 29 ** 2 || Math.abs(s.y + base.y - y) > 2.15) continue
        if (
          Math.abs(dx * nz - dz * nx) > 3.2 ||
          Math.abs(nx * other.start.side.x + nz * other.start.side.z) < 0.96
        )
          continue
        const across = dx * nx + dz * nz
        if (across < 0) left = Math.max(left, -across * 0.605)
        else right = Math.max(right, across * 0.605)
      }
    bed.cut = [left, right, Math.min(58, rise * 0.86 + 11)]
  }
}

// Store one lower envelope per nested grid. Neighbouring carriageways may
// be on very different grades. Keep the lower one clear and support the
// upper one with a retaining wall. Exclude banks and the cycling corridor.
function* grade(ground: Ground, base: T.Vector3, grid: Grid, shore: Float32Array, offset: number) {
  const { ox, oz, width, step, heights } = grid
  const cap = new Float32Array(heights.length).fill(Infinity)
  const strength = new Float32Array(heights.length)
  let count = 0
  for (const { start: a, end: b, half, over, road: link, cut: railCut } of ground.beds) {
    if (over) continue
    if (count++ % 110 === 0) yield
    const x = a.centre.x + base.x - ox,
      z = a.centre.z + base.z - oz
    const dx = b.centre.x - a.centre.x,
      dz = b.centre.z - a.centre.z
    const length2 = dx * dx + dz * dz
    if (length2 < 0.1) continue
    const normal = half + step * 1.44 + 5
    const reach = railCut ? normal + railCut[2] : normal
    const left = Math.max(0, Math.ceil((Math.min(x, x + dx) - reach) / step))
    const right = Math.min(width - 1, Math.floor((Math.max(x, x + dx) + reach) / step))
    const bottom = Math.max(0, Math.ceil((Math.min(z, z + dz) - reach) / step))
    const top = Math.min(width - 1, Math.floor((Math.max(z, z + dz) + reach) / step))
    const len = Math.sqrt(length2)
    for (let j = bottom; j <= top; j++)
      for (let i = left; i <= right; i++) {
        const index = j * width + i
        if (shore[index + offset] < 0.64) continue
        const u = i * step - x,
          v = j * step - z
        const ratio = clamp((u * dx + v * dz) / length2)
        const distance = Math.hypot(u - ratio * dx, v - ratio * dz)
        if (distance >= reach) continue
        const lateral = (v * dx - u * dz) / len
        const side = lateral < 0 ? 1 : 3
        const along = lerp(a.centre.y, b.centre.y, ratio)
        const edge = lerp(a.elevation[side], b.elevation[side], ratio)
        const road = base.y + lerp(along, edge, clamp(Math.abs(lateral) / half))
        const power = ease((normal - distance) / (step * 0.55 + 5))
        // Avoid longitudinal terracing from adjacent samples: judge the
        // nearest station on each strip before taking the lower envelope.
        const beyond = Math.max(0, Math.abs((u * dx + v * dz) / len - len * 0.5) - len * 0.5)
        const level = road - 0.205 - 0.01 * step + beyond * 0.29
        const orig = heights[index]
        let cut = lerp(orig, level, power)
        if (railCut && orig > level) {
          const flat = Math.max(half + step * 0.67, railCut[lateral < 0 ? 0 : 1])
          const slope = Math.max(0, distance - flat)
          const bank = level + (1.17 * slope * slope) / (slope + 1.39)
          const extent = ease((reach - distance) / Math.min(16, railCut[2]))
          cut = lerp(orig, Math.min(orig, bank), extent)
        }
        const target = link[7] ? cut : Math.max(cut, orig - 8.6)
        if (target < orig) {
          if (target < cap[index]) cap[index] = target
        } else if (
          beyond < 0.05 &&
          cap[index] >= orig &&
          (power > strength[index] || (power === strength[index] && target < cap[index]))
        ) {
          cap[index] = target
          strength[index] = power
        }
      }
  }
  for (let k = 0; k < cap.length; k++) {
    const h = cap[k],
      prev = heights[k]
    if (!Number.isFinite(h) || Math.abs(h - prev) < 0.008) continue
    const x = ox + (k % width) * step,
      z = oz + Math.floor(k / width) * step
    const radius = Math.max(
      Math.abs(x - ox - (width - 1) * step * 0.5),
      Math.abs(z - oz - (width - 1) * step * 0.5),
    )
    const influence = ease((376 - radius) / 58)
    if (influence <= 0) continue
    const { distance, closest } = ground.near(x, z)
    const clear = closest
      ? ease(
          (distance - (closest.station < 369 ? 23 : ground.route.half(closest.station) + step * 1.38)) / 5.5,
        )
      : 1
    // Terrain cells above a railway cut can contain 40+ metres of the
    // adjoining cliff. Grade the complete strip before trimming triangles.
    const graded = distance > 12 && step < 9 ? Math.min(prev + 4.9, h) : clamp(h, prev - 8.6, prev + 4.9)
    heights[k] = lerp(prev, graded, influence * (h > prev ? clear : ease((distance - 3.7) / 3.4)))
  }
}
// Fit the actual piecewise-linear triangle below the pavement at changes in
// grade. A steep bank can still protrude between vertices even after capping
// each grid point. The minimum squared vertical displacement of its three
// vertices is proportional to their barycentric weights. Only lower the mesh.
function lower(grid: Grid, x: number, z: number, ceiling: number) {
  const a = (x - grid.ox) / grid.step,
    b = (z - grid.oz) / grid.step
  const i = Math.floor(a),
    j = Math.floor(b),
    w = grid.width
  if (i < 0 || j < 0 || i >= w - 1 || j >= w - 1) return false
  const u = a - i,
    v = b - j,
    id = i + j * w,
    h = grid.heights,
    front = u + v < 1
  const p = front ? id : id + w + 1,
    q = id + 1,
    r = id + w
  const t = Math.abs(1 - u - v),
    s = front ? u : 1 - v,
    k = front ? v : 1 - u
  const gap = t * h[p] + s * h[q] + k * h[r] - ceiling
  if (gap > 0) {
    const change = gap / (t * t + s * s + k * k)
    h[p] -= change * t
    h[q] -= change * s
    h[r] -= change * k
  }
  return true
}

const checks = [-0.98, -0.74, -0.45, 0, 0.45, 0.74, 0.98]
const narrow = [-0.93, 0, 0.93]
function* trim(beds: RoadBed[], base: T.Vector3, grids: Grid[]) {
  let n = 0
  // A raised entrance can still intersect the high bank on its outer side.
  // Only lower those protrusions. No terrain is lifted to its soffit.
  for (const { start: a, end: b, half } of beds) {
    if (++n % 98 === 0) yield
    if (a.centre.lengthSq() > 330 * 330) continue
    const points = half > 2.7 ? checks : narrow
    for (let j = 0; j <= 2; j++) {
      const t = j * 0.5
      for (let i = 0; i < points.length; i++) {
        const side = points[i],
          u = half * side,
          edge = side < 0 ? 1 : 3
        const x = base.x + lerp(a.centre.x + a.side.x * u, b.centre.x + b.side.x * u, t)
        const z = base.z + lerp(a.centre.z + a.side.z * u, b.centre.z + b.side.z * u, t)
        const y =
          base.y +
          lerp(
            lerp(a.centre.y, b.centre.y, t),
            lerp(a.elevation[edge], b.elevation[edge], t),
            Math.abs(side),
          ) -
          0.115
        if (!lower(grids[0], x, z, y)) lower(grids[1], x, z, y)
      }
    }
  }
}

// A broad, curved bore has two mapped axes under a steep hill. The normal
// terrain cut follows the cycleway. Cap all vertices of every cell crossed
// by the parallel carriageway as well, including both LODs at a seam.
function* clearTunnelFloor(ground: Ground, grids: Grid[]) {
  const record = ground.route.context.dodong
  if (!record || ground.centre < record.start - 520 || ground.centre > record.end + 520) return
  for (let m = record.start; m < record.end + 1.5; m += 1.5) {
    if (Math.round((m - record.start) / 1.5) % 60 === 0) yield
    const frame = ground.route.frame(Math.min(m, record.end))
    const axis = roadAxis(frame, record)
    const top = frame.p.y - 0.49
    for (const grid of grids) {
      const { ox, oz, step, width, heights } = grid
      const x = frame.p.x + axis * frame.right.x,
        z = frame.p.z + axis * frame.right.z
      const around = record.width * 0.5 + 0.84
      const minX = Math.max(0, Math.floor((x - ox - around) / step))
      const minZ = Math.max(0, Math.floor((z - oz - around) / step))
      const maxX = Math.min(width - 1, Math.ceil((x - ox + around) / step))
      const maxZ = Math.min(width - 1, Math.ceil((z - oz + around) / step))
      for (let i = minZ; i <= maxZ; i++)
        for (let j = minX; j <= maxX; j++) {
          const k = i * width + j
          heights[k] = Math.min(heights[k], top)
        }
    }
  }
}

export function* roadbeds(
  ground: Ground,
  base: T.Vector3,
  grids: Grid[],
  positions: Float32Array,
  shore: Float32Array,
) {
  const seen = new Set<string>()
  let cost = 0
  for (const tile of ground.route.atlas.local)
    for (const street of tile.streets) {
      if (++cost % 64 === 0) yield
      const [line, width] = street
      const key = street[6]?.[0]
      const id = key ? 'w' + key : line.slice(0, 4).join(',') + ',' + line.length + ',' + width
      if (seen.has(id)) continue
      seen.add(id)
      yield* plan(ground, base, street)
    }
  yield* railwayCuts(ground, base)
  let offset = 0
  for (const grid of grids) {
    if (grid.step > 8) break
    yield* grade(ground, base, grid, shore, offset)
    offset += grid.heights.length
  }
  yield* trim(ground.beds, base, grids)
  yield* clearTunnelFloor(ground, grids)
  // A motor road on the levee can fill a mapped passage underneath it.
  // Cut the final triangle heights only after all road grades have settled.
  ground.passages.cut((x, z, y) => {
    for (const g of grids) if (lower(g, x, z, y)) break
  })
  if (ground.basins.pools.length) {
    const ox = Math.round(base.x / 64) * 64,
      oz = Math.round(base.z / 64) * 64
    yield* ground.basins.cut(ox, oz, (x, z, y) => {
      for (const g of grids) if (lower(g, x, z, y)) break
    })
  }
  // Force both LODs to share a single elevation along the common rim.
  for (let g = 0; g < grids.length - 1; g++) {
    const grid = grids[g],
      next = grids[g + 1]
    const transfer = (i: number, j: number) => {
      const u = (grid.ox + i * grid.step - next.ox) / next.step,
        v = (grid.oz + j * grid.step - next.oz) / next.step
      const a = next.heights[Math.floor(v) * next.width + Math.floor(u)]
      const b = next.heights[Math.ceil(v) * next.width + Math.ceil(u)]
      const cap = grid.heights[j * grid.width + i]
      const shift = Math.max(0, (a + b) * 0.5 - cap)
      if (shift > 0) {
        next.heights[Math.floor(v) * next.width + Math.floor(u)] = a - shift
        next.heights[Math.ceil(v) * next.width + Math.ceil(u)] = b - shift
      }
      grid.heights[j * grid.width + i] = (a + b) * 0.5 - shift
    }
    const last = grid.width - 1
    // Revisit shared even vertices after the hanging-node constraints.
    for (let pass = 0; pass < 2; pass++)
      for (let k = 0; k <= last; k++) {
        transfer(k, 0)
        transfer(k, last)
        transfer(0, k)
        transfer(last, k)
      }
  }
  offset = 0
  for (const { heights } of grids) {
    for (let i = 0; i < heights.length; i++) positions[3 * (offset + i) + 1] = heights[i] - base.y
    offset += heights.length
  }
  ground.connections.fitStreets(base)
}
