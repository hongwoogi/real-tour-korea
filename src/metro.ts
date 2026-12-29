import * as T from 'three'
import { Batch, piece, v, type Finish } from './geometry'
import { surfaces } from './assets'
import { type Building } from './atlas'
import { metroName } from './sites'
import { lettering } from './landmarks'

const glass = new T.MeshStandardMaterial({ color: 0x243840, roughness: 0.23, metalness: 0.51 })
glass.userData.variant = 'station-glass'
glass.userData.glazing = 'station'

// Busan Line 2. The long walls follow the two sides of the mapped outline,
// including the taper at Geumgok. The entrance wing is only on the east.
// The register supplies overall height. Platform, plinth and panel spacing
// are estimates, with a common datum per station to avoid jumping between tiles.
export function metroStation(b: Building, batch: Batch, distanceSq: number) {
  const [ring, dm] = b
  const name = metroName(ring)
  if (!name) return false
  const geum = name === '금곡역'
  const point = (i: number) => v(ring[i * 2] / 2, 0, ring[i * 2 + 1] / 2)
  const [a, d, c, e] = (geum ? [0, 1, 2, 3] : [1, 0, 3, 2]).map(point)
  const start = a.clone().lerp(d, 0.5),
    end = e.clone().lerp(c, 0.5)
  const origin = start.clone().lerp(end, 0.5)
  const half = start.distanceTo(end) * 0.5
  const along = end.sub(start).normalize(),
    east = v(along.z, 0, -along.x)
  const yaw = Math.atan2(along.x, along.z)
  const left = d.sub(a).dot(east) / 2,
    right = c.sub(e).dot(east) / 2
  const width = (s: number) => T.MathUtils.lerp(left, right, (s + half) / (half * 2))
  const slope = Math.atan2(right - left, half * 2)
  const root = batch.root
  const base = geum ? 8.8 : 8.3
  origin.y = base
  origin.sub(root.position)
  const pos = (x: number, h: number, s: number) =>
    origin.clone().addScaledVector(east, x).addScaledVector(along, s).add(v(0, h))
  const box = (
    finish: Finish,
    x: number,
    h: number,
    s: number,
    w: number,
    t: number,
    l: number,
    metal = false,
  ) => {
    batch.box(finish, pos(x, h, s), w, t, l, yaw, metal)
  }
  const H = dm * 0.1
  const near = distanceSq < 395 ** 2
  const roof = H - 0.82
  const low = geum ? 3.76 : 5.16
  const bays = geum ? 16 : 18,
    step = (half * 2) / bays
  const frame = 0x9ba9ae,
    aluminium = 0xc5cbce,
    shadow = 0x293334
  const blue = glass
  const depth = Math.min(left, right)
  // Recess the end walls behind the openings where the rails enter.
  box(surfaces.formwork, 0, -2.1, 0, depth * 2 - 0.2, 5.3, half * 2)
  box(shadow, 0, roof * 0.5, 0, depth * 2 - 0.48, roof, half * 2 - 5)
  for (const sign of [-1, 1]) {
    const s = sign * half,
      w = width(s)
    box(shadow, 0, low + 2.41, s - sign * 2.14, 2 * w, 5.2, 0.28)
    box(frame, 0, (roof + low + 4.92) / 2, s, w * 2.02, roof - low - 4.92, 0.22, true)
    box(aluminium, 0, roof - 0.34, s, w * 2 + 0.86, 0.77, 0.5, true)
    for (const edge of [-1, 1]) {
      box(0x738285, edge * (w - 1.11), (low + 4.92) * 0.5, s, 2.19, low + 4.92, 0.34, true)
      box(frame, edge * (w - 0.19), (roof - 1) * 0.5, s, 0.58, roof + 1, 0.62, true)
    }
  }
  // Three shallow slopes, with ridges spanning the length of the station.
  const cap = depth * 0.32
  box(0xc3c6c8, 0, H - 0.115, 0, cap * 2, 0.23, half * 2 + 1.01, true)
  for (const side of [-1, 1]) {
    const run = (
      f: Finish,
      out: number,
      y: number,
      s: number,
      t: number,
      h: number,
      l: number,
      metal = false,
    ) => {
      batch.box(f, pos(side * (width(s) + out), y, s), t, h, l, yaw + side * slope, metal)
    }
    for (const sign of [-1, 1]) {
      const s = sign * half * 0.5,
        l = width(s) + 0.86
      batch.beam(0xb1bbc0, pos(cap * side, H - 0.15, s), pos(l * side, roof - 0.13, s), half + 0.78, 0.25)
    }
    run(0x293032, 0.14, roof - 0.62, 0, 0.8, 0.36, half * 2 + 1.45)
    run(aluminium, 0.31, roof - 0.07, 0, 1.02, 1.03, half * 2 + 1.5, true)
    run(0xd9e0e1, 0.41, roof + 0.42, 0, 1.03, 0.117, half * 2 + 1.51, true)
    run(surfaces.pier, -0.21, -1.63, 0, 0.57, 4.7, half * 2)
    run(0x555953, 0.04, 0.72, 0, 0.21, 0.18, half * 2, true)
    if (geum) {
      run(blue, -0.21, (low + 0.65) / 2, 0, 0.38, low - 0.65, half * 2, true)
      run(glass, -0.21, (roof + low) / 2, 0, 0.38, roof - low, half * 2, true)
      run(0x617985, 0.045, low, 0, 0.44, 0.34, half * 2, true)
      run(0x718698, 0.0, low + 3.45, 0, 0.17, 0.15, half * 2, true)
      run(frame, 0.065, low + 3.28, 0, 0.16, 0.069, half * 2, true)
    } else {
      run(0x9b9ea2, -0.29, roof * 0.5, 0, 0.46, roof, half * 2, true)
      run(0x48565e, 0.012, low - 0.48, 0, 0.23, 0.4, half * 2, true)
      run(0x697374, 0.006, 0.98, 0, 0.19, 0.57, half * 2, true)
      run(glass, -0.006, roof - 2.21, 0, 0.094, 3.26, half * 2, true)
      run(0x718183, 0.012, roof - 3.88, 0, 0.27, 0.2, half * 2, true)
      run(0x8a969a, 0.031, low + 3.57, 0, 0.18, 0.11, half * 2, true)
      for (const y of [1.39, 3.83, low + 2.82, low + 4.68, low + 5.79])
        run(0x71787a, -0.014, y, 0, 0.087, 0.032, half * 2, true)
    }
    for (let i = 0; i < bays; i++) {
      const s = -half + (i + 0.5) * step
      if (!geum) {
        if (i % 4 !== 0) {
          run(0x414a4d, 0.01, low + 1.31, s, 0.23, 2.76, step * 0.84)
          run(glass, 0.133, low + 1.34, s, 0.061, 2.45, step * 0.812, true)
          run(0x879398, 0.2, low + 1.35, s, 0.085, 0.13, step * 0.82, true)
        }
        if (i % 3 !== 1) run(glass, 0.04, 2.56, s, 0.13, 1.72, step * 0.75, true)
        run(0xd1d5d4, 0.03, roof * 0.5, s - step * 0.5, 0.35, roof, 0.33, true)
      } else {
        run(frame, 0.136, (low + roof - 0.5) / 2, s - step * 0.5, 0.31, roof - low - 0.5, 0.18, true)
      }
      if (!near) continue
      const panes = geum ? 8 : 6
      for (let j = 0; j < panes; j++) {
        const z = s + (j / panes - 0.5) * step
        const x = side * (width(z) + 0.064)
        const trim = (color: number, y: number, h: number, t: number) => {
          batch.detailBox(color, pos(x, y, z), 0.091, h, t, yaw + side * slope, 172)
        }
        trim(0x909ca1, roof - 0.091, 0.956, 0.043)
        if (geum) {
          trim(j % 2 ? 0x62767e : 0x859599, roof * 0.5, roof - 1.1, j % 2 ? 0.036 : 0.073)
        } else {
          if (i % 4 !== 0 && j) run(0x9fadb0, 0.196, low + 1.31, z, 0.08, 2.53, 0.07, true)
          trim(0x677679, roof - 2.21, 3.29, 0.056)
          if (j % 2 === 0) trim(0x71787a, roof * 0.5, roof - 1.87, 0.029)
        }
      }
      for (const k of [-1, 1]) {
        const z = s + k * step * 0.485
        const y = geum ? low + 0.1 : roof - 3.71
        batch.bar(
          geum ? 0xacb9bb : 0x79878b,
          pos(side * (width(s) + 0.265), y, s),
          pos(side * (width(z) + 0.265), roof - 0.53, z),
          geum ? 0.128 : 0.093,
          true,
          true,
        )
      }
      if (geum && i % 2 === 1) {
        run(0x879697, 0.26, low + 0.15, s, 0.19, 0.35, 0.45)
        run(0x7e8d91, 0.26, roof - 0.45, s, 0.28, 0.6, 0.49)
      }
    }
    if (near) {
      const title = lettering(name, geum ? '금 곡   Geumgok' : '동 원   Dongwon', '#278258', '#f3f5ed', 101)
      for (const z of [-step * 5, 0, step * 5]) {
        const y = geum ? low + 1.46 : roof - 2.23
        run(0x425350, 0.41, y, z, 0.211, 1.34, 6.53, true)
        const face = piece(
          root,
          new T.PlaneGeometry(6.38, 1.246),
          title,
          pos(side * (width(z) + 0.529), y, z),
        )
        face.name = name
        face.rotation.y = yaw + side * (Math.PI / 2 + slope)
      }
    }
  }
  if (!geum) {
    const ext = [5, 6, 7, 8].map((i) => point(i).sub(root.position).sub(origin))
    const x = ext[1].dot(east),
      inside = ext[0].dot(east) - 0.94
    const n = ext[2].dot(along),
      s = ext[1].dot(along)
    const w = x - inside,
      mid = (x + inside) * 0.5
    box(0x9aacb2, mid, 2.48, (n + s) / 2, w, 7.7, s - n, true)
    box(blue, mid, 7.28, (n + s) / 2, w, 2.02, s - n, true)
    box(aluminium, mid, 8.43, (n + s) / 2, w + 0.72, 0.59, s - n + 1.2, true)
    for (let j = 0; j <= 10; j++) box(frame, x, 4.69, n + (s - n) * j * 0.1, 0.39, 6.75, 0.28, true)
  }
  return true
}
