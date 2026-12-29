import { CenterKit } from './center-kit'
import { nungnaeHall, platformBank, platformCar } from './center-neungnae'
import { eulsukdo } from './eulsukdo'
import { seoul } from './seoul'
import { atLookout } from './lookouts'
import * as T from 'three'
import { Batch, piece, place, surface, v } from './geometry'
import { solid, surfaces, canvasTexture, buildingFinish } from './assets'
import { random, type Route } from './route'
import { type Ground } from './terrain'

export function clearing(m: number, x: number) {
  if ((m >= 272939 && m < 274132 && x > 0 && x < 5.8) || (m >= 273542 && m < 273581 && Math.abs(x) < 6.1))
    return true
  if (m >= 225739 && m < 225957 && Math.abs(x) < 16) return true
  if (((m > 532770.129 && m < 532876.129) || (m > 533991.129 && m < 534073.129)) && Math.abs(x) < 16)
    return true
  if (x < 0 && x > -11 && atLookout(m, 2)) return true
  if (m >= 80560 && m <= 80708 && x < 0 && x > -34) return true
  if (m > 248167.325 && m < 248288.325 && Math.abs(x) < 12) return true
  if (m > 590601.031 && m < 591030.031 && Math.abs(x) < 19) return true
  if (m > 603614.031 && Math.abs(x) < 15) return true
  if (m > 36463 && m < 36570 && x > 0 && x < 11) return true
  if (m > 53409 && m < 53521 && x > 0 && x < 14) return true
  return false
}

const panels = new Map<string, T.MeshStandardMaterial>()
export function lettering(
  key: string,
  label: string,
  paper: string,
  ink: string,
  size = 89,
  vertical = false,
) {
  if (!panels.has(key)) {
    const w = vertical ? 140 : 800,
      h = vertical ? 920 : 156
    const map = canvasTexture(w, h, (c) => {
      c.fillStyle = paper
      c.fillRect(0, 0, w, h)
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.font = '720 ' + size + 'px Pretendard,sans-serif'
      c.fillStyle = ink
      if (vertical)
        Array.from(label).forEach((ch, i) => c.fillText(ch, 70, ((i + 0.5) * h) / label.length, 125))
      else c.fillText(label, w / 2, h / 2 + 3, w - 33)
    })
    panels.set(key, new T.MeshStandardMaterial({ map, roughness: 0.61, side: T.DoubleSide }))
  }
  return panels.get(key)!
}
function glazing(gold = false) {
  const tex = buildingFinish(gold ? 'gold' : 'glass')
  const material = new T.MeshStandardMaterial({
    map: tex,
    roughness: gold ? 0.33 : 0.29,
    metalness: gold ? 0.84 : 0.66,
    side: T.DoubleSide,
  })
  material.userData.variant = gold ? 'gold-panel' : 'blue-panel'
  material.userData.glazing = gold ? 'gold' : 'blue'
  return material
}
const gold = glazing(true),
  glass = glazing()
function neungnae(root: T.Group, ground: Ground) {
  // 445243911, 17.2 by 6.15 m. Keep the display track inside the
  // platform strip, separate from the game's current cycleway.
  const g = new T.Group()
  g.name = 'landmark:6'
  g.position.set(61181.005, 41.634, 4099.955).sub(root.position)
  g.rotation.y = 0.8247
  root.add(g)
  const kit = new CenterKit(g, ground)
  kit.clear(0, 4.55, 41.77, 21.96)
  const { b } = kit
  nungnaeHall(kit)
  platformCar(kit)
  const r = random(328)
  b.box(surfaces.formwork, v(0, -0.59, 10.2), 43, 1.12, 8.24)
  // At the west end the path descends more than two metres below the
  // sleepers. Seat the plinth in the sampled mesh without lifting the path.
  kit.floor(surfaces.verge, 0, 7.505, 85, 19.71, -0.1, 3.2, surfaces.rock)
  kit.floor(surfaces.rock, 0, 15, 91, 3.55, 0.039, 3.5, surfaces.formwork)
  platformBank(kit)
  b.box(surfaces.pier, v(-30.6, -0.142, 17.32), 23.91, 0.125, 0.198)
  for (let j = 0; j < 9; j++) {
    const x = -42.43 + j * 2.936
    const foot = kit.bed(x, 17.39)
    if (foot < -0.271) b.box(surfaces.rock, v(x, (foot - 0.313) * 0.5, 17.342), 0.162, -foot - 0.092, 0.181)
  }
  for (let j = 0; j < 114; j++) {
    const x = r() * 84 - 42,
      side = r() < 0.5 ? -1 : 1
    b.model(
      'grazed-grass-tussock2',
      v(x, -0.14, 15 + side * (1.47 + 0.69 * r())),
      0.3 + r() * 0.4,
      r() * 6.28,
      0xdbda94,
      false,
      1.5,
    )
    if (j % 2 === 0)
      b.model(
        'wildflower-patch2',
        v(x, -0.135, 15 + side * (1.52 + 0.71 * r())),
        0.41 + r() * 0.43,
        r() * 6.28,
        0xffeacc,
        false,
        1.37,
      )
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 9; i++) {
      const x = s * (12.88 + i * 3.7),
        z = r() * 6
      b.model(
        i % 3 === 0 ? 'pruned-garden-pine1' : 'aspen2',
        v(x, -0.85, z),
        4.55 + r() * 5.36,
        r() * 6.28,
        0xcfdbab,
        true,
      )
      if (Math.abs(x) > 14.83)
        b.model('hazel-shrub2', v(x, -0.41, 7.45 + r() * 3.1), 1.63 + r() * 0.67, r() * 6.28, 0xbac699, true)
    }
    for (let i = 0; i < 14; i++) {
      const x = s * (5.25 + i * 0.82)
      b.model(
        'wildflower-patch2',
        v(x, -0.13, 6.71 + r() * 0.45),
        0.7 + r() * 0.42,
        r() * 6.28,
        0xffdbcb,
        false,
        1.21,
      )
    }
    b.box(0x583825, v(0, 0.207, 15 + s * 0.72), 91, 0.15, 0.111)
    b.box(0x80705e, v(0, 0.294, 15 + s * 0.72), 91, 0.054, 0.08, 0, true)
  }
  for (let i = -64; i <= 64; i++) b.box(surfaces.timber, v(i * 0.7, 0.084, 15), 0.23, 0.13, 2.25)
  kit.finish(124)
}

function hillPass(root: T.Group, route: Route) {
  const m = 248234.325,
    frame = route.frame(m)
  const g = place(root, frame)
  const b = new Batch(g),
    stoneColor = solid(0xd1ccbf, 0.76)
  for (const s of [-1, 1]) {
    b.box(surfaces.formwork, v(s * 9.24, 2.93, -2.21), 7.9, 7.78, 5.84)
    b.box(surfaces.pier, v(s * 9.24, 6.98, -2.21), 8.02, 0.39, 5.93)
    b.box(surfaces.formwork, v(s * 5.57, 5.97, -2.21), 3.03, 1.79, 5.1)
    for (let i = 0; i < 12; i++)
      b.model('hazel-shrub2', v(s * (3.3 + i * 0.77), 6.5, -2), 1.82 + (i % 3) * 0.36, i, 0xcbdcb6)
  }
  // Fit the masonry to the actual arch rather than letting light leak through its corners.
  const fill: number[] = [],
    st: number[] = [],
    ix: number[] = []
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI,
      x = -4.64 * Math.cos(a),
      k = i * 2
    fill.push(x, 1.8 + 4.18 * Math.sin(a), -0.028, x, 7.11, -0.028)
    st.push(x / 4, Math.sin(a), x / 4, 1.46)
    if (i < 32) ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
  }
  surface(g, fill, st, ix, surfaces.formwork).castShadow = true
  for (const sign of [-1, 1]) {
    b.box(surfaces.formwork, v(4.98 * sign, 3.05, -2.58), 0.74, 7.92, 5.05)
    b.box(surfaces.formwork, v(10.4 * sign, 2.74, -10.33), 9.41, 7.12, 13.7)
  }
  b.box(surfaces.formwork, v(0, 6.65, -2.42), 10.81, 0.81, 4.75)
  b.box(surfaces.pier, v(0, 7.16, -2.42), 11.44, 0.36, 5.48)
  b.box(surfaces.formwork, v(6.84, 0.31, 3.39), 2.82, 0.61, 1.41)
  const monolith = piece(g, new T.CapsuleGeometry(0.844, 3.5, 7, 20), stoneColor, v(6.84, 2.77, 3.39))
  monolith.scale.z = 0.53
  const writing = lettering('baekdudaegan', '백두대간이화령', '#ded9ca', '#252727', 82, true)
  piece(g, new T.PlaneGeometry(0.58, 3.95), writing, v(6.84, 2.83, 3.847))
  b.finish()
}

// Busan Metro Line 3 above the riverside cycleway. The centre is the
// midpoint of the two mapped covered tracks. The width and length come from
// the local footprint. Deck height is the estimate from bridges.py.
function gupo(root: T.Group, b: Batch) {
  const axis = v(-97, 0, 118).normalize(),
    across = v(-axis.z, 0, axis.x)
  const origin = v(215390.5, 23.9, 260093).sub(root.position)
  const yaw = Math.atan2(axis.x, axis.z)
  const point = (x: number, y: number, s: number) =>
    origin.clone().addScaledVector(axis, s).addScaledVector(across, x).add(v(0, y))
  const steel = 0xabbabc,
    trim = 0xdae4e2
  const label = lettering('gupo', '구포역   GUPO', '#68468b', '#ffffff', 92)
  for (const side of [-1, 1]) {
    const x = side * 13
    b.box(surfaces.formwork, point(side * 7.37, -1.07, 0), 11.54, 2.68, 152.6, yaw)
    b.box(0x416574, point(x, 2.33, 0), 0.31, 5.91, 151.8, yaw, true)
    const facade = new T.PlaneGeometry(151.8, 5.97)
    const uv = facade.attributes.uv
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4.6, uv.getY(i) * 0.18)
    piece(root, facade, glass, point(x + side * 0.17, 2.36, 0)).rotation.y = yaw - side * Math.PI * 0.5
    b.box(steel, point(x, 5.45, 0), 0.95, 0.65, 154.9, yaw, true)
    b.box(0x614785, point(x + side * 0.12, 0.09, 0), 0.46, 0.45, 152.4, yaw)
    for (let j = -74; j <= 74; j += 4) b.box(trim, point(x + side * 0.2, 2.54, j), 0.16, 5.86, 0.19, yaw)
    for (const s of [-61, 0, 61])
      piece(root, new T.PlaneGeometry(7.8, 1.53), label, point(x + side * 0.47, 3.56, s)).rotation.y =
        yaw - side * Math.PI * 0.5
  }
  for (let s = -73; s < 74; s += 29.2) {
    b.beam(surfaces.formwork, point(-13, -2.89, s), point(13, -2.89, s), 2.22, 1.47)
    for (const side of [-1, 1]) {
      const x = side * 9.65
      b.bar(surfaces.pier, point(x, -31, s), point(x, -3.3, s), 1.1)
      b.bar(trim, point(x, -7.6, s), point(x + side * 2.91, -3.48, s), 0.63, true)
      b.bar(trim, point(x, -7.6, s), point(x - side * 2.91, -3.48, s), 0.63, true)
      b.bar(0x696e78, point(x, -31, s), point(x, -12.97, s), 1.16)
      b.box(0x60458a, point(x, -12.38, s), 2.3, 0.51, 2.21, yaw)
    }
  }
  const roof = (t: number, s: number) => point(13.86 * Math.sin(t), 5.56 + 4.95 * Math.cos(t), s)
  for (let i = 0; i < 18; i++) {
    const a = (i / 18 - 0.5) * Math.PI,
      d = ((i + 1) / 18 - 0.5) * Math.PI
    const p = roof(a, 0),
      q = roof(d, 0)
    b.beam(i % 3 ? steel : trim, p, q, 155.9, 0.33)
    for (const s of [-77.93, 77.93]) b.bar(0x546e77, roof(a, s), roof(d, s), 0.31, true)
  }
  for (const end of [-1, 1]) {
    const s = 76.21 * end
    for (const side of [-1, 1]) {
      b.box(0x48758a, point(side * 9.21, 2.68, s), 7.76, 6.12, 0.44, yaw, true)
      b.box(trim, point(side * 5.34, 2.46, s), 0.39, 6.27, 0.66, yaw)
    }
    b.box(steel, point(0, 6.53, s), 22.29, 2.3, 0.88, yaw)
    piece(root, new T.PlaneGeometry(10.9, 2.02), label, point(0, 6.46, s + 0.49 * end)).rotation.y =
      yaw + (end < 0 ? Math.PI : 0)
    // Wayfinding panels at the entrance and exit of the public underpass.
    b.box(0x575e63, point(0, -3.11, s), 12.01, 1.93, 0.35, yaw)
    piece(root, new T.PlaneGeometry(9.22, 1.66), label, point(0, -3.07, s + 0.19 * end)).rotation.y =
      yaw + (end < 0 ? Math.PI : 0)
  }
}

export function landmarks(root: T.Group, batch: Batch, ground: Ground) {
  const m = ground.centre
  if (m > 30300 && m < 56200) seoul(root, batch, ground, gold, glass)
  if (Math.abs(m - 80627) < 700) neungnae(root, ground)
  if (Math.abs(m - 248234.325) < 615) hillPass(root, ground.route)
  if (m > 602647.031) {
    const forecourt = new T.Group()
    forecourt.name = 'landmark:26'
    forecourt.position.copy(v(211142.85, 9.16, 271059.63)).sub(root.position)
    root.add(forecourt)
  }
  if (Math.abs(m - 590807.031) < 1410) gupo(root, batch)
  if (m > 602647.031) eulsukdo(root, batch, ground, glass, lettering)
}
