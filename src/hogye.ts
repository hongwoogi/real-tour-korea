import * as T from 'three'
import { canvasTexture, solid, surfaces } from './assets'
import { Batch, piece } from './geometry'
import { random, type Route } from './route'
import type { Ground } from './terrain'
import { vergeCrown } from './crown-clearance'

// OSM centreline chainage, following the September 2024 direction boards
// at Buljeonggyo and Gayeol 1-gil. Surface changes, tree spacing and the
// extent of each barrier are estimates made between visible landmarks.
export const hogye = {
  turn: 271500.845,
  path: 271526.475,
  redEnd: 271782,
  river: 272643.4,
  rail: 272943,
  sign: 273570.843,
  block: 274201,
  corner: 274688.101,
  exit: 274880.14,
  join: 274936.196,
}

const zinc = solid(0xb6b8ad, 0.55, 0.38)
const seam = solid(0x7d8583, 0.46, 0.4)

function board(temporary: boolean) {
  const map = canvasTexture(384, 256, (c) => {
    c.fillStyle = '#f4f3e8'
    c.fillRect(0, 0, 384, 256)
    c.fillStyle = temporary ? '#173669' : '#223762'
    c.fillRect(4, 4, 376, temporary ? 124 : 248)
    c.textAlign = 'center'
    c.font = 'bold 34px Pretendard,sans-serif'
    if (temporary) {
      c.fillStyle = '#f7ce32'
      c.fillRect(119, 10, 146, 47)
      c.fillStyle = '#212327'
      c.fillText('임시', 192, 46)
    } else {
      c.fillStyle = '#eff6ff'
      c.font = 'bold 21px Pretendard,sans-serif'
      c.fillText('4대강 국토종주', 192, 38)
    }
    c.font = 'bold 43px Pretendard,sans-serif'
    c.fillStyle = '#f8f9f4'
    c.fillText('새재자전거길', 192, temporary ? 109 : 94)
    c.fillStyle = temporary ? '#b73429' : '#f9f8f2'
    c.fill(
      new Path2D(
        temporary
          ? 'M85 232 V184 H57 L101 141 L145 184 H117 V232 Z'
          : 'M103 227 V171 Q103 143 136 143 H186 V120 L252 159 L186 197 V172 H144 Q132 172 132 181 V227 Z',
      ),
    )
    c.strokeStyle = temporary ? '#172739' : '#ffffff'
    c.lineWidth = 6
    c.lineJoin = 'round'
    c.save()
    c.translate(temporary ? 206 : 251, temporary ? 202 : 218)
    for (const x of [0, 78]) {
      c.beginPath()
      c.arc(x, 0, 24, 0, Math.PI * 2)
      c.stroke()
    }
    c.stroke(
      new Path2D('M0 0 L22 -33 L40 0 Z M22 -33 L60 -33 L40 0 M78 0 L56 -44 H68 M21 -33 L16 -44 M8 -44 H24'),
    )
    c.restore()
  })
  return new T.MeshStandardMaterial({ map, roughness: 0.43, metalness: 0.08 })
}

function direction(b: Batch, route: Route, m: number, temporary: boolean) {
  const base = b.root.position,
    f = route.frame(m)
  const x = route.half(m) + (temporary ? 0.84 : 1.05)
  const q = (dx: number, y: number, z = 0) => f.offset(x + dx, y, z).sub(base)
  const y = temporary ? 1.79 : 1.85
  b.box(surfaces.pier, q(0, -0.04), 0.25, 0.29, 0.25, f.yaw)
  b.bar(zinc, q(0, 0.04), q(0, y + 0.345), 0.066)
  b.box(seam, q(0, y, -0.056), 1.229, 0.825, 0.052, f.yaw)
  for (const dy of [0.236, -0.236]) b.box(zinc, q(0, y + dy), 0.983, 0.044, 0.057, f.yaw)
  const plate = board(temporary)
  const panel = piece(b.root, new T.PlaneGeometry(1.214, 0.81), plate, q(0, y, -0.084))
  panel.name = temporary ? '임시 새재자전거길 직진' : '새재자전거길 우회전'
  panel.userData.ownedSign = plate
  panel.rotation.y = f.yaw
  panel.castShadow = false
}

export function hogyeSurface(m: number) {
  if ((m >= hogye.turn && m < hogye.redEnd) || (m >= hogye.exit && m < hogye.join + 66)) return surfaces.oxide
  if (m >= hogye.river && m < hogye.corner) return surfaces.path
  return undefined
}

// Add the signals seen at the two road junctions without simulating a
// live traffic phase. Shafts, sun visors and backs share the road batches.
function mast(b: Batch, ground: Ground, m: number, side: number) {
  const r = ground.route,
    f = r.frame(m),
    base = b.root.position
  const x = (r.half(m) + 1.2) * side
  const q = (dx: number, y: number, z = 0) => f.offset(x + dx, y, z).sub(base)
  b.box(surfaces.pier, q(0, -0.24), 0.43, 0.79, 0.43, f.yaw)
  b.bar(zinc, q(0, 0.12), q(0, 6.54), 0.177)
  b.bar(zinc, q(0, 5.58), q(-x, 5.66), 0.095)
  b.bar(seam, q(0, 6.32), q(-x * 0.81, 5.64), 0.025)
  b.box(0x343e40, q(-x * 0.86, 5.32), 1.29, 0.395, 0.265, f.yaw)
  b.box(0x909a95, q(0, 1.52), 0.423, 0.655, 0.433, f.yaw, true)
  for (const dx of [-0.399, 0, 0.399]) {
    b.bar(0x283435, q(-x * 0.86 + dx, 5.32, -0.122), q(-x * 0.86 + dx, 5.32, -0.176), 0.266)
    b.box(0x273035, q(-x * 0.86 + dx, 5.469, -0.216), 0.278, 0.034, 0.216, f.yaw)
  }
}

export function hogyeVerge(b: Batch, ground: Ground, start: number, near: boolean, mobile: boolean) {
  const track = ground.route,
    base = b.root.position
  const inside = (m: number) => m >= start && m < start + 64
  if (near) {
    if (inside(hogye.turn - 10.4)) direction(b, track, hogye.turn - 10.4, false)
    if (inside(hogye.sign - 10.1)) direction(b, track, hogye.sign - 10.1, true)
  }
  if (inside(hogye.turn - 5.72)) mast(b, ground, hogye.turn - 5.72, 1)
  if (inside(hogye.sign - 4.5)) mast(b, ground, hogye.sign - 4.5, -1)
  const begin = Math.max(start, hogye.rail),
    end = Math.min(start + 64, hogye.corner - 21)
  if (begin >= end) return
  const point = (m: number, dx: number, y: number) =>
    track
      .frame(m)
      .offset(track.half(m) + dx, y)
      .sub(base)
  const space = (a: number, z: number, step: number, cb: (m: number, k: number) => void) => {
    for (let k = Math.ceil((begin - a) / step); a + k * step < Math.min(z, end); k++)
      if (k >= 0) cb(a + k * step, k)
  }
  // Do not put a rail across the riverside branch of the fork.
  const gap = (m: number) => Math.abs(m - hogye.sign) < 7 || ground.connections.sideOpen(m, 1, 1.7)
  const last = Math.min(end, hogye.block - 1)
  for (let a = begin; a < last; a += 4) {
    const z = Math.min(last, a + 4)
    if (gap((a + z) / 2)) continue
    const p = point(a, 0.348, 0.663),
      q = point(z, 0.348, 0.663)
    b.beam(zinc, p, q, 0.069, 0.276)
    if (!near) continue
    for (const dy of [0.075, -0.075])
      b.beam(zinc, point(a, 0.307, 0.663 + dy), point(z, 0.307, 0.663 + dy), 0.053, 0.062)
  }
  space(hogye.rail, hogye.block - 1, 4, (m, k) => {
    if (gap(m)) return
    const f = track.frame(m)
    b.bar(seam, point(m, 0.441, -0.44), point(m, 0.441, 0.782), 0.138)
    if (near) {
      b.box(zinc, point(m, 0.419, 0.781), 0.176, 0.046, 0.18, f.yaw)
      if (!(k % 3)) b.detailBox(0xffd375, point(m, 0.359, 0.838), 0.072, 0.077, 0.079, f.yaw, 43)
    }
  })
  space(hogye.block, end, 2.75, (m, k) => {
    if (gap(m)) return
    const f = track.frame(m)
    b.box(k % 5 === 0 ? 0xc89231 : 0xd69e2f, point(m, 0.288, 0.183), 0.23, 0.405, 1.83, f.yaw)
    if (near) {
      b.box(0xe9b043, point(m, 0.288, 0.406), 0.2, 0.046, 1.79, f.yaw)
      b.detailBox(0xf2ede3, point(m, 0.288, 0.338), 0.246, 0.064, 0.192, f.yaw, 49)
    }
  })
  // Keep the higher crowns on the river side. Variation is tied to the
  // station number so rebuilding after a jump reproduces the same row.
  space(hogye.rail + 2, 274123, 11.7, (m, k) => {
    if (gap(m) || Math.abs(m - hogye.sign) < 21) return
    const r = random(98571 + k * 77131)
    if (r() < 0.14) return
    const f = track.frame(m),
      dx = 1.71 + 0.98 * r(),
      p = f.offset(track.half(m) + dx)
    const info = ground.near(p.x, p.z),
      h = 7.55 + 3.24 * r()
    p.y = ground.upper(p.x, p.z) - 0.23
    if (
      ground.planted.near(p.x, p.z, 4.4) ||
      info.distance < track.half(m) + 1.16 ||
      ground.clipsDeck(p.x, p.y, p.z, h, 1.12) ||
      ground.beneath(p.x, p.y, p.z, h, 3.5) ||
      ground.buildings.near(p.x, p.z, 3.2) ||
      ground.plots.occupy(p.x, p.z) ||
      ground.reserved(p.x, p.z, 3) ||
      ground.connections.occupies(p.x, p.z, 0.98) ||
      track.atlas.sample(p.x, p.z).bank < 1.1
    )
      return
    const crown = vergeCrown(h, 1.12, dx, f.p.y - p.y)
    const model =
      k % 4 ? (near && !mobile ? 'plane-tree1' : 'plane-tree2') : near ? 'sugar-maple1' : 'sugar-maple2'
    b.model(
      model,
      p.sub(base),
      h,
      r() * Math.PI * 2,
      0xd6dac1,
      near,
      crown.width,
      0.057 * (r() - 0.5),
      0,
      crown.branch,
    )
  })
}
