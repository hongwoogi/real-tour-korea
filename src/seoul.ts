import * as T from 'three'
import type { OrientedSite, SeoulSites, SiteOutline } from './route'
import { lerp } from './route'
import { Batch, piece, surface, v } from './geometry'
import type { Ground } from './terrain'
import { solid, surfaces } from './assets'

const terracotta = solid(0xb33e2c, 0.36, 0.42)
const copper = solid(0x65998f, 0.57, 0.48)
const stone = solid(0xb6aba2, 0.85, 0.04)
const trim = solid(0x835a2f, 0.43, 0.59)
const mullion = solid(0xb6c7ce, 0.34, 0.56)
const laminate = solid(0x436272, 0.22, 0.42)
const sections = new T.CylinderGeometry(1, 1, 1, 8)
const up = v(0, 1)
function local(o: T.Vector3, a: number) {
  return (x: number, y: number, z: number) => v(x, y, z).applyAxisAngle(up, a).add(o)
}
function walls(root: T.Group, o: T.Vector3, site: SiteOutline, from: number, to: number, mat: T.Material) {
  const p = site.outline,
    points: number[] = [],
    uv: number[] = [],
    triangles: number[] = []
  const plan: T.Vector2[] = []
  for (let i = 0; i < p.length; i += 2) plan.push(new T.Vector2(p[i] * 0.1 - site.x, p[i + 1] * 0.1 - site.z))
  if (!T.ShapeUtils.isClockWise(plan)) plan.reverse()
  for (let j = 0; j < plan.length; j++) {
    const a = plan[j],
      b = plan[(j + 1) % plan.length],
      k = points.length / 3,
      d = a.distanceTo(b)
    for (const y of [from, to]) for (const q of [a, b]) points.push(o.x + q.x, o.y + y, o.z + q.y)
    const cols = Math.max(1, Math.round(d / 1.56)),
      rows = Math.max(1, Math.round((to - from) / 4.1))
    uv.push(0, 0, cols / 16, 0, 0, rows / 16, cols / 16, rows / 16)
    triangles.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
  const k = points.length / 3
  for (const q of plan) {
    points.push(o.x + q.x, o.y + to, o.z + q.y)
    uv.push(q.x / 6, q.y / 6)
  }
  for (const [a, b, c] of T.ShapeUtils.triangulateShape(plan, [])) triangles.push(k + a, k + c, k + b)
  const mesh = surface(root, points, uv, triangles, mat)
  mesh.name = 'footprint:' + site.id
  mesh.castShadow = true
}

// The two 120 m side pieces meet the main shaft above the flared base.
// The horizontal footprint, the roof machinery and their headings come
// from independent map outlines. Curvature between them is estimated.
function sixtyThree(root: T.Group, b: Batch, site: SeoulSites['gold'], o: T.Vector3, glass: T.Material) {
  const { body, crown, sides } = site
  const point = local(o, body.angle),
    a = body.width / 2,
    d = body.depth / 2
  const reach = (y: number, i: number) =>
    d + sides[i].depth * Math.pow(Math.max(0, 1 - y / sides[i].height), 2.36)
  const pts: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  const floors = 60
  for (let side = 0; side < 4; side++) {
    for (let i = 0; i <= floors; i++) {
      const y = (body.height * i) / floors
      const front = reach(y, 1),
        back = reach(y, 0)
      const corners = [
        [-a, front],
        [a, front],
        [a, -back],
        [-a, -back],
        [-a, front],
      ]
      const span = side % 2 === 0 ? 40 : 18
      const k = pts.length / 3
      for (const j of [side, side + 1]) {
        const [x, z] = corners[j]
        pts.push(...point(x, y, z).toArray())
        uv.push(j === side ? 0 : span / 16, i / 16)
      }
      if (i < floors) faces.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
    }
  }
  const wall = surface(root, pts, uv, faces, glass)
  wall.castShadow = true
  wall.name = 'footprint:' + body.id
  // Glazing rails, recessed service bands and one continuous corner bead.
  for (const side of [-1, 1]) {
    const index = side === 1 ? 1 : 0
    for (let i = 0; i <= floors; i++) {
      const y = (body.height * i) / floors,
        z = side * reach(y, index)
      b.box(trim, point(0, y, z), body.width + 0.12, 0.116, 0.22, body.angle)
      b.box(
        trim,
        point(side * a, y, (reach(y, 1) - reach(y, 0)) * 0.5),
        0.205,
        0.12,
        reach(y, 0) + reach(y, 1),
        body.angle,
      )
      if ([13, 31, 49, 59].includes(i)) {
        b.box(0x644626, point(0, y - 0.28, z), body.width + 0.22, 0.57, 0.25, body.angle, true)
      }
    }
    for (let col = -20; col <= 20; col += 2) {
      const x = (col * a) / 20
      for (let j = 0; j < 7; j++) {
        const h = j * 20,
          end = j === 6 ? body.height : h + 20
        b.beam(
          trim,
          point(x, h, side * (reach(h, index) + 0.02)),
          point(x, end, side * (reach(end, index) + 0.02)),
          Math.abs(col) === 20 ? 0.42 : 0.078,
          0.091,
        )
      }
    }
  }
  b.box(0x827054, point(0, body.height, 0), body.width + 0.15, 0.68, body.depth + 0.14, body.angle, true)
  const crownAt = o.clone().add(v(crown.x - body.x, 0, crown.z - body.z))
  walls(root, crownAt, crown, body.height, crown.height, stone)
  b.box(0x665343, point(0, 2.35, 0), body.width, 13, body.depth + 16.64, body.angle)
}

// The footprint of each floor section is ray-sampled offline around the same
// vertical axis. Keep the two independent mapped tips and interpolate between
// sections. Floor heights, glazing, ribs and transition curves are illustrative.
function lotteTower(root: T.Group, b: Batch, site: SeoulSites['lotte'], o: T.Vector3, glass: T.Material) {
  const { rings, crown } = site,
    n = rings[0][2].length
  const axis = Math.atan2(crown[1].z - crown[0].z, crown[1].x - crown[0].x)
  const profile = (i: number, floor: number) => {
    const segment = Math.max(
      1,
      rings.findIndex(([, f]) => f >= floor),
    )
    const [, f0, r0] = rings[segment - 1],
      [, f1, r1] = rings[segment]
    return lerp(r0[i], r1[i], (floor - f0) / (f1 - f0)) * 0.01
  }
  const pts: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  const point = (i: number, h: number) => {
    const angle = (2 * Math.PI * i) / n
    const f = Math.min(120, h / 4.116)
    const t = Math.max(0, (h - 486) / (site.height - 486))
    const lobe = Math.cos(angle - axis)
    const notch = Math.pow(1 - Math.abs(lobe), 4)
    const y = h - 43 * t ** 3 * notch
    // Suppress steps from min_level quantisation in the exterior curtain.
    let r = 0
    for (const j of [-6, -3, 0, 3, 6]) r += profile(i % n, Math.max(0, Math.min(120, f + j))) * 0.2
    r *= 1 - 0.13 * t - 0.26 * t * t * notch
    return v(Math.cos(angle) * r, y, Math.sin(angle) * r).add(o)
  }
  const rows = 64
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= n; i++) {
      const h = (site.height * j) / rows,
        k = pts.length / 3,
        p = point(i, h)
      pts.push(...p.toArray())
      uv.push((i / n) * 8, (p.y - o.y) / 66)
      if (j === rows || i === n) continue
      faces.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2)
      if (i % 3 === 0 && j % 4 === 0) {
        const q = point(i, (site.height * (j + 4)) / rows)
        b.bar(mullion, p, q, 0.43, true)
      }
      if (j === rows - 1) b.bar(mullion, point(i, site.height), point(i + 1, site.height), 0.84, true)
    }
  const shell = surface(root, pts, uv, faces, glass)
  shell.name = 'footprint:' + site.id
  shell.castShadow = true
}
function assemblyHall(root: T.Group, b: Batch, site: SeoulSites['assembly'], o: T.Vector3) {
  const { base, main, dome, columns, roof } = site
  const at = (q: OrientedSite, y: number) => v(q.x - main.x, y, q.z - main.z).add(o)
  walls(root, at(base, 0), base, -3.8, base.height, stone)
  const level = base.height
  b.box(
    laminate,
    at(main, (level + main.height) / 2),
    main.width,
    main.height - level,
    main.depth,
    main.angle,
  )
  const point = local(o, main.angle)
  for (let j = 1; j <= 7; j++) {
    b.box(stone, at(main, level + j * 4.5), main.width + 0.53, 0.82, main.depth + 0.53, main.angle)
  }
  for (const side of [-1, 1]) {
    for (let k = -20; k <= 20; k++)
      b.box(stone, point(k * 3.32, 21, (side * main.depth) / 2), 0.66, 32, 0.98, main.angle)
    for (let k = -14; k <= 14; k++)
      b.box(stone, point((side * main.width) / 2, 21, k * 3.32), 0.98, 32, 0.66, main.angle)
  }
  // The colonnade consists of 24 individually mapped octagonal pillars.
  const arcade = new T.InstancedMesh(sections, stone, columns.length)
  arcade.name = 'assembly-columns'
  for (const [i, q] of columns.entries()) {
    const height = 32.5
    const pose = new T.Matrix4().makeRotationY(q.angle + Math.PI / 8)
    pose.scale(v(q.width * 0.54, height, q.depth * 0.54)).setPosition(at(q, level + height / 2))
    arcade.setMatrixAt(i, pose)
    b.box(0xc5bfb4, at(q, level + 0.48), q.width + 0.28, 0.96, q.depth + 0.28, q.angle)
  }
  arcade.castShadow = arcade.receiveShadow = true
  root.add(arcade)
  b.box(stone, at(roof, 40.22), roof.width, 5.56, roof.depth, roof.angle)
  for (const h of [37.8, 41.5, 42.85])
    b.box(0x887f71, at(roof, h), roof.width + 0.83, 0.37, roof.depth + 0.83, roof.angle)
  b.box(surfaces.formwork, at(roof, 42.86), roof.width - 2, 0.48, roof.depth - 2, roof.angle)
  const centre = at(dome, roof.height),
    height = dome.height - roof.height
  const cap = piece(root, new T.SphereGeometry(1, 64, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), copper, centre)
  cap.scale.set(32, height, 32)
  cap.name = 'footprint:' + dome.id
  const vtx = (k: number, j: number) => {
    const angle = (k * Math.PI) / 16,
      t = (j * Math.PI) / 20
    return v(
      32.06 * Math.cos(t) * Math.cos(angle),
      height * Math.sin(t),
      32.06 * Math.cos(t) * Math.sin(angle),
    ).add(centre)
  }
  for (let k = 0; k < 32; k++)
    for (let j = 0; j < 10; j++) b.bar(0x4e726b, vtx(k, j), vtx(k, j + 1), 0.24, true)
  b.bar(0xb0a592, at(dome, dome.height - 0.25), at(dome, dome.height + 4.2), 0.23)
}
function businessTower(
  root: T.Group,
  b: Batch,
  site: SiteOutline,
  o: T.Vector3,
  glass: T.Material,
  parc: boolean,
) {
  const { angle, height: h, width: w, depth: d } = site
  walls(root, o, site, -3, h, glass)
  const point = local(o, angle)
  b.box(0x747d81, point(0, h - 0.21, 0), w - 4, 0.53, d - 4, angle)
  if (!parc) return
  for (const s of [-1, 1])
    for (const t of [-1, 1]) {
      b.box(terracotta, point(s * w * 0.487, h / 2, t * d * 0.49), 3.12, h + 2.2, 3.12, angle)
      b.box(terracotta, point(s * w * 0.49, h / 2, t * d * 0.376), 1.52, h + 2.2, 2.17, angle)
    }
  for (const y of [h - 3, h - 38, h * 0.58, h * 0.3]) {
    b.box(terracotta, point(0, y, 0), w + 2.2, 2.25, d + 2.2, angle)
    for (const s of [-1, 1])
      for (const t of [-1, 1]) {
        b.bar(
          terracotta,
          point(s * w * 0.51, y - 11.8, t * d * 0.389),
          point(s * w * 0.51, y, t * (d * 0.389 - 10.1)),
          1.8,
          true,
        )
        b.bar(
          terracotta,
          point(s * w * 0.484, y - 11.8, t * d * 0.51),
          point(s * (w * 0.484 - 10.1), y, t * d * 0.51),
          1.8,
          true,
        )
      }
  }
}
export function seoul(root: T.Group, b: Batch, g: Ground, gold: T.Material, glass: T.Material) {
  const sites = g.route.context.seoul,
    base = root.position
  const floor = ({ x, z }: { x: number; z: number }) => v(x, g.onMesh(x, z) - 0.25, z).sub(base)
  const near = ({ x, z }: { x: number; z: number }) => Math.hypot(base.x - x, base.z - z) < 2210
  if (near(sites.gold.body)) sixtyThree(root, b, sites.gold, floor(sites.gold.body), gold)
  if (near(sites.lotte)) lotteTower(root, b, sites.lotte, floor(sites.lotte), glass)
  if (near(sites.assembly.main)) assemblyHall(root, b, sites.assembly, floor(sites.assembly.main))
  for (const [i, site] of sites.offices.entries())
    if (near(site)) businessTower(root, b, site, floor(site), glass, i < 2)
}
