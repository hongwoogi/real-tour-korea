import { startArch as archAt } from './arches'
import { compact } from './budget'
import type { Ground } from './terrain'
import type { Station } from './route'
import * as T from 'three'
import { FontLoader } from 'three/addons/loaders/FontLoader.js'
import helvetiker from 'three/examples/fonts/helvetiker_regular.typeface.json'
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js'
import { Batch, piece, place, v } from './geometry'
import { solid, canvasTexture, surfaces } from './assets'
import { type Frame, Route, random } from './route'
import { footway } from './walkway'
import { CenterKit } from './center-kit'
import { gumiDeck } from './center-grades'
import { cabinet } from './certification'
import { forecourt } from './center-sites'

const trim = solid(0xb5b8ba, 0.31, 0.74),
  enamel = solid(0xdce6ef, 0.31, 0.34)
const lower = solid(0x607c97, 0.36, 0.39)
const font = new FontLoader().parse(helvetiker)
const signs = new Map<string, T.MeshStandardMaterial>()

function sign(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) {
  const cached = signs.get(key)
  if (cached) return cached
  const mat = new T.MeshStandardMaterial({
    map: canvasTexture(w, h, draw),
    roughness: 0.54,
    metalness: 0.16,
    alphaTest: 0.4,
    side: T.DoubleSide,
  })
  if (!key.startsWith('booth') && key !== 'zero') signs.set(key, mat)
  return mat
}
function board(parent: T.Group, p: T.Vector3, w: number, h: number, mat: T.Material, yaw = 0) {
  const face = piece(parent, new T.PlaneGeometry(w, h), mat, p)
  face.rotation.y = yaw
  face.castShadow = false
  return face
}
function text(
  ctx: CanvasRenderingContext2D,
  words: string,
  x: number,
  y: number,
  size: number,
  ink: string,
  weight = 720,
) {
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = weight + ' ' + size + 'px Pretendard, sans-serif'
  ctx.fillStyle = ink
  ctx.fillText(words, x, y)
}
function wheel(g: T.Group, b: Batch, x: number, y: number, label?: [string, string]) {
  const r = 0.256
  piece(g, new T.TorusGeometry(r, 0.016, 7, 36), trim, v(x, y, 0.02))
  if (!label) {
    for (let i = 0; i < 9; i++) {
      const a = (i * Math.PI) / 9,
        dx = Math.sin(a) * r,
        dy = Math.cos(a) * r
      b.bar(trim, v(x + dx, y + dy), v(x - dx, y - dy), 0.004)
    }
    b.bar(trim, v(x, y, -0.03), v(x, y, 0.03), 0.027)
  } else {
    const disk = piece(g, new T.CylinderGeometry(r - 0.012, r - 0.012, 0.05, 48), trim, v(x, y, 0.02))
    disk.rotation.x = Math.PI / 2
    const panel = sign(label[0], 256, 256, (c) => {
      c.beginPath()
      c.arc(128, 128, 124, 0, Math.PI * 2)
      const dark = label[0] === '부산'
      c.fillStyle = dark ? '#1f4997' : '#ede8cd'
      c.fill()
      const ink = dark ? '#faf7ed' : '#223041'
      text(c, label[0], 128, 90, 45, ink)
      text(c, label[1], 128, 157, 46, ink)
    })
    board(g, v(x, y, 0.048), 0.49, 0.49, panel)
  }
}
export { archAt }
function gateway(group: T.Group) {
  const b = new Batch(group),
    cx = 0,
    cy = 0.29
  // The two skins and the perforated panels follow the same circular section.
  const point = (angle: number, radius: number, z = 0) =>
    v(cx + Math.sin(angle) * radius, cy + Math.cos(angle) * radius, z)
  function arc(
    a: number,
    b: number,
    inner: number,
    outer: number,
    depth: number,
    material: T.Material,
    z = 0,
  ) {
    const s = new T.Shape()
    s.absarc(cx, cy, outer, Math.PI / 2 - a, Math.PI / 2 - b, true)
    s.absarc(cx, cy, inner, Math.PI / 2 - b, Math.PI / 2 - a, false)
    s.closePath()
    const extrude = new T.ExtrudeGeometry(s, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.006,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 40,
    })
    piece(group, extrude, material, v(0, 0, z - depth / 2))
  }
  const inner = 2.45,
    outer = 3.19
  arc(-1.65, 1.65, inner, inner + 0.12, 0.405, enamel)
  for (const r of [2.71, 2.851]) {
    for (let k = 0; k < 40; k++) {
      b.bar(trim, point(-0.88 + k * 0.044, r), point(-0.88 + (k + 1) * 0.044, r), 0.022)
    }
  }
  for (const s of [-1, 1]) {
    const segment = (a: number, c: number, mat: T.Material) =>
      arc(s < 0 ? -c : a, s < 0 ? -a : c, inner, outer, 0.414, mat)
    segment(1.215, 1.65, lower)
    segment(0.98, 1.215, enamel)
    segment(0.806, 0.98, solid(0x93aeca, 0.46, 0.37))
    segment(s === -1 ? 0.341 : 0.68, 0.806, enamel)
    arc(s < 0 ? -0.98 : 0.806, s < 0 ? -0.806 : 0.98, inner, inner + 0.05, 0.44, trim)
    for (let j = 0; j < 8; j++)
      for (let k = 0; k < 12; k++) {
        const p = point(s * (0.815 + j * 0.021), 2.555 + 0.053 * k, 0.213)
        b.bar(0x354a58, p, p.clone().add(v(0, 0, 0.006)), 0.012)
      }
    const mat = sign('small' + s, 512, 180, (c) => {
      text(c, s < 0 ? 'ara' : '서해갑문', 256, 98, s < 0 ? 137 : 88, '#f5fafc', 670)
    })
    board(group, point(s * 1.416, 2.821, 0.216), 0.58, 0.206, mat)
    b.box(trim, v(s * 2.806, 0.036, 0), 0.812, 0.087, 0.523)
    b.shadow(v(s * 2.806), 0.89, 0.72, 0, 0.76, 0.29)
    for (const a of [0.806, 0.98, 1.215, 1.553]) {
      for (const r of [2.51, 3.14]) {
        const p = point(s * (a + 0.013), r, 0.216)
        b.bar(0x5d6466, p, p.clone().add(v(0, 0, 0.003)), 0.011, false, true)
      }
    }
    for (const d of [-1, 1])
      b.bar(0x4b5052, v(s * 2.806 + d * 0.31, 0.06, 0.229), v(s * 2.806 + d * 0.31, 0.115, 0.229), 0.02)
  }
  // Place both inscriptions on the enamel panel, read from their own side.
  for (const [label, side] of [
    ['START', 1],
    ['FINISH', -1],
  ] as const) {
    for (const [i, ch] of Array.from(label).entries()) {
      const a = side === 1 ? -0.751 + i * 0.089 : -0.378 - i * 0.08
      const g = new TextGeometry(ch, {
        font,
        size: 0.249,
        depth: 0.036,
        bevelThickness: 0.004,
        bevelSize: 0.004,
        bevelSegments: 2,
      })
      g.center()
      piece(group, g, solid(0x425467, 0.32, 0.68), point(a, 2.823, side * 0.24)).rotation.set(
        0,
        side === 1 ? 0 : Math.PI,
        -a * side,
      )
    }
  }
  const letters = '국토종주자전거길'
  Array.from(letters).forEach((ch, i) => {
    const a = -0.288 + i * 0.081
    const face = board(
      group,
      point(a, 2.51, 0.209),
      0.087,
      0.087,
      sign('ch' + ch, 80, 80, (c) => text(c, ch, 40, 41, 67, '#203445')),
    )
    face.rotation.z = -a
  })
  for (const side of [-1, 1]) {
    const cycle = new T.Group()
    cycle.position.copy(point(side * 0.244, 2.864, 0.05))
    cycle.rotation.z = -side * 0.244
    group.add(cycle)
    const cb = new Batch(cycle)
    wheel(cycle, cb, -0.294, 0)
    wheel(cycle, cb, 0.294, 0, side === -1 ? ['서울', '21km'] : ['부산', '633km'])
    for (const [ax, ay, bx, by, r] of [
      [-0.29, 0, -0.12, 0.258, 0.022],
      [-0.12, 0.258, 0.18, 0.258, 0.022],
      [-0.14, 0.264, 0.03, 0.434, 0.048],
      [0.03, 0.434, 0.177, 0.273, 0.029],
      [0, 0.427, -0.228, 0.376, 0.061],
      [-0.228, 0.376, -0.035, 0.199, 0.046],
      [-0.035, 0.2, -0.168, 0.052, 0.039],
    ]) {
      cb.bar(trim, v(ax, ay, 0.06), v(bx, by, 0.06), r)
    }
    piece(cycle, new T.SphereGeometry(0.077, 16, 10), trim, v(0.091, 0.476, 0.065))
    cb.finish()
  }
  b.finish()
}

export function kiosk(root: T.Group, st: Station, route: Route, p: T.Vector3, yaw: number, ground?: Ground) {
  const g = new T.Group()
  g.name = 'booth:' + st.name
  g.rotation.y = yaw
  g.position.copy(p).sub(root.position)
  root.add(g)
  const k = new CenterKit(g, ground)
  cabinet(k, st, route)
  forecourt(k, st.stamp ?? 0)
  k.finish()
  return g
}

function lamp(b: Batch, f: Frame, base: T.Vector3, x: number) {
  const p = (xx: number, y: number, d = 0) => f.offset(x + xx, y, d).sub(base)
  b.bar(0xa97851, p(0, 0), p(0, 6.44), 0.081, false, true)
  b.bar(0x48515b, p(0, 0), p(0, 1.38), 0.089, false, true)
  b.bar(0x737371, p(0, 0), p(0, 0.18), 0.152)
  b.shadow(p(0, 0), 0.31, 0.31, f.yaw, 0.68, 0.17)
  b.bar(trim, p(0, 5.4), p(1.18, 5.81), 0.032)
  b.bar(trim, p(0, 6.12), p(-1.19, 6.12), 0.034)
  for (const s of [1, -1]) {
    const y = s > 0 ? 5.81 : 6.12
    b.box(0x505b61, p(1.21 * s, y), 0.605, 0.107, 0.254, f.yaw)
    b.box(0xe8f0ef, p(1.21 * s, y - 0.056), 0.562, 0.018, 0.209, f.yaw)
  }
}
export function plaza(parent: T.Group, route: Route) {
  const b = new Batch(parent),
    base = parent.position,
    r = random(2119)
  gateway(place(parent, route.frame(archAt)))
  const start = place(parent, route.frame(4.12))
  const plate = sign('zero', compact ? 1024 : 2048, compact ? 256 : 512, (c) => {
    if (compact) c.scale(0.5, 0.5)
    c.fillStyle = '#1e272c'
    c.fillRect(0, 0, 2048, 512)
    for (let i = 1; i <= 8; i++) {
      c.fillStyle = '#50575b'
      c.fillRect(i * 256, 0, 2, 512)
    }
    c.fillRect(0, 256, 2048, 3)
    for (let i = 0; i < 18500; i++) {
      c.fillStyle = i % 2 ? '#edf9ff2d' : '#0004'
      c.fillRect(r() * 2048, r() * 512, 2, 2)
    }
    text(c, '0m', 1512, 114, 94, '#ebe9df', 530)
    text(c, 'S T A R T', 1512, 383, 94, '#eeeae0', 630)
    c.translate(523, 256)
    c.rotate(Math.PI)
    text(c, '633,000m', 0, -122, 92, '#eeeae0', 530)
    text(c, 'F I N I S H', 0, 141, 86, '#eeeae0', 630)
  })
  plate.roughness = 0.55
  plate.metalness = 0.29
  const tile = board(start, v(0, 0.006, 0), 4.8, 1.18, plate)
  tile.rotation.x = -Math.PI / 2
  tile.userData.ownedSign = plate
  for (let j = -1; j < 6; j++) {
    const f = route.frame(1.4 + j * 2.75)
    const p = (x: number, y: number, d = 0) => f.offset(x - 3.39, y, d).sub(base)
    b.shadow(p(0, 0), 0.645, 1.49, f.yaw, 0.86, 0.32)
    for (const z of [-0.6, 0.6]) b.box(0x312622, p(0, 0.05, z), 0.518, 0.106, 0.136, f.yaw)
    b.box(0x6e3b21, p(0, 0.24), 0.551, 0.42, 1.46, f.yaw)
    for (let k = 0; k < 4; k++)
      b.box(surfaces.timber, p(0, 0.106 + k * 0.107), 0.535 + k * 0.026, 0.099, 1.43 + k * 0.028, f.yaw)
    for (const sign of [-1, 1]) {
      b.box(surfaces.timber, p(0.312 * sign, 0.495), 0.079, 0.071, 1.59, f.yaw)
      b.box(surfaces.timber, p(0, 0.495, 0.755 * sign), 0.552, 0.071, 0.08, f.yaw)
      for (const side of [-1, 1]) {
        b.box(0x523420, p(0.286 * side, 0.259, 0.725 * sign), 0.035, 0.42, 0.035, f.yaw)
        for (const y of [0.121, 0.418])
          b.detailBox(0x9b9990, p(0.304 * side, y, 0.725 * sign), 0.013, 0.02, 0.02, f.yaw, 14)
      }
    }
    b.box(0x32271f, p(0, 0.462), 0.572, 0.024, 1.45, f.yaw)
    for (const s of [-1, 1])
      for (const d of [-0.55, -0.19, 0.19, 0.55]) {
        const autumn = j % 3 === 0 || r() > 0.61
        b.model(
          'bilberry-bush1',
          p(s * 0.103, 0.42, d),
          0.55 + r() * 0.25,
          r() * 6.28,
          autumn ? 0xc46b46 : 0xb4c381,
          true,
          0.84,
        )
      }
  }
  for (let i = 0; i < 3; i++) lamp(b, route.frame(15 + i * 22), base, -3.78)
  // Pine grove, planter hedge, kerbside bollards and the parallel access road.
  for (let i = 0; i < 17; i++) {
    const d = -6 + i * 4.4 + r() * 1.4,
      f = route.frame(d),
      p = (x: number, y = 0) => f.offset(x, y).sub(base)
    const h = 7 + r() * 4
    if (i !== 4 && i !== 5 && i !== 6) {
      b.model('scots-pine1', p(7.5 + r() * 2, -0.32), h, r() * 6.28, 0xc7ccba, true, 1.23, r() * 0.26 - 0.13)
    }
    b.model(
      'scots-pine1',
      p(11.6 + r() * 4, -0.69),
      h * 0.96,
      r() * 6.28,
      0xdde7c7,
      true,
      1.15,
      r() * 0.36 - 0.18,
    )
    if (d > 17) {
      if (i % 2) b.model('aspen1', p(-3.56, -0.16), 5 + r() * 2.8, r() * 6.28, 0xe9e2ce, true, 0.94)
      b.model('pruned-garden-pine1', p(5.68 + r(), -0.15), 3.27 + r(), r() * 6.28, 0xe3e7da, true, 0.85)
    }
    for (let k = 0; k < 2; k++) {
      b.model(
        'scots-pine2',
        p(-17 - r() * 25, -0.45),
        7 + r() * 7,
        r() * 6.28,
        0xe2deb7,
        false,
        1.3,
        r() * 0.23 - 0.115,
      )
    }
    b.bar(0xd65122, p(-8, -0.14), p(-8, 0.739), 0.065)
    b.bar(0xeee8d9, p(-8, 0.462), p(-8, 0.598), 0.066)
    b.bar(0xd34a17, p(-8, -0.14), p(-8, -0.087), 0.141)
    b.shadow(p(-8, -0.138), 0.32, 0.32, f.yaw, 0.67, 0.24)
    if (d < 8 || d > 13) {
      for (let j = 0; j < 4; j++) {
        const q = f.offset(6.32, -0.13, j * 1.11).sub(base)
        b.model('juniper-shrub1', q, 0.78 + r() * 0.21, r() * 6.28, 0xcccf83)
      }
    }
  }
  for (let i = 0; i < 58; i++) {
    const f = route.frame(-5 + i * 1.3)
    b.model(
      'bilberry-bush2',
      f.offset(-12.76, -0.18).sub(base),
      0.62 + r() * 0.37,
      r() * 6.28,
      0xacbd80,
      false,
    )
  }
  for (const [i, x] of [
    [56, -9.7],
    [31, -10],
  ]) {
    const f = route.frame(i),
      p = f.offset(x, -0.139).sub(base)
    b.model(i === 56 ? 'delivery-van2' : 'family-sedan2', p, i === 56 ? 1.92 : 1.51, f.yaw)
    b.shadow(p, 2.2, 4.51, f.yaw, 0.82, 0.72)
  }
  // Slender supporting stakes and the uneven low hedge lining the access lane.
  for (let d = -20; d < 68; d += 3.1 + r() * 0.5) {
    const f = route.frame(d)
    const p = (x: number, y: number, z = 0) => f.offset(x, y, z).sub(base)
    const x = -15 - r() * 3
    b.model('aspen2', p(-45 - r() * 10, -0.33), 7 + r() * 6, r() * 6.28, 0xbbb88e, false, 1.46)
    for (let i = 0; i < 3; i++) {
      b.model(
        'juniper-shrub2',
        p(-13.82 - r(), -0.234, i),
        1.16 + r() * 0.53,
        r() * 6.28,
        0xbbbe85,
        false,
        1.32,
      )
    }
    if (r() < 0.61) {
      b.model('scots-pine2', p(x, -0.34), 6.2 + r() * 2, r() * 6.28, 0xb7bb9b, true, 1.1)
      for (let i = 0; i < 3; i++) {
        const a = i * 2.094
        b.bar(0x967654, p(x, -0.22, 0).add(v(Math.cos(a), 0, Math.sin(a))), p(x, 2.24), 0.043)
      }
    }
  }
  const bench = place(parent, route.frame(8.1), 5.82)
  bench.rotation.y -= 1.38
  const benchParts = new Batch(bench)
  benchParts.shadow(v(), 1.9, 0.67, 0, 0.44, 0.41)
  for (let k = 0; k < 5; k++) {
    benchParts.box(surfaces.timber, v(0, 0.466, k * 0.095 - 0.17), 1.83, 0.058, 0.087)
    benchParts.box(surfaces.timber, v(0, 0.605 + k * 0.091, -0.238 - k * 0.012), 1.83, 0.08, 0.047)
  }
  for (const s of [-0.68, 0.68]) {
    benchParts.shadow(v(s), 0.1, 0.5, 0, 0.67, 0.1)
    benchParts.box(0x2c3936, v(s, 0.23, 0), 0.066, 0.443, 0.41)
    benchParts.bar(0x273632, v(s, 0.308, -0.201), v(s, 1.001, -0.321), 0.029)
  }
  benchParts.finish()
  const rack = route.frame(7.82),
    q = rack.offset(5.13, 0.006).sub(base)
  b.model('road-bicycle2', q, 1.058, rack.yaw - 0.24, 0xffffff, true, 1, -0.16)
  b.shadow(q, 0.37, 1.67, rack.yaw - 0.24, 0.47, 0.23)
  b.finish()
}

// Keep navigation in the game on the mainline. Place a direction plate
// before the intersection and put the separate booth at the mapped site.
function routePlate(root: T.Group, ground: Ground, st: Station) {
  const { route } = ground
  const f = route.frame(st.at)
  const aim = st.access?.line[2] ?? st.pos
  const dir = Math.sign((aim[0] - f.p.x) * f.right.x + (aim[1] - f.p.z) * f.right.z) || 1
  let m = st.at,
    side = dir
  if (st.access) {
    outer: for (const s of [dir, -dir])
      for (const offset of [6, 9, 12, 16, 21]) {
        const at = st.at - offset
        const p = route.frame(at).offset(s * (route.half(at) + 1.21))
        if (ground.connections.sideOpen(at, s, 1) || ground.connections.occupies(p.x, p.z, 0.88)) continue
        if (ground.buildings.near(p.x, p.z, 0.78) || ground.near(p.x, p.z).distance < route.half(at) + 0.94)
          continue
        m = at
        side = s
        break outer
      }
  }
  const frame = route.frame(m),
    x = side * (route.half(m) + (st.access ? 1.21 : 0.42))
  const g = place(root, frame, x),
    b = new Batch(g)
  g.name = 'stamp-sign:' + st.name
  const w = st.access ? 1.55 : 1.19,
    h = w * 0.451
  g.rotation.y -= side * (st.access ? 0.17 : 1.36)
  b.bar(trim, v(0, st.access ? -1.2 : 0.16, 0), v(0, 2.41, 0), 0.048)
  b.box(0x60635f, v(0, 2.07, 0.033), w + 0.018, h + 0.018, 0.055)
  for (const d of [-1, 1]) {
    b.box(trim, v(0, 2.07 + d * h * 0.33, -0.011), w * 0.94, 0.046, 0.036)
    b.box(enamel, v(0, 2.07 + d * h * 0.33, -0.04), 0.108, 0.062, 0.057)
  }
  const plate = sign('booth-way-' + st.name, 640, 288, (c) => {
    c.fillStyle = '#f6f9ed'
    c.fillRect(0, 0, 640, 288)
    c.fillStyle = st.access ? '#126452' : '#235b90'
    c.fillRect(9, 9, 622, 270)
    if (st.access) {
      const a = dir > 0 ? 536 : 102
      c.save()
      c.translate(a, 144)
      c.scale(dir, 1)
      c.strokeStyle = '#f8fbf1'
      c.lineWidth = 18
      c.beginPath()
      c.moveTo(-59, 0)
      c.lineTo(56, 0)
      c.moveTo(0, -56)
      c.lineTo(56, 0)
      c.lineTo(0, 56)
      c.stroke()
      c.restore()
      const center = 320 - dir * 67
      text(c, st.name, center, 93, st.name.length > 5 ? 67 : 75, '#fff')
      text(
        c,
        (st.stamp ? '진입로 ' : '오천길 · ') + Math.round(st.access.metres) + ' m',
        center,
        203,
        51,
        '#eaf4cc',
      )
    } else {
      text(c, st.name, 320, 98, 86, '#fff')
      text(c, '한강 · 남한강 경계', 320, 206, 47, '#e7f4ff')
    }
  })
  board(g, v(0, 2.07, 0.064), w, h, plate).userData.ownedSign = plate
  b.finish()
  ground.stampAnchors.set(st.at, frame.offset(x, 2.64))
}

function positionFor(ground: Ground, st: Station, frame: Frame) {
  const { route } = ground,
    [x, z] = st.pos
  const aim = st.access?.line.at(-1) ?? [frame.p.x, frame.p.z]
  const yaw = Math.atan2(aim[0] - x, aim[1] - z)
  // Test both the post and its concrete base against mapped roads and
  // occupied building footprints before accepting a rounded survey pin.
  const dry = (a: number, b: number) => {
    const r = ground.near(a, b)
    if (r.closest) {
      const road = r.closest
      const left = (a - road.x) * road.rx + (b - road.z) * road.rz < 0
      const pavement = left && footway(route.link(road.station)) ? 2.18 : 0
      if (r.distance < route.half(road.station) + pavement + 1.63) return false
    }
    if (ground.point(a, b).bank < 1.2 || ground.connections.occupies(a, b, 1.36)) return false
    for (const dx of [-1, 0, 1])
      for (const dz of [-1, 0, 1]) if (ground.buildings.near(a + dx, b + dz, 0.08)) return false
    return true
  }
  if (st.stamp === 19) {
    const deck = gumiDeck(st, frame)
    if (dry(deck.p.x, deck.p.z)) return deck
  }
  for (let i = 0; i <= 12; i++) {
    const d = i * 0.53
    for (let j = 0; j < (i ? 16 : 1); j++) {
      const angle = yaw + Math.PI * (1 + j / 8),
        a = x + d * Math.sin(angle),
        b = z + d * Math.cos(angle)
      if (!dry(a, b)) continue
      let level = ground.onMesh(a, b),
        low = level
      for (const dx of [-0.91, 0.91])
        for (const dz of [-0.93, 0.93]) {
          const y = ground.onMesh(a + dx, b + dz)
          level = Math.max(level, y)
          low = Math.min(low, y)
        }
      if (level - low > 0.81) continue
      // The shoulder and pedestrian lane are a second mesh above the
      // interpolated terrain. Keep nearby thresholds flush with the kerb.
      const near = ground.near(a, b)
      const road = near.closest
      if (road && near.distance < route.half(road.station) + 6.1 && Math.abs(road.y - level) < 1.85)
        level = Math.max(level, road.y - 0.021)
      if (st.stamp === 24) level = 18.108 // paved terrace shared with the river office
      return { p: v(a, level + 0.052, b), yaw: Math.atan2(aim[0] - a, aim[1] - b) }
    }
  }
}
export function stations(root: T.Group, ground: Ground) {
  const { route } = ground
  for (const st of route.stations) {
    if (st.at < 20 || st.at > route.total - 1 || Math.abs(st.at - ground.centre) > 355) continue
    if (st.access || st.name === '팔당대교') routePlate(root, ground, st)
    if (st.name === '팔당대교') continue
    const f = route.frame(st.at),
      where = positionFor(ground, st, f)
    if (!where) {
      if (!st.access) routePlate(root, ground, st)
      continue
    }
    const { p, yaw } = where
    ground.booths.push(p)
    if (!st.access) ground.stampAnchors.set(st.at, p.clone().add(v(0, 2.94)))
    // Face the entrance apron with the culture hall and pass lodge behind
    // the booth. Their mapped footprints are oblique to the approach roads.
    const turns: Record<number, number> = {
      10: -2.56,
      14: 1.342,
      17: 1.572,
      23: -1.942,
      24: 0.623,
    }
    const turn = turns[st.stamp ?? 0] ?? 0
    kiosk(root, st, route, p, yaw + turn, ground)
  }
}
