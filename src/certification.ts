import * as T from 'three'
import { solid, surfaces } from './assets'
import { piece, v } from './geometry'
import { CenterKit, halfPi, ink, steel, tau } from './center-kit'
import { centerPhoto } from './center-photos'
import type { Route, Station } from './route'

const scarlet = solid(0xd9313a, 0.365, 0.136)
const casing = solid(0xb41e30, 0.457, 0.1)
const bead = 0x671a21
const chrome = solid(0xc5c7c5, 0.26, 0.7)
// Flat glazing needs a view of the interior and a soft reflection of the sky.
// Keep the panes single-layered. No per-pane refraction buffers.
const glass = new T.MeshStandardMaterial({
  color: 0x647877,
  roughness: 0.16,
  metalness: 0.18,
  transparent: true,
  opacity: 0.27,
  depthWrite: false,
  side: T.DoubleSide,
  envMapIntensity: 1.25,
})
glass.userData.glazing = 'booth'
glass.userData.variant = 'booth-glazing'
glass.forceSinglePass = true
const shade = glass.clone()
shade.color.set(0x313532)
shade.opacity = 0.54

function bike(c: CanvasRenderingContext2D, color: string) {
  c.lineCap = 'round'
  c.lineJoin = 'round'
  c.lineWidth = 9
  c.strokeStyle = color
  for (const x of [62, 208]) {
    c.beginPath()
    c.arc(x, 105, 54, 0, tau)
    c.stroke()
    c.lineWidth = 2
    for (let i = 0; i < 7; i++) {
      const a = (Math.PI * i) / 7,
        dx = Math.cos(a) * 54,
        dy = Math.sin(a) * 54
      c.beginPath()
      c.moveTo(x + dx, 105 + dy)
      c.lineTo(x - dx, 105 - dy)
      c.stroke()
    }
    c.lineWidth = 9
  }
  c.beginPath()
  for (const [x, y] of [
    [62, 105],
    [103, 46],
    [183, 46],
    [127, 105],
    [62, 105],
    [103, 46],
    [127, 105],
    [93, 19],
    [76, 19],
    [112, 19],
  ])
    c.lineTo(x, y)
  c.moveTo(208, 105)
  c.lineTo(178, 17)
  c.lineTo(197, 13)
  c.stroke()
}
export function certificationBadge(k: CenterKit, p: T.Vector3, wide = 0.83, white = false) {
  k.signs.print(360, 154, (c) => {
    c.beginPath()
    c.moveTo(89, 4)
    c.bezierCurveTo(170, 6, 180, 31, 269, 18)
    c.bezierCurveTo(385, 1, 388, 146, 270, 147)
    c.lineTo(84, 149)
    c.bezierCurveTo(-21, 156, -20, -1, 89, 4)
    c.fillStyle = white ? '#f6f4ef' : '#143054'
    c.fill()
    c.strokeStyle = '#3873bc'
    c.lineWidth = 8
    c.stroke()
    c.save()
    c.translate(14, 46)
    c.scale(0.38, 0.38)
    bike(c, white ? '#1d4a8e' : '#6698d7')
    c.restore()
    ink(c, '4대강 자전거길', 229, 59, 30, white ? '#264277' : '#f9f2d8', 209)
    ink(c, '인증센터', 222, 107, 42, white ? '#213c72' : '#80b6ef', 215)
  })(p, wide, wide * 0.43)
}

function diagram(k: CenterKit, s: Station, route: Route) {
  // Same coordinate frame as the rider. The north spur has its own dataset.
  return k.signs.print(278, 296, (c) => {
    c.fillStyle = '#f1ead6'
    c.fillRect(0, 0, 278, 296)
    c.fillStyle = '#486643'
    c.fillRect(0, 0, 278, 34)
    ink(c, route.excursion ? '한강 북단 자전거길' : '국토종주 자전거길', 139, 18, 21, '#faf9ee', 252)
    c.fillStyle = '#dedbbd'
    for (let y = 42; y < 262; y += 16) c.fillRect(0, y, 278, 1.3)
    for (let x = 5; x < 278; x += 16) c.fillRect(x, 34, 1.3, 228)
    const project = (x: number, z: number) =>
      route.excursion
        ? [139 + (x - s.pos[0]) * 0.026, 164 + (z - s.pos[1]) * 0.026]
        : [50 + x * 0.0008, 57 + z * 0.00067]
    c.strokeStyle = '#438d9b'
    c.lineWidth = 3.8
    c.lineJoin = 'round'
    c.beginPath()
    for (let i = 0; i < route.points.length; i += Math.max(1, Math.floor(route.points.length / 470))) {
      const [x, y] = project(...route.points[i])
      c.lineTo(x, y)
    }
    c.stroke()
    route.stamps.forEach((a, i) => {
      const [x, y] = project(...a.pos)
      const sel = a === s
      c.beginPath()
      c.arc(x, y, sel ? 6 : 2.5, 0, tau)
      c.fillStyle = sel ? '#bc3630' : '#44754b'
      c.fill()
      if (sel || i % 5 === 0) {
        const ex = x > 138 ? x - 48 : x + 48
        ink(c, a.name, ex, y, sel ? 14 : 10, sel ? '#a72623' : '#374435', 78)
      }
    })
    c.fillStyle = '#344b6c'
    c.fillRect(0, 262, 278, 34)
    ink(c, s.name + ' 인증센터', 139, 279, 19, '#fff', 251)
  })
}

function safety(k: CenterKit, p: T.Vector3, w = 0.334) {
  k.signs.print(208, 278, (c) => {
    c.fillStyle = '#f3eedc'
    c.fillRect(0, 0, 208, 278)
    c.fillStyle = '#264b87'
    c.fillRect(6, 6, 196, 266)
    ink(c, '안전한 자전거 여행', 104, 31, 19, '#ffdf80', 179)
    ink(c, '다섯 가지 약속', 104, 56, 20, '#ffdf80', 178)
    const rows = [
      '안전모를 써요',
      '오른쪽으로 달려요',
      '보행자를 배려해요',
      '신호를 지켜요',
      '어두울 땐 불을 켜요',
    ]
    rows.forEach((line, i) => {
      const y = 92 + i * 32
      c.beginPath()
      c.arc(24, y, 10, 0, tau)
      c.strokeStyle = '#b6d6e7'
      c.stroke()
      ink(c, String(i + 1), 24, y, 13, '#fff', 14)
      ink(c, line, 113, y, 15, '#f3f0e1', 149, 550)
    })
  })(p, w, w * 1.34)
}

function placard(k: CenterKit, stamp: Station, edge: number, h: number, beveled: boolean) {
  const { b, d } = k
  const open = stamp.stamp === 3
  const label =
    (
      {
        1: '아라 서해갑문',
        2: '아라 한강갑문',
        4: '뚝섬 전망 콤플렉스',
        12: '충주 탄금대',
        13: '수안보 온천',
        14: '이화령 고개 휴게소',
        15: '문경 불정역',
        16: '상주 상풍교',
        25: '양산 물문화관',
        26: '낙동강하구둑',
      } as Record<number, string>
    )[stamp.stamp ?? 0] ?? stamp.name
  const title = k.signs.print(580, 100, (c) => {
    const grad = c.createLinearGradient(0, 0, 0, 100)
    grad.addColorStop(0, open ? '#941c24' : '#17232b')
    grad.addColorStop(1, open ? '#b83237' : '#344045')
    c.fillStyle = grad
    c.fillRect(0, 0, 580, 100)
    ink(c, '자전거길  종주', 290, 23, 26, '#f4f0d9', 310)
    c.font = '730 47px Pretendard, sans-serif'
    const left = c.measureText(label).width,
      right = c.measureText(' 인증센터').width
    c.save()
    c.translate(290, 0)
    c.scale(Math.min(1, 512 / (left + right)), 1)
    ink(c, label, -right / 2, 69, 47, open ? '#ffffff' : '#f7d672', left + 2, 730)
    ink(c, ' 인증센터', left / 2, 69, 47, '#faf6ec', right + 2, 730)
    c.restore()
  })
  const span = edge * 2
  b.box(casing, v(0, h - 0.113), span, 0.226, span)
  if (beveled) {
    // The corner caps, not a domed roof, bevel all four top edges.
    b.box(scarlet, v(0, h + 0.026), span - 0.095, 0.052, span - 0.095)
    b.box(scarlet, v(0, h + 0.067), span - 0.17, 0.04, span - 0.17)
    for (const s of [-1, 1]) {
      b.beam(
        scarlet,
        v(-edge + 0.083, h + 0.071, s * (edge - 0.05)),
        v(edge - 0.083, h + 0.071, s * (edge - 0.05)),
        0.089,
        0.046,
      )
      b.beam(
        scarlet,
        v(s * (edge - 0.05), h + 0.071, -edge + 0.083),
        v(s * (edge - 0.05), h + 0.071, edge - 0.083),
        0.089,
        0.046,
      )
      for (const t of [-1, 1]) {
        d.beam(
          scarlet,
          v(t * (edge - 0.014), h - 0.019, s * edge),
          v(t * (edge - 0.103), h + 0.071, s * edge),
          0.03,
          0.046,
        )
        d.beam(
          scarlet,
          v(s * edge, h - 0.025, t * edge),
          v(s * edge, h + 0.071, t * (edge - 0.103)),
          0.03,
          0.046,
        )
      }
    }
  } else {
    b.box(scarlet, v(0, h + 0.018), span + 0.075, 0.043, span + 0.075)
    d.box(bead, v(0, h - 0.012), span + 0.028, 0.011, span + 0.028)
  }
  const off = edge + 0.004
  const w = span - (beveled ? 0.176 : 0.085),
    height = beveled ? 0.168 : 0.155
  for (const s of [-1, 1]) {
    title(v(0, h - (beveled ? 0.051 : 0.113), s * off), w, height, s === 1 ? 0 : Math.PI)
    title(v(s * off, h - (beveled ? 0.051 : 0.113)), w, height, halfPi * s)
  }
  b.box(scarlet, v(0, h - 0.207), span + 0.027, 0.046, span + 0.027)
}

// Yeoju and Haman show replacement booths with an arched fascia,
// solid sheet-metal sides and a side shelf in their field reports.
function openArch(k: CenterKit, s: Station, route: Route) {
  const { b, d, signs } = k
  const scar = 0xdf343c
  b.box(0x6d645e, v(0, 0.032), 1.158, 0.064, 1.044)
  b.box(steel, v(0, 0.071), 1.016, 0.025, 0.995, 0, true)
  d.shadow(v(0, 0.004), 1.29, 1.197, 0, 0.64, 0.204)
  for (const i of [-1, 1]) {
    b.box(casing, v(i * 0.49, 1.086, -0.019), 0.047, 2.077, 0.983)
    b.box(scar, v(i * 0.489, 1.076, 0.478), 0.06, 2.045, 0.042)
    d.box(bead, v(i * 0.46, 0.147), 0.035, 0.119, 0.952)
  }
  b.box(scarlet, v(0, 1.106, -0.479), 0.961, 2.162, 0.04)
  b.box(casing, v(0, 2.214, -0.005), 1.051, 0.273, 1.033)
  d.box(scar, v(0, 2.081, 0.508), 1.072, 0.048, 0.036)
  const cap = (x: number) => 2.436 - 0.253 * x * x
  for (let j = 0; j < 14; j++) {
    const a = 1.064 * (j / 14 - 0.5),
      c = a + 1.064 / 14
    b.beam(scarlet, v(a, cap(a) - 0.034, 0), v(c, cap(c) - 0.034, 0), 1.022, 0.086)
    d.beam(scar, v(a, cap(a), 0.518), v(c, cap(c), 0.518), 0.045, 0.046)
  }
  d.box(bead, v(0, 2.235, 0.516), 0.779, 0.171, 0.027)
  signs.print(520, 97, (c) => {
    c.fillStyle = s.stamp === 9 ? '#1c5292' : '#203348'
    c.fillRect(0, 0, 520, 97)
    ink(c, '자전거길 종주', 260, 20, 24, '#eee9cd', 260)
    ink(c, s.name + ' 인증센터', 260, 65, 43, '#fff', 453)
  })(v(0, 2.235, 0.533), 0.736, 0.144)
  d.box(0xa33538, v(-0.112, 1.426, -0.425), 0.651, 0.856, 0.046)
  diagram(k, s, route)(v(-0.112, 1.438, -0.397), 0.544, 0.721)
  d.box(scar, v(0, 1.019, -0.398), 0.926, 0.044, 0.066)
  for (const y of [1.344, 1.604]) {
    d.box(0xfbede3, v(0.344, y, -0.384), 0.187, 0.139, 0.011)
    for (let i = 0; i < 4; i++) d.box(0x638290, v(0.345, y - 0.044 + i * 0.026, -0.376), 0.154, 0.009, 0.003)
  }
  b.box(scarlet, v(0.307, 0.982, -0.161), 0.351, 0.036, 0.541)
  d.box(0xf9eee1, v(0.317, 1.005, -0.099), 0.249, 0.007, 0.318)
  d.box(0x304c74, v(0.41, 1.039, -0.241), 0.109, 0.081, 0.071, 0.15)
  d.box(0x6b88a0, v(0.41, 1.083, -0.241), 0.101, 0.02, 0.063, 0.15)
  d.bar(chrome, v(0.443, 1.051, -0.214), v(0.454, 1.214, -0.034), 0.004)
  d.bar(0xeeece1, v(0, 2.033), v(0, 2.084), 0.202)
  for (let j = -8; j <= 8; j++) d.box(0xb9b8b0, v(0.052 * j, 0.085), 0.008, 0.004, 0.924, 0, true)
}

export function cabinet(k: CenterKit, s: Station, route: Route) {
  const id = s.stamp
  const { cabinet: style, feature } = id
    ? centerPhoto(id)
    : { cabinet: 'flat', feature: '오천 자전거길 진입로' }
  const bevel = style === 'chamfer',
    bare = style === 'open',
    wide = style === 'louvre'
  const door = !(bare || wide)
  const edge = wide ? 0.619 : bare ? 0.536 : bevel ? 0.531 : 0.508
  const r = edge - 0.041
  const h = wide ? 2.306 : bare ? 2.336 : bevel ? 2.365 : 2.346
  const { group, b, d, signs } = k
  group.userData.cabinet = style
  group.userData.stamp = id
  group.userData.landmark = feature
  if (style === 'arch') return openArch(k, s, route)
  const bottom = bare ? 0.122 : 0.078,
    mid = 1.091,
    top = h - 0.231,
    inside = r * 2 - 0.053
  const pane = (x: number, y: number, z: number, w: number, height: number, yaw = 0) => {
    const m = piece(
      k.close,
      new T.PlaneGeometry(w, height),
      style === 'park' || id === 11 ? shade : glass,
      v(x, y, z),
    )
    m.rotation.y = yaw
    m.castShadow = false
  }
  b.shadow(v(), edge * 2 + 0.055, edge * 2 + 0.08, 0, 0.83, 0.164)
  if (!bare) b.box(bevel ? 0x777475 : 0x755241, v(0, 0.026), 2 * edge + 0.042, 0.052, 2 * edge + 0.042)
  b.box(bare ? scarlet : casing, v(0, bottom - 0.022), 2 * edge, 0.044, 2 * edge)
  for (let i = 0; i < 8; i++) {
    const w = inside / 8
    d.box(bare ? 0xac3842 : surfaces.deck, v(0, bottom + 0.004, w * (i - 3.5)), inside, 0.019, w - 0.003)
  }
  for (const a of [-1, 1]) {
    for (const q of [-1, 1]) {
      const x = a * r,
        z = q * r
      if (bare) {
        d.bar(casing, v(x, 0, z), v(x, bottom, z), 0.024)
        d.bar(scarlet, v(x, 0, z), v(x, 0.014, z), 0.065)
      }
      b.box(scarlet, v(x, (bottom + top) / 2, z), 0.071, top - bottom + 0.02, 0.071)
      d.box(casing, v(x + a * 0.033, (bottom + top) / 2, z + q * 0.033), 0.014, top - bottom, 0.014)
      d.box(bead, v(x - a * 0.033, (bottom + top) / 2, z - q * 0.034), 0.012, top - bottom, 0.012)
      d.box(casing, v(x, top - 0.033, z), 0.079, 0.068, 0.079)
      if (bevel) {
        d.box(steel, v(x + a * 0.047, 0.014, z + q * 0.04), 0.115, 0.023, 0.111, 0, true)
        d.bar(steel, v(x + a * 0.076, 0.018, z + q * 0.064), v(x + a * 0.076, 0.033, z + q * 0.064), 0.011)
      }
    }
    b.box(scarlet, v(a * r, mid), 0.068, 0.081, inside)
    b.box(casing, v(a * r, bottom + 0.057), 0.062, 0.087, inside)
    const div = bevel ? 2 : bare ? 1 : 3
    for (let i = 1; i < div; i++) {
      const q = inside * (i / div - 0.5)
      d.box(casing, v(a * r, (bottom + top) / 2, q), 0.032, top - bottom, 0.026)
      d.box(scarlet, v(a * (r + 0.021), (bottom + top) / 2, q), 0.014, top - bottom, 0.019)
    }
    pane(a * r, (bottom + top) / 2, 0, inside, top - bottom, a * halfPi)
    if (!bevel && !bare) {
      for (let i = 0; i < 4; i++) {
        const y = top - 0.024 - i * 0.043
        d.box(bead, v(a * r, y), 0.063, 0.043, inside)
        d.box(scarlet, v(a * (r + 0.035), y + 0.009), 0.034, 0.026, inside)
        d.box(casing, v(a * (r + 0.008), bottom + 0.057 + i * 0.029), 0.061, 0.017, inside)
      }
    }
  }
  b.box(scarlet, v(0, mid, -r), inside, 0.081, 0.067)
  b.box(casing, v(0, bottom + 0.057, -r), inside, 0.085, 0.067)
  if (!bare)
    for (const x of [-0.152, 0.152]) d.box(casing, v(x, (bottom + top) / 2, -r), 0.026, top - bottom, 0.029)
  pane(0, (bottom + top) / 2, -r, inside, top - bottom, Math.PI)
  placard(k, s, edge, h, bevel)

  // Worktop, stamp handle, tether, stamp pad, centre pin and the round
  // downlight remain visible through both door panels and the side panes.
  b.box(0x70503a, v(0, 1.01, -r + 0.196), inside, 0.049, 0.388)
  b.box(0x553c2d, v(r * 0.64, (1 + bottom) * 0.5, -r + 0.181), 0.139, 1 - bottom, 0.321)
  b.box(0x513e2e, v(0, 1.58, -r + 0.067), 0.526, bare ? 0.59 : 0.921, 0.055)
  d.box(0x2e3835, v(0.162, 1.05, -r + 0.25), 0.155, 0.032, 0.096)
  d.box(0x832836, v(0.162, 1.068, -r + 0.25), 0.131, 0.007, 0.072)
  d.box(0xe9e4d4, v(-0.198, 1.041, -r + 0.201), 0.183, 0.011, 0.222, 0.13)
  d.bar(0x99412d, v(0, 1.034, -r + 0.171), v(0, 1.052, -r + 0.171), 0.048)
  d.bar(0x3e2117, v(0, 1.052, -r + 0.171), v(0, 1.101, -r + 0.171), 0.02)
  d.bar(0x612b22, v(0, 1.101, -r + 0.171), v(0, 1.142, -r + 0.171), 0.033)
  d.bar(chrome, v(0.02, 1.112, -r + 0.171), v(0.075, 1.048, -r + 0.151), 0.0028)
  d.bar(chrome, v(0.075, 1.048, -r + 0.151), v(0.12, 1.132, -r + 0.09), 0.0028)
  d.bar(0x979491, v(0, top - 0.029), v(0, top), 0.117)
  d.bar(0xe7e0c8, v(0, top - 0.041), v(0, top - 0.025), 0.097)
  const map = diagram(k, s, route)
  map(v(0, 1.576, -r + 0.098), 0.502, 0.55)
  if (!bare) map(v(r - 0.041, 1.61, -0.046), 0.369, 0.408, -halfPi)

  if (id === 3) {
    signs.print(270, 168, (c) => bike(c, '#ffc42a'))(v(0, 1.213, -r + 0.13), 0.743, 0.463)
    for (const i of [-1, 1]) {
      d.box(0xf6f4eb, v(0.298 * i, 1.733, -r + 0.132), 0.25, 0.214, 0.017)
      for (let j = 0; j < 5; j++)
        d.box(0x637c85, v(0.298 * i, 1.78 - j * 0.03, -r + 0.144), 0.212, 0.008, 0.007)
    }
  }
  if (door) {
    const w = 2 * r - 0.068,
      y0 = bottom + 0.006,
      y1 = top + 0.002
    const angle = 0
    // Dark rubber stop behind the seals. In sunlight even a millimetre
    // of unsealed frame lets a full bright sky pixel through the jamb.
    for (const side of [-1, 1])
      d.box(bead, v(side * (r - 0.033), (top + bottom) * 0.5, r - 0.037), 0.058, top - bottom, 0.018)
    d.box(bead, v(0, top - 0.004, r - 0.037), inside, 0.042, 0.018)
    d.box(bead, v(0, bottom + 0.007, r - 0.037), inside, 0.036, 0.018)
    const pos = (x: number, y: number, z = 0) =>
      v(
        w * 0.5 + (x - w * 0.5) * Math.cos(angle) + z * Math.sin(angle),
        y,
        r - (x - w * 0.5) * Math.sin(angle) + z * Math.cos(angle),
      )
    const part = (
      color: number | T.Material,
      x: number,
      y: number,
      ww: number,
      hh: number,
      dep: number,
      z = 0,
    ) => b.box(color, pos(x, y, z), ww, hh, dep, angle)
    pane(...pos(0, (y0 + y1) * 0.5).toArray(), w, y1 - y0, angle)
    for (const j of [-1, 1]) {
      part(scarlet, j * (w / 2 - 0.025), (y0 + y1) / 2, 0.05, y1 - y0, 0.059)
      part(bead, j * (w / 2 - 0.05), (y0 + y1) / 2, 0.011, y1 - y0, 0.039)
      const cy = j < 0 ? y0 + 0.039 : y1 - 0.039
      part(casing, 0, cy, w, 0.078, 0.063)
      d.bar(chrome, pos(w / 2 + 0.003, cy - 0.027, 0.043), pos(w / 2 + 0.003, cy + 0.063, 0.043), 0.012)
      const y = mid + 0.201 + j * 0.172
      d.bar(chrome, pos(-w / 2 + 0.032, y, 0.03), pos(-w / 2 + 0.032, y, 0.091), 0.011)
      d.box(steel, pos(-w / 2 + 0.032, y, 0.034), 0.026, 0.067, 0.012, angle, true)
    }
    d.bar(chrome, pos(-w / 2 + 0.032, mid + 0.02, 0.093), pos(-w / 2 + 0.032, mid + 0.383, 0.093), 0.014)
    part(scarlet, 0, mid, w, 0.098, 0.067)
    if (style === 'park') {
      for (const s of [-1, 1]) part(casing, s * 0.143, (y0 + y1) / 2, 0.025, y1 - y0, 0.042)
    } else if (id !== 20) safety(k, pos(0, 1.61, 0.012), id === 26 ? 0.305 : 0.343)
    if (id === 19)
      signs.label('무인인증센터', '#fff', '#293137', 240, 52)(pos(0.11, 1.311, 0.015), 0.329, 0.072)
    if (id === 26) certificationBadge(k, pos(0, 1.263, 0.019), 0.61, true)
    if (id === 21)
      signs.label('강정고령보  안내', '#365676', '#f0eee5', 272, 90)(pos(0, 1.318, 0.014), 0.43, 0.145)
  }
  if (id === 10) {
    d.box(0x3d4346, v(0, h + 0.166, 0.406), 0.46, 0.28, 0.038)
    certificationBadge(k, v(0, h + 0.174, 0.428), 0.79)
  }
}
