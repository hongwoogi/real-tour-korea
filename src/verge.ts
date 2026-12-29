import { atLookout } from './lookouts'
import { Batch, surface } from './geometry'
import { random, type Frame, lerp } from './route'
import { type Ground } from './terrain'
import { Cover } from './atlas'
import { clearing } from './landmarks'
import { crossing } from './junction'
import { vergeLevel } from './shoulder'
import * as T from 'three'

const debris = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.97 })
debris.userData.variant = 'ground-litter'
const grassPalette = [0x526025, 0x717233, 0x758531, 0x527230, 0x76873d, 0xb9a769, 0x9b913d].map(
  (c) => new T.Color(c),
)
const leafPalette = [0x8f6435, 0x7b6a2f, 0x796547, 0xc89449, 0x554637, 0x938561, 0xaf6233].map(
  (c) => new T.Color(c),
)
export function understory(
  batch: Batch,
  ground: Ground,
  frame: (i: number) => Frame,
  start: number,
  side: number,
  coast: boolean,
  water: boolean,
  edge: number,
  from: number,
  to: number,
  detail: boolean,
  mobile: boolean,
) {
  if (from >= to) return
  const base = batch.root.position,
    route = ground.route
  const r = random((Math.round(start + from) * 34337 + side * 894761) ^ 7355493)
  const jitter = random((start * 311 + side * 67803 + Math.floor(from * 28)) ^ 415105)
  const trail = route.section(Math.max(0, start))
  const mountain = trail === 3
  const city = trail === 1 || start > route.total - 16300
  const dry = route.elevation(start) > 140
  const at = (s: number, x: number, y = 0) => {
    let point: T.Vector3
    if (coast && side === 1) {
      const offset =
        x < 4.2 ? lerp(-0.03, 0.035, (x - edge) / (4.2 - edge)) : lerp(0.035, -0.86, (x - 4.2) / 19.4)
      point = frame(s).offset(side * x, offset + y)
    } else if (coast && side < 0 && x < 4.1) {
      point = frame(s).offset(side * x, -0.023 + y)
    } else if (!coast && x < 4.2) {
      point = frame(s).offset(side * x, vergeLevel(start + s, side, x - edge) + y)
    } else {
      point = frame(s).offset(side * x)
      const q = ground.point(point.x, point.z)
      point.y = q.distance < 280 ? ground.onMesh(point.x, point.z) + y : q.y + y
    }
    return point.sub(base)
  }
  const marks: number[] = [],
    values: number[] = [],
    faces: number[] = []
  const size = mobile ? 1.55 : 1
  const shift = r() * 6
  // Uneven strips of bent grass and sparse seed heads at the edge of the pavement.
  if (detail) {
    for (let d = from; d < to; d += size * 0.23) {
      if (
        (side === -1 && atLookout(start + d, 1.4)) ||
        ground.connections.sideOpen(start + d, side, 0.6) ||
        crossing(start + d) ||
        route.stations.some((s) => Math.abs(start + d - s.at) < 4.5)
      )
        continue
      const richness = 0.53 + 0.19 * Math.sin(d * 0.713 + shift) + 0.26 * Math.cos(d * 0.346 + shift * 3)
      const x = edge + 0.196 + (0.27 + 0.6 * richness) * r()
      const site = frame(d).offset(side * x)
      if (ground.inForecourt(site.x, site.z, 0.72) || ground.buildings.near(site.x, site.z, 1.61)) continue
      const h = (0.1 + 0.31 * r()) * (0.51 + 0.92 * richness) * (city ? 0.76 : 1.12)
      if (r() < 0.93) {
        batch.model('grazed-grass-tussock2', at(d, x, -0.032), h, r() * 6.28, 0xdbdfab, false, 1.62)
      }
      if (r() < richness * 0.53) {
        batch.model(
          'meadow-grass-patch2',
          at(d, x + 0.12, -0.044),
          h * 1.06,
          r() * 6.28,
          0xd6dba8,
          false,
          1.68,
        )
      }
      if (r() < 0.152 * richness) {
        batch.model('red-oat-grass-clump2', at(d, x, -0.055), h * 1.3, r() * 6.28, 0xccca9b, false)
      }
      if (r() < 0.063) {
        batch.model('wildflower-patch2', at(d, x, -0.025), h * 1.3, r() * 6.28, 0xeeeece, false, 1.4)
      }
      const shoulder = frame(d)
      const nearEdge = side * (edge + 0.17 + 0.11 * jitter())
      if (jitter() < 0.46 + 0.37 * richness) {
        // Leave the foreground blades in the same small patch as the litter,
        // varying the lean and length instead of duplicating a cutout card.
        const basePoint = shoulder.offset(nearEdge, coast ? -0.024 : -0.066).sub(base)
        const radius = 0.021 + 0.036 * jitter()
        const count = mobile ? 3 : 6
        for (let j = 0; j < count; j++) {
          const t = j * 2.39 + d,
            dx = Math.sin(t),
            dz = Math.cos(t)
          const width = 0.003 + 0.006 * jitter()
          const height = (0.047 + 0.132 * jitter()) * (0.67 + richness * 0.6)
          const lean = height * (0.19 + 0.69 * jitter())
          const x = basePoint.x + dx * radius,
            z = basePoint.z + dz * radius
          const color = grassPalette[Math.floor(jitter() * grassPalette.length)]
          const k = marks.length / 3
          for (let n = 0; n < 5; n++) {
            const bend = n === 4 ? 1 : n >= 2 ? 0.58 : 0
            const off = (n % 2 ? 1 : -1) * width * (1 - bend * 0.78)
            const amplitude = (0.29 + bend * 0.89) * (0.8 + 0.34 * jitter())
            marks.push(
              x + dz * off + dx * lean * bend * bend,
              basePoint.y - 0.007 + height * bend,
              z - dx * off + dz * lean * bend * bend,
            )
            values.push(color.r * amplitude, color.g * amplitude, color.b * amplitude)
          }
          faces.push(k, k + 1, k + 2, k + 2, k + 1, k + 3, k + 2, k + 3, k + 4)
        }
      }
      if (r() < 0.23 * richness) {
        const cx = side * (edge - 0.12 - Math.pow(r(), 2) * 0.71)
        const c = shoulder.offset(cx, 0.007).sub(base)
        const length = 0.026 + r() * 0.061
        const a = r() * 6.28,
          col = leafPalette[Math.floor(r() * leafPalette.length)]
        const dx = length * Math.cos(a),
          dz = length * Math.sin(a)
        const k = marks.length / 3
        const f = shoulder.f
        const spine = 0.21 + 0.23 * jitter()
        const curve = 0.001 + 0.008 * jitter()
        // Fold the blade around the midrib, conform it to the grade and curl
        // one tip. A darker base and paler central vein break the flat diamond.
        for (let j = 0; j <= 6; j++) {
          const t = j / 6,
            q = 2 * t - 1
          const width = spine * (0.03 + Math.sin(Math.PI * t) ** 0.84) * (0.86 + 0.31 * jitter())
          for (let i = -1; i <= 1; i++) {
            const u = i * width + 0.068 * Math.sin(4 * t)
            const x = q * dx + u * dz,
              z = q * dz - u * dx
            const shade = (i === 0 ? 1.16 : i === 1 ? 0.85 : 0.66) * (0.71 + 0.32 * t)
            marks.push(
              c.x + x,
              c.y + (x * f.x + z * f.z) * f.y + curve * (q * q + 0.52 * Math.abs(i)),
              c.z + z,
            )
            values.push(col.r * shade, col.g * shade, col.b * shade)
            const b = k + j * 3 + i + 1
            if (i > -1 && j) faces.push(b - 4, b - 3, b, b - 4, b, b - 1)
          }
        }
      }
    }
    if (marks.length) {
      const mesh = surface(batch.root, marks, [], faces, debris)
      const quantized = Uint8Array.from(values, (v) => Math.min(255, Math.round(v * 255)))
      mesh.geometry.setAttribute('color', new T.Uint8BufferAttribute(quantized, 3, true))
      const normals = mesh.geometry.getAttribute('normal')
      mesh.geometry.setAttribute(
        'normal',
        new T.Int8BufferAttribute(
          Int8Array.from(normals.array, (v) => Math.round(v * 127)),
          3,
          true,
        ),
      )
    }
  }
  // Plant in clumps, with larger gaps beside the river and at gathering places.
  for (let d = from + r() * 2.5; d < to; d += 1.3 + r() * 2.43) {
    if (
      (side === -1 && atLookout(start + d, 1.4)) ||
      ground.connections.sideOpen(start + d, side, 1.75) ||
      d > to - 3 ||
      clearing(start + d, side * 6) ||
      start === 320
    )
      continue
    if (route.stations.some((s) => Math.abs(start + d - s.at) < 5)) continue
    const x = coast && side < 0 ? 13.93 + r() * 3 : 4.5 + r() * 3.16
    const q = frame(d).offset(side * x)
    const region = ground.point(q.x, q.z)
    if (
      ground.plots.occupy(q.x, q.z) ||
      ground.reserved(q.x, q.z, 3) ||
      ground.connections.occupies(q.x, q.z, 2.2) ||
      ground.buildings.near(q.x, q.z, 2.5) ||
      region.distance < route.half(start + d) + 2.27 ||
      region.bank <= 1 ||
      region.cover === Cover.Building ||
      region.cover === Cover.Road
    )
      continue
    const forest = region.cover === Cover.Wood || (mountain && region.cover !== Cover.Field)
    const rise = region.bed - q.y
    const density = forest ? 0.82 : water ? 0.31 : city ? 0.34 : 0.48
    if (r() >= density) continue
    if (water && !mountain) {
      for (let i = 0; i < (detail ? 7 : 3); i++) {
        batch.model(
          'river-reeds',
          at(d + r() * 2, x + r() * 2, -0.22),
          0.75 + r() * 0.94,
          r() * 6.28,
          0xdac89d,
          false,
          1.2,
        )
      }
    } else {
      const h = forest ? 1.05 + r() * 1.79 : 0.72 + r()
      if (r() < 0.22 && forest && mountain && rise > 1.55) {
        batch.model(
          'rock-outcrop2',
          at(d, x + 3.1, -1.05),
          1.9 + r() * 1.63,
          frame(d).yaw - side * 1.56,
          0xbdb7a0,
          detail,
        )
      }
      batch.model(
        r() < 0.19 ? 'juniper-shrub2' : 'hazel-shrub2',
        at(d, x, -0.36),
        h,
        r() * 6.28,
        forest ? 0xb2bd8d : 0xc9d69c,
        detail,
        0.84 + r() * 0.53,
      )
      if (detail)
        for (let i = 0; i < 4; i++) {
          const x2 = Math.max(3.6, x + r() * 2.01 - 1.25)
          batch.model(
            forest ? 'bracken-fern2' : 'meadow-grass-patch2',
            at(d + r() * 3 - 1, x2, -0.19),
            0.38 + r() * 0.59,
            r() * 6.28,
            0xb5c184,
            false,
            1.23,
          )
        }
    }
    if (
      detail &&
      r() < 0.215 &&
      !city &&
      !coast &&
      region.cover !== Cover.Field &&
      region.cover !== Cover.Urban &&
      (forest || water || rise > 1.26)
    ) {
      const h = 0.32 + r() * 0.51
      const point = at(d, x + 0.85, -0.27 * h)
      batch.model(
        dry ? 'mossy-rocks2' : 'granite-river-boulder2',
        point,
        h,
        r() * 6.28,
        0xa3a297,
        true,
        0.81 + r() * 0.21,
        0.19 * r() - 0.095,
      )
      if (r() < 0.62)
        batch.model('mossy-rocks2', at(d + 0.35, x + 0.23, -0.14), h * 0.58, r() * 6.28, 0x9a9987, false)
    }
  }
  if (detail && !coast) {
    // Cover the grassy bank beyond the concrete edge, including the ground seam.
    for (let d = from; d < to; d += size * 0.52) {
      if (
        (side === -1 && atLookout(start + d, 1.4)) ||
        ground.connections.sideOpen(start + d, side, 1.2) ||
        crossing(start + d) ||
        route.stations.some((s) => Math.abs(start + d - s.at) < 4.41)
      )
        continue
      const x = edge + 0.84 + r() * 0.94
      const site = frame(d).offset(side * x)
      if (ground.inForecourt(site.x, site.z, 0.88) || ground.buildings.near(site.x, site.z, 1.73)) continue
      const h = 0.19 + r() * (water ? 0.53 : 0.36)
      if (mountain && r() < 0.45)
        batch.model('bracken-fern2', at(d, x, -0.135), h * 1.58, r() * 6.28, 0xc4c494, false)
      else batch.model('meadow-grass-patch2', at(d, x, -0.092), h, r() * 6.28, 0xc3d08e, false, 1.38)
    }
  }
}
