import { terminalPark } from './ponds'
import { wallFootings } from './footings'
import { courtLayout } from './courts'
import * as T from 'three'
import { type GroundArea } from './atlas'
import { hasPoint, isFarm } from './plots'
import { drape } from './drape'
import { groundFinish, treatment } from './ground-finish'
import { Batch, surface, v } from './geometry'
import { parkedModel, parkingLimit } from './vehicles'
import { random } from './route'
import type { Ground } from './terrain'
import { compact } from './budget'

// Rotated rectangle axes use x east and z south, unlike Three's yaw.
function frame(area: GroundArea, rotate = false) {
  const [, , , , x, z, hx, hz, bearing, size] = area[6]
  const half = rotate ? hz : hx,
    depth = rotate ? hx : hz,
    angle = bearing + (rotate ? Math.PI * 0.5 : 0)
  const c = Math.cos(angle),
    s = Math.sin(angle)
  return {
    x,
    z,
    half,
    depth,
    c,
    s,
    size,
    at: (u: number, w: number) => v(x + c * u - s * w, 0, z + s * u + c * w),
    yaw: -angle,
  }
}
type Site = ReturnType<typeof frame>

function clear(ground: Ground, p: T.Vector3, r: number) {
  const { x, z } = p
  const q = ground.near(x, z)
  if (q.closest && q.distance < ground.route.half(q.closest.station) + r + 2.35) return false
  if (
    ground.reserved(x, z, r + 2.1) ||
    ground.connections.occupies(x, z, r + 0.2) ||
    ground.buildings.near(x, z, r)
  )
    return false
  return ground.point(x, z).bank > 1.58
}

// Start from the same origin and bay spacing as the shader. Check all four
// tyre locations so cars don't straddle an island, shoulder, or drop-off.
function park(
  area: GroundArea,
  site: Site,
  base: T.Vector3,
  b: Batch,
  g: Ground,
  placed: number,
  max: number,
) {
  const limit = max - placed
  let n = 0
  const { half, depth, at, c, s } = site
  if (!limit || half < 6 || depth < 4) return 0
  const candidates: { u: number; w: number; d: number; key: number; flip: number }[] = []
  // Spend the budget across a whole lot. Picking the nearest bays only
  // emptied the far side and made rows jump when the origin moved.
  const density = Math.min(0.364, (17 * max) / Math.max(site.size, 1))
  const rng = random(area[0])
  for (let row = 0; row * 16 + 5.48 < 2 * depth; row++)
    for (let k = 0; k < 2; k++) {
      const w = 0.48 + row * 16 + (k ? 7.5 : 2.5) - depth
      if (Math.abs(w) > depth - 2.44) continue
      for (let j = 0; j * 2.55 + 3.1 < half * 2; j++) {
        if (rng() > density) continue
        const u = 0.51 + 2.55 * (j + 0.5) - half + (rng() - 0.5) * 0.13
        const key = area[0] + Math.imul(j, 617) + Math.imul(row, 7505) + k * 2296
        const p = at(u, w)
        const d = (p.x - base.x) ** 2 + (p.z - base.z) ** 2
        if (d < 255 ** 2) candidates.push({ u, w, d, key, flip: (rng() < 0.13 ? -1 : 1) * (k ? -1 : 1) })
      }
    }
  candidates.sort((a, b) => a.d - b.d)
  const axis = new T.Matrix4()
  outer: for (const { u, w, key, flip } of candidates) {
    if (n >= limit) break
    const p = at(u, w)
    const van = (key & 15) < 2
    if (!hasPoint(area, p.x, p.z) || !clear(g, p, 2.6)) continue
    for (const dx of [-1.04, 1.04])
      for (const dz of van ? [-2.48, 2.48] : [-2.24, 2.24]) {
        const corner = at(u + dx, w + dz)
        if (!hasPoint(area, corner.x, corner.z) || g.buildings.near(corner.x, corner.z, 0.25)) continue outer
      }
    const height = (a: number, b: number) => {
      const q = at(u + a, w + b)
      return g.onMesh(q.x, q.z)
    }
    const h = height(0, 0)
    const grade = (height(0, 1.46) - height(0, -1.46)) / 2.92
    const cross = (height(0.84, 0) - height(-0.84, 0)) / 1.68
    if (Math.abs(grade) > 0.081 || Math.abs(cross) > 0.069) continue
    for (const dx of [-0.84, 0.84])
      for (const dz of [-1.46, 1.46]) {
        if (Math.abs(height(dx, dz) - h - grade * dz - cross * dx) > 0.067) continue outer
      }
    const asset = parkedModel(van, key)
    if (!asset) continue
    p.y = h + 0.032
    p.sub(base)
    const a = v(c, cross, s).normalize().multiplyScalar(flip)
    const f = v(-s, grade, c).normalize().multiplyScalar(flip)
    const up = f.clone().cross(a).normalize()
    f.crossVectors(a, up)
    b.lodMatrix(
      asset.geometry,
      asset.proxy,
      asset.material,
      axis.clone().makeBasis(a, up, f).setPosition(p),
      asset.color,
      max === parkingLimit ? 54 : 34,
      compact ? 170 : 240,
    )
    b.shadow(p, 1.96, 4.44, site.yaw, 0.54, 0.43)
    n++
  }
  return n
}

// A shallow sag and an anti-aliased weave keep the net readable at arm's
// length without drawing hundreds of individual cords on a phone.
const meshNet = new T.PlaneGeometry(1, 1, 12, 1)
const pos = meshNet.getAttribute('position')
for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) - 0.063 * (1 - 4 * pos.getX(i) ** 2))
const netting = new T.MeshStandardMaterial({
  color: 0x36423f,
  roughness: 0.83,
  side: T.DoubleSide,
  transparent: true,
  depthWrite: false,
})
netting.forceSinglePass = true
netting.userData.variant = 'sport-net'
netting.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'varying vec2 weave;\n' +
    shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
    #include <uv_vertex>
    weave=uv*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz))/.046;`,
    )
  shader.fragmentShader =
    'varying vec2 weave;\n' +
    shader.fragmentShader.replace(
      '#include <color_fragment>',
      `
    #include <color_fragment>
    vec2 grain=max(fwidth(weave),vec2(.004));
    vec2 cell=abs(fract(weave+.5)-.5);
    vec2 thread=1.-smoothstep(vec2(.017),vec2(.043)+.43*grain,cell);
    thread=mix(thread,vec2(.122),smoothstep(.07,.85,grain));
    diffuseColor.a=1.-(1.-thread.x)*(1.-thread.y);`,
    )
}
const hoop = new T.TorusGeometry(0.226, 0.014, 5, 23).rotateX(Math.PI * 0.5)
const rim = new T.MeshStandardMaterial({ color: 0xba4c23, roughness: 0.46 })
const netColor = new T.Color()

function sports(kind: number, site: Site, area: GroundArea, base: T.Vector3, b: Batch, ground: Ground) {
  const { half, depth, at, yaw, x, z, size } = site
  if (Math.hypot(x - base.x, z - base.z) > 235 || size < half * depth * 3.35) return
  const p = (u: number, w: number, h: number) => {
    const pt = at(u, w)
    pt.y = ground.onMesh(pt.x, pt.z) + h
    return pt.sub(base)
  }
  const safe = (u: number, w: number) => {
    const q = at(u, w)
    return hasPoint(area, q.x, q.z) && clear(ground, q, 0.75)
  }
  const white = 0xe2e3de
  if ((kind === 4 || kind === 14) && half >= 14 && depth >= 8) {
    const r = 3.66 * Math.min(1, half / 40, depth / 26)
    for (const a of [-1, 1]) {
      const end = a * Math.min(half * 0.968, 52.5)
      if (!safe(end, r) || !safe(end, -r) || !safe(end, 0)) continue
      const y = r * 0.666
      for (const side of [-1, 1]) {
        b.bar(white, p(end, r * side, -0.08), p(end, r * side, y), 0.065)
        b.bar(0x929a93, p(end, r * side, y), p(end + a * 1.38, r * side, 0.035), 0.035)
      }
      b.bar(white, p(end, -r, y), p(end, r, y), 0.073)
      for (let k = -6; k <= 6; k++) {
        const w = (k * r) / 6.2
        b.bar(0xd5d9d1, p(end, w, y), p(end + a * 1.29, w, 0.01), 0.015)
      }
    }
  }

  if (kind === 3 && half > 8 && depth > 4)
    for (const a of [-1, 1]) {
      const u = a * Math.min(half * 0.9, 14)
      if (!safe(u, 0) || !safe(u - 1.57 * a, 0)) continue
      b.bar(0x536469, p(u, 0, -0.09), p(u, 0, 3.22), 0.105, true)
      b.bar(0x536469, p(u, 0, 3.18), p(u - 1.22 * a, 0, 3.33), 0.085, true)
      b.box(white, p(u - 1.22 * a, 0, 3.47), 0.072, 1.03, 1.83, yaw)
      b.box(0x9a3621, p(u - 1.265 * a, 0, 3.23), 0.03, 0.45, 0.63, yaw)
      b.box(white, p(u - 1.287 * a, 0, 3.23), 0.024, 0.366, 0.546, yaw)
      const r = p(u - 1.57 * a, 0, 3.05)
      b.modelMatrix(hoop, rim, new T.Matrix4().setPosition(r), netColor, 86)
      b.box(0xb34125, p(u - 1.35 * a, 0, 3.05), 0.16, 0.04, 0.084, yaw)
      for (let i = 0; i < 9; i++) {
        const a = (i * 2 * Math.PI) / 9
        b.bar(
          0xdce1d9,
          r.clone().add(v(Math.cos(a) * 0.226, 0, Math.sin(a) * 0.226)),
          r.clone().add(v(Math.cos(a + 0.42) * 0.14, -0.35, Math.sin(a + 0.42) * 0.14)),
          0.011,
        )
      }
    }
  if ((kind === 2 || (kind >= 16 && kind <= 18) || kind === 20) && half > 5 && depth > 2.4) {
    const tennis = kind === 2 || kind === 20
    const w = Math.min(tennis ? 6.37 : kind === 16 ? 3.25 : kind === 17 ? 5.02 : 3.87, depth * 0.94)
    const h = tennis ? 1.063 : kind === 16 ? 1.554 : kind === 17 ? 2.41 : 1.05
    const length = tennis ? h - 0.12 : kind === 16 ? 0.716 : kind === 17 ? 0.925 : 0.91
    if (!safe(0, w) || !safe(0, -w) || !safe(0, 0)) return
    const left = p(0, -w, h),
      right = p(0, w, h)
    if (Math.abs(right.y - left.y) > 0.58) return
    for (const side of [-1, 1]) b.bar(0x4a574d, p(0, w * side, -0.03), p(0, w * side, h + 0.026), 0.045)
    const edge = right.clone().sub(left)
    const across = edge.clone().normalize(),
      up = v(0, 1, 0)
    const matrix = new T.Matrix4().makeBasis(edge, up.clone().multiplyScalar(length), across.cross(up))
    matrix.setPosition(
      left
        .clone()
        .lerp(right, 0.5)
        .add(v(0, -length * 0.5)),
    )
    b.modelMatrix(meshNet, netting, matrix, netColor, 128, false)
    let previous = left
    for (let j = 1; j <= 6; j++) {
      const t = j / 6
      const next = left
        .clone()
        .lerp(right, t)
        .add(v(0, -0.252 * t * (1 - t) * length))
      b.bar(white, previous, next, 0.026, true)
      previous = next
    }
  }
}

export function* outdoors(root: T.Group, batch: Batch, ground: Ground, high: boolean) {
  const base = root.position,
    ox = Math.round(base.x / 64) * 64,
    oz = Math.round(base.z / 64) * 64
  const fine = high && !compact
  const maxCars = fine ? parkingLimit : 64
  const radius = fine ? 336 : 248
  const distance = (area: GroundArea) => {
    const [a, b, c, d] = area[6]
    return Math.max(a - base.x, base.x - c, b - base.z, base.z - d, 0)
  }
  const plots = ground.plots.list.filter(
    (p) => p[1] !== 'pond' && !isFarm(p[1]) && p[6][9] < 115000 && distance(p) < radius + 32,
  )
  if (!plots.length && !ground.buildings.nearby.length) return
  plots.sort((a, b) => distance(a) - distance(b))
  const xyz: number[] = [],
    uv: number[] = [],
    ids: number[] = [],
    zone: number[] = []
  let cars = 0,
    n = 0,
    panels = 0,
    fixtures = 0
  for (const area of plots) {
    // The dirt rollers and banked turns have their own continuous mesh.
    if (area[0] === 1150654344 || area[0] === 855314298) continue
    // Guard the transient CPU arrays in a dense park district. Complete
    // each outline once it is started to avoid cutting off a nearby court.
    if (xyz.length / 3 > (fine ? 56000 : 26500)) break

    const layout =
      area[1] === 'pitch' ? courtLayout(area, plots) : { parent: false, rotate: false, nx: 1, nz: 1 }
    const { nx, nz, rotate, parent } = layout
    const site = frame(area, rotate)
    const { c, s, x, z } = site
    const half = site.half / nx,
      depth = site.depth / nz
    let kind = area[0] === terminalPark ? 24 : treatment(area)
    if (parent) kind = kind === 15 || kind === 4 ? 15 : 19
    const pier = area[1] === 'pier' || area[1] === 'breakwater'
    const deck = pier ? ground.point(x, z).level + 0.92 : -Infinity
    const layer = parent
      ? 0.009
      : kind === 6
        ? 0.008
        : kind === 1
          ? 0.012
          : area[1] === 'pitch'
            ? 0.034
            : 0.016
    if (kind === 1) cars += park(area, site, base, batch, ground, cars, maxCars)
    if (!parent && area[1] === 'pitch' && [2, 3, 4, 14, 16, 17, 18, 20].includes(kind)) {
      panels += nx * nz
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          if (fixtures >= (fine ? 25 : 10)) break
          const du = (2 * i + 1 - nx) * half,
            dv = (2 * j + 1 - nz) * depth
          const mid = site.at(du, dv)
          if (Math.hypot(mid.x - base.x, mid.z - base.z) > 196 || !hasPoint(area, mid.x, mid.z)) continue
          const court: Site = {
            ...site,
            half,
            depth,
            size: site.size / (nx * nz),
            x: mid.x,
            z: mid.z,
            at: (u, w) => site.at(u + du, w + dv),
          }
          sports(kind, court, area, base, batch, ground)
          fixtures++
        }
    }
    yield* drape(area, ox, oz, radius, (poly, reverse) => {
      const first = xyz.length / 3
      for (let i = 0; i < poly.length; i += 2) {
        const a = poly[i],
          b = poly[i + 1]
        const y = Math.max(deck, ground.onMesh(a, b) + layer)
        xyz.push(a - base.x, y - base.y, b - base.z)
        uv.push(
          (a - x) * c + (b - z) * s + (nx % 2 ? 0 : half),
          (b - z) * c - (a - x) * s + (nz % 2 ? 0 : depth),
        )
        zone.push(half, depth, kind)
        if (i >= 4) {
          const last = first + i / 2
          if (reverse) ids.push(first, last, last - 1)
          else ids.push(first, last - 1, last)
        }
      }
    })
    n++
    if (n % 4 === 0) yield
  }
  const start = xyz.length / 3
  yield* wallFootings(ground, ox, oz, fine, (poly, reverse, face) => {
    const first = xyz.length / 3
    for (let i = 0; i < poly.length; i += 2) {
      const a = poly[i],
        b = poly[i + 1]
      const dx = a - face.origin.x,
        dz = b - face.origin.y
      xyz.push(a - base.x, ground.onMesh(a, b) + 0.006 - base.y, b - base.z)
      uv.push(dx * face.dx + dz * face.dz, dx * face.nx + dz * face.nz)
      zone.push(face.length, face.width, face.kind)
      if (i >= 4) {
        const last = first + i / 2
        if (reverse) ids.push(first, last, last - 1)
        else ids.push(first, last - 1, last)
      }
    }
  })
  if (!ids.length) return
  const mesh = surface(root, xyz, uv, ids, groundFinish)
  mesh.name = '야외 구역'
  mesh.geometry.setAttribute('zone', new T.Float32BufferAttribute(zone, 3))
  mesh.userData.areas = n
  mesh.userData.footingVertices = xyz.length / 3 - start
  mesh.userData.cars = cars
  mesh.userData.courts = panels
}
