import { PowerLines, armLength, gantryHeight } from './power'
import * as T from 'three'
import { Batch, v, up, piece } from './geometry'
import { canvasTexture, solid, surfaces } from './assets'
import { type Ground } from './terrain'
import { random } from './route'
import { Cover } from './atlas'
import { crossing } from './junction'

const aluminium = solid(0xc3c8c4, 0.37, 0.6)
const galvanized = solid(0x889597, 0.49, 0.51)
const signalGlass = solid(0x34434a, 0.32, 0.39)
const plaques = new Map<string, T.Material>()
const titles: Record<string, string> = {
  toilet: '화장실',
  view: '전망대',
  bus: '버스',
  pump: '공기 주입',
  fountain: '음수대',
}
export function plaque(type: string) {
  if (!plaques.has(type)) {
    const map = canvasTexture(192, 192, (c) => {
      c.fillStyle = type === 'bus' ? '#1261a0' : '#135347'
      c.fillRect(0, 0, 192, 192)
      c.strokeStyle = '#ecebdd'
      c.lineWidth = 5
      c.strokeRect(7, 7, 178, 178)
      c.textAlign = 'center'
      c.fillStyle = '#f2f1e8'
      c.font = '700 ' + (type === 'pump' ? 32 : 45) + 'px Pretendard,sans-serif'
      c.fillText(titles[type], 96, 151)
      c.beginPath()
      if (type === 'bus') {
        c.roundRect(57, 35, 78, 50, 9)
        c.moveTo(75, 84)
        c.lineTo(75, 95)
        c.moveTo(117, 84)
        c.lineTo(117, 95)
        c.moveTo(59, 64)
        c.lineTo(133, 64)
      } else {
        c.moveTo(51, 62)
        c.lineTo(133, 62)
        c.moveTo(104, 36)
        c.lineTo(133, 62)
        c.lineTo(104, 88)
      }
      c.stroke()
    })
    plaques.set(type, new T.MeshStandardMaterial({ map, roughness: 0.54 }))
  }
  return plaques.get(type)!
}

// Lattice geometry is shared across the line. Only nearby pylons get the
// second tiers of bracing. OSM marks the site, not the model or elevation.
function pylon(b: Batch, origin: T.Vector3, close: boolean, yaw: number, g: Ground, lift = 0, wires = 6) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  const pt = (x: number, y: number, z: number) => origin.clone().add(v(c * x + s * z, y, c * z - s * x))
  const heights = [-0.9, 7, 14, 21, 28, 35, 41].map((y) => (y > 0 ? y * (1 + lift / 41) : y))
  const span = (y: number) => Math.max(0.48, 3.47 - (y * 0.082) / (1 + lift / 41))
  for (let n = 1; n < heights.length; n++) {
    const a = heights[n - 1],
      c = heights[n],
      r = span(a),
      s = span(c)
    for (const i of [-1, 1])
      for (const j of [-1, 1]) {
        const left = pt(i * r, a, j * r),
          right = pt(i * s, c, j * s)
        if (n === 1) {
          const base = b.root.position
          const y = g.onMesh(base.x + left.x, base.z + left.z) - base.y
          left.y = Math.min(left.y, y - 0.18)
          if (close) b.box(surfaces.pier, v(left.x, y - 0.09, left.z), 1.1, 0.9, 1.1, yaw)
        }
        b.bar(galvanized, left, right, 0.165, true)
        if (i === j || close) b.bar(galvanized, left, pt(i * s, c, -j * s), 0.084, true)
        if (i !== j || close) b.bar(galvanized, left, pt(-i * s, c, j * s), 0.084, true)
        if (close && i === j) {
          b.bar(galvanized, right, pt(i * s, c, -j * s), 0.083, true)
          b.bar(galvanized, right, pt(-i * s, c, j * s), 0.083, true)
        }
      }
  }
  for (const band of [0, 1, 2])
    for (const sign of [-1, 1]) {
      const reach = sign * armLength(band),
        y = 26 + 6 * band + lift
      b.beam(galvanized, pt(0, y - 2, 0), pt(reach, y, 0), 0.22, 0.17)
      b.beam(galvanized, pt(0, y, 0), pt(reach, y, 0), 0.31, 0.14)
      b.bar(0x697c71, pt(reach, y, 0), pt(reach, y - 1.21, 0), 0.143)
      if (wires >= 12 || (wires === 9 && sign < 0))
        b.bar(0x697c71, pt(reach * 0.56, y, 0), pt(reach * 0.56, y - 1.21, 0), 0.143)
    }
}
// Only the node location and label are mapped. Direction arrows and
// drinking-water claims would require additional information.
function signBoard(label: string) {
  const rows = label
    .split(/\s*\/\s*/)
    .filter(Boolean)
    .slice(0, 3)
  const map = canvasTexture(384, 126, (c) => {
    c.fillStyle = '#3c372d'
    c.fillRect(0, 0, 384, 126)
    c.fillStyle = '#d08a34'
    c.fillRect(0, 0, 11, 126)
    const h = 114 / Math.max(1, rows.length)
    c.textBaseline = 'middle'
    for (let i = 0; i < rows.length; i++) {
      c.fillStyle = i || rows.length === 1 ? '#f8f3df' : '#f9c964'
      c.font = 'bold ' + Math.min(43, Math.floor(h * 0.8)) + 'px Pretendard,sans-serif'
      c.fillText(rows[i], 25, 9 + (i + 0.5) * h, 344)
    }
  })
  return new T.MeshStandardMaterial({ map, roughness: 0.62 })
}
type LocalPoint = (x: number, y?: number, z?: number) => T.Vector3
function furnitureSign(batch: Batch, q: LocalPoint, yaw: number, label: string, detail: boolean) {
  batch.box(surfaces.pier, q(0, 0.02), 0.32, 0.37, 0.35, yaw)
  batch.box(surfaces.timber, q(0, 1.34), 0.147, 2.52, 0.147, yaw, true)
  batch.box(0xb96125, q(0, 2.54), 0.169, 0.093, 0.169, yaw)
  batch.box(0x463c2c, q(0, 2.15, 0.114), 1.248, 0.424, 0.082, yaw, true)
  batch.box(0xda9231, q(-0.592, 2.15, 0.157), 0.036, 0.403, 0.015, yaw)
  if (detail && label) {
    const panel = signBoard(label)
    const face = piece(batch.root, new T.PlaneGeometry(1.207, 0.396), panel, q(0, 2.15, 0.167))
    face.rotation.y = yaw
    face.castShadow = false
    face.userData.ownedSign = panel
  }
}
function picnicTable(batch: Batch, q: LocalPoint, yaw: number) {
  for (const i of [-2, -1, 0, 1, 2])
    batch.box(surfaces.timber, q(0, 0.843, i * 0.161), 1.92, 0.065, 0.152, yaw, true)
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) {
      batch.beam(0x4f4e45, q(0.687 * a, -0.14, 0.731 * b), q(0.687 * a, 0.824, 0.21 * b), 0.102, 0.091)
      batch.box(surfaces.timber, q(0, 0.487, a * (0.731 + b * 0.088)), 1.92, 0.07, 0.164, yaw, true)
    }
    batch.box(0x685a47, q(0.687 * a, 0.389), 0.101, 0.142, 1.764, yaw, true)
    batch.box(0x514a40, q(0.687 * a, 0.75), 0.102, 0.132, 0.779, yaw)
  }
  batch.shadow(q(0, 0.104), 2.31, 1.81, yaw, 0.38, 0.34)
}
function tap(batch: Batch, q: LocalPoint, yaw: number, detail: boolean) {
  batch.box(surfaces.concrete, q(0, 0.068), 1.02, 0.324, 0.924, yaw)
  batch.box(0x344345, q(0, 0.235, 0.139), 0.498, 0.035, 0.416, yaw)
  if (detail)
    for (let i = -3; i <= 3; i++) batch.box(galvanized, q(i * 0.063, 0.253, 0.14), 0.032, 0.014, 0.415, yaw)
  batch.bar(galvanized, q(0, 0.184, -0.255), q(0, 0.99, -0.255), 0.076)
  batch.bar(aluminium, q(0, 0.93, -0.255), q(0, 0.93, 0.113), 0.033)
  batch.bar(aluminium, q(0, 0.883, 0.093), q(0, 0.953, 0.093), 0.03)
  batch.bar(0x256d98, q(-0.069, 1, -0.057), q(0.069, 1, -0.057), 0.023)
  batch.bar(galvanized, q(0, 0.924, -0.057), q(0, 1, -0.057), 0.015)
}
export function* furniture(batch: Batch, g: Ground, high: boolean) {
  const base = batch.root.position
  const local = (x: number, z: number) => v(x, g.onMesh(x, z) - 0.09, z).sub(base)
  g.passages.draw(batch)
  const power = new PowerLines(Array.from(g.route.atlas.local))
  yield* power.draw(batch, g, high)
  for (const node of power.terminals()) {
    const { x, z, tx, tz, kind, cables } = node
    const distance = Math.hypot(x - base.x, z - base.z)
    if (distance > 710) continue
    const foot = local(x, z)
    if (kind === 3) {
      // The vertex has no type. Draw only an estimated lattice support.
      pylon(batch, foot, distance < 268, Math.atan2(tx, tz), g, node.lift, cables)
      continue
    }
    const top = gantryHeight(kind)
    const pt = (offset: number, y: number) => foot.clone().add(v(tz * offset, y, -tx * offset))
    for (const sign of [-1, 1]) {
      const post = pt(8 * sign, 0)
      post.y = g.onMesh(post.x + base.x, post.z + base.z) - base.y - 0.38
      batch.bar(galvanized, post, pt(8 * sign, top), 0.45, true)
      batch.bar(galvanized, pt(8 * sign, top - 2.5), pt(5 * sign, top), 0.19, true)
    }
    batch.beam(galvanized, pt(-8.3, top), pt(8.3, top), 0.47, 0.35)
    for (let i = 0; i < cables; i++) {
      const offset = ((i + 0.5) / cables - 0.5) * 15
      batch.bar(0x66776e, pt(offset, top), pt(offset, top + 1.15), 0.18)
    }
  }
  const network = new Set<string>()
  let count = 0
  for (const tile of g.route.atlas.local) {
    for (const [kind, x, z, source, label, , plate, portal, city] of tile.features) {
      if (
        kind === 'bus' &&
        (source === 'tago' || g.stops.some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 14 * 14))
      )
        continue
      if (city && (source === 'city' || g.city.some((site) => site.id === city[3]))) continue
      if ((kind === 'access' && (!plate || portal)) || (kind === 'tree' && g.planted.near(x, z, 3.8)))
        continue
      if (++count % 45 === 0) yield
      const dist = Math.hypot(x - base.x, z - base.z)
      if (dist > (kind === 'tower' ? 710 : high ? 325 : 222)) continue
      const { distance, closest } = g.near(x, z)
      const m = closest?.station ?? 0,
        w = closest ? g.route.half(m) : 0
      const dx = closest?.rx ?? 1,
        dz = closest?.rz ?? 0
      const facing = closest && (x - closest.x) * dx + (z - closest.z) * dz > 0 ? -1 : 1
      const sign = kind === 'guidepost' || kind === 'access'
      const yaw =
        closest && sign ? g.route.frame(m).yaw + facing * 0.34 : Math.atan2(facing * dx, facing * dz)
      const utility =
        sign || kind === 'water_tap' || kind === 'pump' || kind === 'fountain' || kind === 'toilet'
      if (
        closest &&
        (crossing(m) || m < 37 || (!utility && g.route.stations.some((st) => Math.abs(st.at - m) < 6.3)))
      )
        continue
      if (distance < 12 && closest && (closest.span || g.route.link(m).structure === 2)) continue
      const p = local(x, z)
      if (distance < w + 1.35) {
        // A crossing node often lies ON the way. Keep the lane clear.
        if (!closest || (!utility && !['bollard', 'signal', 'lamp'].includes(kind))) continue
        const space = utility ? (facing === 1 && g.route.link(m).segregated ? 3.6 : 1.79) : 0.7
        p.copy(g.route.frame(m).offset(-facing * (w + space), utility ? -0.26 : -0.047)).sub(base)
      } else if (closest && distance < w + 4) {
        if (g.route.link(m).segregated && facing === 1 && distance < w + 2.6) continue
        p.y = closest.y - base.y - 0.23
      }
      if (['picnic_table', 'shelter', 'rack', 'bench', 'tree'].includes(kind) && distance < w + 2.7) continue
      // Test every drawn road, including connected arms. Leave the original
      // reference pin in the audit tile, only adjust the physical prop.
      if (kind !== 'railcross' && kind !== 'tower') {
        const radius =
          kind === 'shelter'
            ? 2.18
            : kind === 'rack'
              ? 1.53
              : kind === 'picnic_table' || kind === 'bench'
                ? 1.18
                : utility
                  ? 0.81
                  : 0.22
        if (
          g.reserved(p.x + base.x, p.z + base.z, radius + 1.86) ||
          g.connections.occupies(p.x + base.x, p.z + base.z, radius) ||
          g.buildings.near(p.x + base.x, p.z + base.z, kind === 'tree' ? 2.65 : radius)
        ) {
          if (!utility || !closest) continue
          let placed = false
          const nearRoad = distance < w + 4
          for (const shift of [1.35, -1.35, 2.6, -2.6, 3.94, -3.94, 5.4, -5.4, 6.8, -6.8]) {
            const at = m + shift
            if (nearRoad && g.route.link(at).structure) continue
            const space = facing === 1 && g.route.link(at).segregated ? 3.6 : 1.92
            const candidate = nearRoad
              ? g.route.frame(at).offset(-facing * (g.route.half(at) + space), -0.26)
              : v(x + dx * shift, 0, z + dz * shift)
            const u = candidate.x,
              a = candidate.z
            if (
              g.reserved(u, a, radius + 1.86) ||
              g.connections.occupies(u, a, radius) ||
              g.buildings.near(u, a, Math.min(4.5, radius))
            )
              continue
            if (!nearRoad) {
              const site = g.point(u, a)
              if (site.bank < 0.3 || site.distance < w + 1.65 || site.cover === Cover.Building) continue
              candidate.y = g.onMesh(u, a) - 0.09
            }
            p.copy(candidate).sub(base)
            placed = true
            break
          }
          if (!placed) continue
        }
      }
      const q = (u: number, h = 0, d = 0) => v(u, h, d).applyAxisAngle(up, yaw).add(p)
      if (kind === 'tower') {
        const node = power.support(x, z)
        pylon(batch, local(x, z), dist < 268, power.orientation(x, z), g, node?.lift, node?.cables)
        continue
      }
      if (sign)
        furnitureSign(
          batch,
          q,
          yaw,
          kind === 'access'
            ? '한강공원 / ' + label?.replace(/^\S+\s+/, '').replace(/\s*\(.*/, '')
            : (label ?? ''),
          dist < (high ? 128 : 92),
        )
      else if (kind === 'picnic_table') picnicTable(batch, q, yaw)
      else if (kind === 'water_tap') tap(batch, q, yaw, dist < 93)
      else if (kind === 'lamp') {
        if (g.hasLamp(x, p.y + base.y, z, 5)) continue
        batch.model('city-street-lamp2', p, 6.37, yaw, 0xcbd4d6, true)
      } else if (kind === 'signal') {
        batch.bar(galvanized, p, q(0, 3.27), 0.088)
        batch.box(signalGlass, q(0, 2.84, 0.16), 0.43, 1.16, 0.28, yaw)
        for (const i of [-1, 0, 1]) {
          const y = 2.84 + i * 0.33
          batch.bar(i === 1 ? 0xc03619 : 0x192827, q(0, y, 0.31), q(0, y, 0.323), 0.118)
          batch.box(0x1c2524, q(0, y + 0.127, 0.405), 0.298, 0.041, 0.245, yaw)
        }
      } else if (kind === 'bollard') {
        batch.bar(0x3e5356, p, q(0, 0.94), 0.086)
        for (const y of [0.63, 0.81]) batch.bar(0xf3cd56, q(0, y), q(0, y + 0.06), 0.087)
      } else if (kind === 'bench' || kind === 'shelter') {
        batch.box(
          surfaces.slab,
          q(0, 0.048),
          kind === 'shelter' ? 3.96 : 2.33,
          0.219,
          kind === 'shelter' ? 2.51 : 1.19,
          yaw,
        )
        batch.model('park-bench1', q(0, 0.147), 0.89, yaw, 0xdad7cc, true)
        batch.shadow(q(0, 0.154), 1.94, 0.59, yaw, 0.5, 0.33)
        if (kind === 'shelter') {
          for (const s of [-1, 1])
            for (const r of [-1, 1])
              batch.bar(galvanized, q(s * 1.63, 0, r), q(s * 1.63, 2.63, r), 0.122, true)
          batch.box(0x5b696b, q(0, 2.62), 4.27, 0.164, 2.84, yaw)
          batch.box(surfaces.timber, q(0, 2.533), 4.03, 0.059, 2.64, yaw)
          for (let i = -4; i <= 4; i++) batch.box(0x6e797b, q(i * 0.453, 2.719), 0.04, 0.038, 2.81, yaw)
        }
      } else if (kind === 'tree')
        batch.model(
          'plane-tree2',
          p,
          7.3 + random(Math.round(119 * x + z))() * 5.21,
          yaw,
          0xd2dbbd,
          dist < 113,
        )
      else if (kind === 'rack') {
        for (let i = -2; i <= 2; i++) {
          const a = i * 0.64
          batch.bar(aluminium, q(a, 0.71, -0.38), q(a, 0.71, 0.38), 0.038)
          for (const sign of [-1, 1])
            batch.bar(aluminium, q(a, -0.12, sign * 0.38), q(a, 0.71, sign * 0.38), 0.038)
        }
        if (dist < 100) batch.model('road-bicycle2', q(-0.17, 0.09), 1.08, yaw + 1.4)
      } else if (titles[kind]) {
        batch.bar(galvanized, p, q(0, 2.57), 0.053)
        batch.box(aluminium, q(0, 2.28, 0.08), 0.562, 0.562, 0.057, yaw)
        piece(batch.root, new T.PlaneGeometry(0.55, 0.55), plaque(kind), q(0, 2.28, 0.11)).rotation.y = yaw
        if (dist < 54)
          for (const h of [2.13, 2.45]) batch.box(galvanized, q(0, h, 0.021), 0.27, 0.052, 0.069, yaw)
        if (kind === 'pump') {
          batch.box(surfaces.concrete, q(-0.48, 0, 0.09), 0.77, 0.31, 0.81, yaw)
          batch.bar(galvanized, q(-0.48, 0.07, 0.11), q(-0.48, 1.36, 0.11), 0.112)
          batch.bar(0xc74d2b, q(-0.48, 0.83, 0.11), q(-0.48, 1.46, 0.11), 0.117)
          batch.bar(aluminium, q(-0.7, 1.37, 0.116), q(-0.26, 1.37, 0.116), 0.037)
          let a = q(-0.48, 1.2, 0.19)
          for (let i = 1; i <= 10; i++) {
            const t = i * 0.1
            const b = q(
              -0.48 + 0.31 * t,
              1.2 - 0.17 * t - 0.74 * Math.sin(t * Math.PI),
              0.25 + 0.08 * Math.sin(t * 6),
            )
            batch.bar(0x26343b, a, b, 0.014)
            a = b
          }
        }
        if (kind === 'fountain') {
          batch.box(surfaces.concrete, q(0.55, 0.02, 0.1), 1.03, 0.27, 1.11, yaw)
          batch.bar(aluminium, q(0.55, 1.14, -0.17), q(0.55, 1.31, -0.17), 0.022)
          batch.bar(aluminium, q(0.55, 1.31, -0.17), q(0.55, 1.31, 0), 0.022)
          batch.box(aluminium, q(0.55, 0.49), 0.35, 1.16, 0.47, yaw, true)
          batch.bar(0x8d938e, q(0.55, 1.01), q(0.55, 1.17), 0.284)
        }
      } else if (kind === 'railcross') {
        batch.bar(0x494641, p, q(0, 3.14), 0.078)
        for (const s of [-1, 1])
          batch.beam(0xc9a128, q(-0.507, 2.71 - s * 0.37), q(0.507, 2.71 + s * 0.37), 0.12, 0.153)
      }
    }
    for (const [line, kind] of tile.boundaries) {
      if (kind === 'wire') continue
      const key = kind + line.slice(0, 4).join(',') + ',' + line.length
      if (network.has(key)) continue
      network.add(key)
      for (let i = 2; i < line.length; i += 2) {
        if (++count % 14 === 0) yield
        const a = local(line[i - 2] * 0.5, line[i - 1] * 0.5),
          b = local(line[i] * 0.5, line[i + 1] * 0.5)
        const length = a.distanceTo(b)
        if (length < 0.15 || Math.min(a.length(), b.length()) > length + 270) continue
        const n = Math.ceil(length / (kind === 'tree_row' ? 7 : 3.16))
        const point = (k: number) => {
          const p = a.clone().lerp(b, k / n)
          p.y = g.height(p.x + base.x, p.z + base.z) - base.y - 0.18
          return p
        }
        let p = point(0)
        for (let k = 1; k <= n; k++) {
          const r = point(k),
            c = p.clone().lerp(r, 0.5)
          const near = g.near(c.x + base.x, c.z + base.z)
          if (
            c.length() > 263 ||
            g.connections.occupies(c.x + base.x, c.z + base.z, 0.43) ||
            (near.closest && near.distance < g.route.half(near.closest.station) + 2.12)
          ) {
            p = r
            continue
          }
          const left = (h: number) => p.clone().add(v(0, h)),
            right = (h: number) => r.clone().add(v(0, h))
          if (kind === 'tree_row') {
            const tx = p.x + base.x,
              tz = p.z + base.z
            if (!g.planted.near(tx, tz, 4.7) && !g.buildings.near(tx, tz, 2.8))
              batch.model('aspen2', p, 8.6 + Math.sin(k * i), k * 2.12, 0xc9d4b6, c.length() < 90)
          } else if (kind === 'hedge') {
            batch.model('hazel-shrub2', p, 1.52, k, 0xb2bd8d, false, 1.4)
          } else if (kind.endsWith('wall')) {
            batch.beam(surfaces.formwork, left(1.01), right(1.01), 0.36, 2.57)
            batch.beam(0xb9b7a7, left(2.31), right(2.31), 0.47, 0.07)
          } else if (kind === 'guard_rail') {
            batch.bar(galvanized, left(-0.4), left(0.97), 0.085)
            batch.beam(galvanized, left(0.83), right(0.83), 0.111, 0.299)
            for (const y of [0.69, 0.93]) batch.beam(aluminium, left(y), right(y), 0.13, 0.055)
          } else {
            batch.bar(galvanized, left(-0.52), left(1.23), 0.052, true)
            for (const y of [0.41, 0.78, 1.2])
              batch.beam(galvanized, left(y), right(y), 0.05, y > 1 ? 0.074 : 0.028)
          }
          p = r
        }
      }
    }
  }
}
