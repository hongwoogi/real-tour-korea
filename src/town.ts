import { metroStation } from './metro'
import { growHouse } from './greenhouses'
import { busStops } from './bus-stops'
import * as T from 'three'
import { Batch, v, surface } from './geometry'
import { type Ground } from './terrain'
import { buildingMaterial, cladding } from './construction'
import { Trims } from './trims'
import { clamp, random } from './route'
import { Streets } from './streets'
import { viaduct } from './viaduct'
import { replaced } from './sites'

const walls = [0, 1, 2, 3].map(buildingMaterial)
const roof = buildingMaterial(-1)
const pale = new T.Color(0xf4f2e9)
class Panels {
  points: number[] = []
  uv: number[] = []
  faces: number[] = []
  colors: number[] = []
  shell: number[] = []
  base = 0
  seed = 0
  tile = 1
  constructor(
    readonly material: T.Material,
    readonly style = -1,
  ) {}
  finishType(base: number, tile: number, age: number, seed: number) {
    this.base = base
    this.seed = 32 * seed + Math.round(age * 31)
    this.tile = tile + 4 * Math.max(0, this.style)
  }
  private mark(x: number, y: number, col: T.Color) {
    this.colors.push(
      Math.min(255, Math.round(255 * col.r)),
      Math.min(255, Math.round(255 * col.g)),
      Math.min(255, Math.round(255 * col.b)),
    )
    this.shell.push(Math.round(x * 32), Math.round(y * 32), this.tile * 32, this.seed)
  }
  roofCorner(p: T.Vector2, top: number, col: T.Color) {
    this.points.push(p.x, top, p.y)
    // Use a site-local horizontal grid so the texture won't slide on reload.
    this.mark(p.x - this.anchorX, p.y - this.anchorY, col)
  }
  anchorX = 0
  anchorY = 0
  add(
    a: T.Vector3,
    b: T.Vector3,
    c: T.Vector3,
    d: T.Vector3,
    u: number,
    h: number,
    col: T.Color,
    bottomUV = 0,
  ) {
    const k = this.points.length / 3
    for (const p of [a, b, c, d]) this.points.push(p.x, p.y, p.z)
    const w = a.distanceTo(b)
    if (this.style >= 0) {
      this.mark(0, a.y - this.base, col)
      this.mark(w, b.y - this.base, col)
      this.mark(w, c.y - this.base, col)
      this.mark(0, d.y - this.base, col)
      this.uv.push(0, bottomUV, u, bottomUV, u, h, 0, h)
    } else {
      const top = d.distanceTo(c),
        inset = (w - top) * 0.5
      const depth = Math.sqrt(Math.max(0, a.distanceToSquared(d) - inset * inset))
      this.mark(0, 0, col)
      this.mark(w, 0, col)
      this.mark(w - inset, depth, col)
      this.mark(inset, depth, col)
    }
    this.faces.push(k, k + 1, k + 2, k, k + 2, k + 3)
  }
  finish(parent: T.Group, cast: boolean) {
    if (!this.faces.length) return
    const mesh = surface(parent, this.points, this.uv, this.faces, this.material)
    const g = mesh.geometry,
      n = g.getAttribute('normal')
    // RGB + unit normal only need one byte per component. Pack the scan
    // frame and metadata into 8 bytes. Less memory than the old float RGB.
    g.setAttribute(
      'normal',
      new T.Int8BufferAttribute(
        Int8Array.from(n.array, (x) => Math.round(127 * x)),
        3,
        true,
      ),
    )
    g.setAttribute('color', new T.Uint8BufferAttribute(this.colors, 3, true))
    g.setAttribute('shell', new T.Int16BufferAttribute(this.shell, 4))
    mesh.castShadow = cast
  }
}
export function* builtArea(root: T.Group, batch: Batch, ground: Ground) {
  const { x: ox, y: oy, z: oz } = root.position
  const wallGroups = walls.map((mat, i) => new Panels(mat, i)),
    caps = new Panels(roof),
    streets = new Streets(batch, ground)
  const details = new Trims(batch, ground)
  const seen = new Set<number>()
  let cost = 0
  const tiles = Array.from(ground.route.atlas.local)
  for (const tile of tiles) {
    for (const building of ground.route.atlas.online.buildings(tile)) {
      const [polygon, tag, use, heightSource, roofShape, roofColour, , levels, courtyards, title] = building
      if (++cost % 120 === 0) yield
      const x = polygon[0] * 0.5,
        z = polygon[1] * 0.5
      const dist = (ox - x) ** 2 + (oz - z) ** 2
      if (dist > 1600 ** 2 || (dist > 790 ** 2 && tag < 145 && use === 0)) continue
      const rng = random(polygon[0] * 54321 + polygon[1])
      const q = ground.point(x, z)
      if (q.bank < 0 || ground.intersectsBuilding(polygon)) continue
      const h = tag ? 0.1 * tag : [4.3 + rng() * 6.3, 38 + rng() * 45, 6.4 + rng() * 4, 11 + rng() * 15][use]
      const glass =
        heightSource === 10 ||
        (use === 3 && h > 31) ||
        (title?.[0] === '운수시설' && h > 10 && h / (levels || 1) > 5.5)
      const panels = wallGroups[glass ? 3 : use === 3 ? 0 : use]

      const seed = Math.abs((polygon[0] * 91 + polygon[1] * 303) % 1024)
      const {
        wall,
        cap: roofType,
        age,
        sloped,
        residential,
        knownRoof,
      } = cladding(title, use, h, seed / 1024)
      const corners: T.Vector2[] = []
      const tint = pale.clone().multiplyScalar(0.68 + rng() * 0.51)
      if (wall === 0) tint.multiply(new T.Color(seed % 3 ? 0xe7d2c8 : 0xedcfa6))
      else if (wall === 2)
        tint.multiply(new T.Color([0xcedcd7, 0xe0e0db, 0xc9d4dd, 0xb8c1c3, 0xede3cc][seed % 5]))
      else if (use !== 1 && use !== 3 && rng() < 0.21) tint.multiply(new T.Color(0xe8c8ad))

      for (let i = 0; i < polygon.length; i += 2) {
        const px = polygon[i] * 0.5,
          pz = polygon[i + 1] * 0.5
        corners.push(new T.Vector2(px - ox, pz - oz))
      }
      if (corners.length < 3) continue
      const bounds = new T.Box2().setFromPoints(corners).getCenter(new T.Vector2())
      if (replaced(ox + bounds.x, oz + bounds.y)) continue
      if (dist < 621 ** 2) ground.buildings.add(building, dist < 310 ** 2 && q.distance < 117)
      if (metroStation(building, batch, dist)) continue
      if (building[12] && growHouse(building[12], batch, ground, h)) continue
      let foundation = q.y,
        minBed = q.y
      if (dist < 430 ** 2) {
        // Support the entire perimeter on the actual triangular mesh.
        // A single corner of a long building may sit well above its far end.
        let y = 0,
          n = 0
        for (let i = 0; i < corners.length; i += Math.ceil(corners.length / 14)) {
          const c = corners[i],
            sample = ground.onMesh(ox + c.x, oz + c.y)
          minBed = Math.min(minBed, sample)
          y += sample
          n++
        }
        foundation = y / n
      }
      const top = h + foundation - oy,
        bottom = Math.min(foundation - 4, minBed - 0.96) - oy
      if (!T.ShapeUtils.isClockWise(corners)) corners.reverse()
      const base = foundation - oy
      panels.finishType(base, wall, age, seed)
      caps.finishType(base, roofType, age, seed)
      caps.anchorX = corners[0].x
      caps.anchorY = corners[0].y
      const parts = building[10]
      if (parts) {
        // The laminar sections are clipped to the parent during packaging.
        // Reuse the district's panel and roof buffers, including interior
        // setbacks, without creating a draw call for each storey or tower.
        const layers = parts[2],
          height = layers.at(-1)![1] * 0.1
        const unit = levels && levels > 0 ? clamp(height / levels, 2.6, 5.1) : 3.17
        const cap = new T.Color(roofColour || 0x98a59d)
        for (const [lo, hi, glassPart, rings] of layers) {
          const facades = glassPart ? wallGroups[3] : panels
          facades.finishType(base, wall, age, seed)
          const floor = lo === 0 ? bottom : base + 0.1 * lo
          const eave = base + 0.1 * hi
          for (const outline of rings) {
            const loops = outline.map((points, j) => {
              const path: T.Vector2[] = []
              for (let k = 0; k < points.length; k += 2)
                path.push(new T.Vector2(points[k] * 0.1 - ox, points[k + 1] * 0.1 - oz))
              if (T.ShapeUtils.isClockWise(path) !== (j === 0)) path.reverse()
              return path
            })
            const offset = caps.points.length / 3
            for (const path of loops)
              for (let j = 0; j < path.length; j++) {
                const a = path[j],
                  b = path[(j + 1) % path.length]
                const bays = Math.max(1, Math.round(a.distanceTo(b) / 3.15))
                facades.add(
                  v(a.x, floor, a.y),
                  v(b.x, floor, b.y),
                  v(b.x, eave, b.y),
                  v(a.x, eave, a.y),
                  bays / 8,
                  (eave - base) / (8 * unit),
                  tint,
                  (floor - base) / (8 * unit),
                )
                caps.roofCorner(a, eave, cap)
              }
            for (const [i, j, k] of T.ShapeUtils.triangulateShape(loops[0], loops.slice(1)))
              caps.faces.push(offset + i, offset + k, offset + j)
          }
        }
        continue
      }
      const pitched =
        roofShape === 1 ||
        roofShape === 2 ||
        (!roofShape &&
          ((sloped && h < 16) ||
            (!knownRoof &&
              (heightSource === 3 || heightSource === 6) &&
              use === 0 &&
              h < 7.5 &&
              rng() < 0.45)))
      const wallFace = (a: T.Vector2, b: T.Vector2, to: number) => {
        const rise = to - base
        const rows = levels && levels > 0 ? levels : Math.max(1, Math.round(rise / 3.15))
        const bays = Math.max(1, Math.round(a.distanceTo(b) / 3.15))
        panels.add(
          v(a.x, bottom, a.y),
          v(b.x, bottom, b.y),
          v(b.x, to, b.y),
          v(a.x, to, a.y),
          bays / 8,
          rows / 8,
          tint,
          ((bottom - base) * rows) / (8 * rise),
        )
        if (dist < 465 ** 2) details.wall(a, b, base, rise, rows, bays, panels.style, seed)
      }
      if (
        (((!title || residential) && ((use === 1 && h > 27) || (use === 0 && h >= 8 && h <= 18))) ||
          pitched) &&
        corners.length <= 18 &&
        !courtyards?.length
      ) {
        // Only fit a local architectural model if the mapped footprint actually
        // resembles a rectangular tower or villa. Other outlines stay extruded.
        let edge = new T.Vector2()
        for (let j = 0; j < corners.length; j++) {
          const axis = corners[(j + 1) % corners.length].clone().sub(corners[j])
          if (axis.lengthSq() > edge.lengthSq()) edge = axis
        }
        edge.normalize()
        const perp = new T.Vector2(-edge.y, edge.x)
        const us = corners.map((p) => edge.dot(p)),
          vs = corners.map((p) => perp.dot(p))
        const u0 = Math.min(...us),
          u1 = Math.max(...us),
          v0 = Math.min(...vs),
          v1 = Math.max(...vs)
        const width = u1 - u0,
          depth = v1 - v0
        const center = edge
          .clone()
          .multiplyScalar((u0 + u1) / 2)
          .addScaledVector(perp, (v0 + v1) / 2)
        const ratio = Math.abs(T.ShapeUtils.area(corners)) / (width * depth)
        const fitClear =
          dist > 410 ** 2 ||
          !ground.intersectsBuilding(
            [
              [-1, -1],
              [-1, 1],
              [1, 1],
              [1, -1],
            ].flatMap(([x, z]) => [
              2 * (ox + center.x + x * edge.x * (width * 0.5 + 0.23) + z * perp.x * (depth * 0.5 + 0.23)),
              2 * (oz + center.y + x * edge.y * (width * 0.5 + 0.23) + z * perp.y * (depth * 0.5 + 0.23)),
            ]),
          )
        if (
          fitClear &&
          pitched &&
          ratio > 0.82 &&
          width > 4.5 &&
          depth > 3.6 &&
          width < (use === 2 ? 132 : 52) &&
          depth < (use === 2 ? 78 : 34)
        ) {
          const cover = new T.Color(
            roofColour || [0x465961, 0x536b73, 0x704b40, 0x484945, 0x617889, 0x525954][Math.floor(rng() * 6)],
          )
          const gable = roofShape === 1 || (roofShape !== 2 && (roofType === 2 || rng() < 0.53))
          const kind = roofType === 1 && !knownRoof ? (seed % 4 ? 2 : 3) : roofType
          caps.finishType(base, kind, age, seed)
          if (!roofColour && kind === 3) cover.set(seed % 2 ? 0x4a5157 : 0x9e674c)
          const rise = Math.min(depth * (kind === 2 ? 0.1 : 0.22), 2.5, h * 0.31),
            eave = top - rise
          const a = width * 0.5 + 0.22,
            c = depth * 0.5 + 0.22,
            ridge = gable ? a : Math.max(0.09, a - 0.81 * c)
          const pt = (x: number, z: number, y = eave) =>
            v(center.x + x * edge.x + z * perp.x, y, center.y + x * edge.y + z * perp.y)
          for (const side of [-1, 1]) {
            // One layer for each slope with a slim folded steel edge.
            caps.add(pt(-a, c * side), pt(a, c * side), pt(ridge, 0, top), pt(-ridge, 0, top), 1, 1, cover)
            if (gable) caps.finishType(base, wall, age, seed)
            caps.add(
              pt(a * side, c),
              pt(a * side, -c),
              pt(ridge * side, 0, top),
              pt(ridge * side, 0, top),
              1,
              1,
              gable ? tint : cover,
            )
            if (gable) caps.finishType(base, kind, age, seed)
            if (dist < 148 ** 2) {
              batch.beam(0x54514a, pt(-a, c * side), pt(a, c * side), 0.123, 0.154)
              batch.beam(0x54514a, pt(a * side, -c), pt(a * side, c), 0.128, 0.16)
            }
          }
          for (let j = 0; j < corners.length; j++) {
            const left = corners[j],
              right = corners[(j + 1) % corners.length]
            wallFace(left, right, eave)
          }
          continue
        }
        if (
          fitClear &&
          !pitched &&
          foundation - minBed < 0.94 &&
          ratio > 0.76 &&
          width > 8 &&
          depth > 7 &&
          width / depth < 5.2 &&
          width < 84
        ) {
          const site = v(center.x, foundation - oy - 1.1, center.y)
          batch.fit(
            use === 1 ? 'korean-apartment-tower2' : 'korean-villa-block2',
            site,
            width,
            h + 1.1,
            depth,
            -Math.atan2(edge.y, edge.x),
            tint,
            dist < 200 ** 2,
          )
          continue
        }
      }
      const idx = caps.points.length / 3
      const cap = new T.Color(roofColour || (rng() < 0.52 ? 0x69867f : 0xadaca4))
      const holes = (courtyards ?? []).map((ring) => {
        const points: T.Vector2[] = []
        for (let i = 0; i < ring.length; i += 2)
          points.push(new T.Vector2(ring[i] * 0.5 - ox, ring[i + 1] * 0.5 - oz))
        if (T.ShapeUtils.isClockWise(points)) points.reverse()
        return points
      })

      for (const ring of [corners, ...holes])
        for (let i = 0; i < ring.length; i++) {
          const a = ring[i],
            b = ring[(i + 1) % ring.length]

          if (dist < 196 ** 2 && a.distanceToSquared(b) > 0.78) {
            const edge = v(a.x, top, a.y),
              other = v(b.x, top, b.y)
            batch.beam(0x9d9d95, edge, other, 0.29, 0.36)
            batch.beam(0xe2e0d9, edge.add(v(0, 0.205)), other.add(v(0, 0.205)), 0.33, 0.073)
            if (minBed < foundation - 0.35) {
              edge.y = other.y = foundation - oy - 0.15
              batch.beam(0x92887d, edge, other, 0.19, 0.68)
            }
          }
          // Align windows at the actual ground floor even on a buried plinth.
          wallFace(a, b, top)
          caps.roofCorner(a, top, cap)
        }
      for (const tri of T.ShapeUtils.triangulateShape(corners, holes))
        caps.faces.push(idx + tri[0], idx + tri[2], idx + tri[1])
      if (!holes.length && dist < 460 ** 2 && h > 13 && corners.length > 3) {
        const p = corners[0].clone().lerp(corners[2], 0.5)
        batch.box(0xc5c4bc, v(p.x, top + 0.83, p.y), 4.9, 2.25, 5.5)
        if (h > 29 && rng() < 0.5) batch.bar(0x706964, v(p.x, top, p.y), v(p.x, top + 6, p.y), 0.058)
      }
    }
    for (const bridge of tile.crossings) {
      if (++cost % 7 === 0) yield
      if (seen.has(bridge[5])) continue
      seen.add(bridge[5])
      yield* viaduct(bridge, batch, ground, streets)
    }
  }
  for (const bed of ground.beds) {
    if (++cost % 85 === 0) yield
    streets.draw(bed)
  }
  yield* details.finish()
  busStops(batch, ground)
  ground.beds.length = 0
  ground.smoothRoof()
  for (const panels of wallGroups) {
    yield
    panels.finish(root, true)
  }
  yield
  caps.finish(root, true)
  streets.finish()
  yield* ground.connections.render(root)
}
