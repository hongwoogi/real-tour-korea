import * as T from 'three'
import { solid, surfaces } from './assets'
import { piece, v } from './geometry'
import { type CenterKit, tau } from './center-kit'
import { garden } from './center-fittings'

// Yeoju city field reports, March and August 2025. The tower is its
// own outline (OSM 973983877) outside the hall (973983878). Distances
// in plan follow those two outlines. Heights follow photo proportions.
const column = 0xd2d6d3,
  white = 0xe4e1d7,
  steel = 0x8c999f
const blue = solid(0x216392, 0.256, 0.436)
blue.userData = { variant: 'yeoju-office', glazing: 'station' }
const railing = solid(0x90afbd, 0.182, 0.485)
const dark = 0x2c3e47
const at = (angle: number, y: number, r = 4.133) => v(Math.sin(angle) * r, y, Math.cos(angle) * r)
function watchtower(k: CenterKit) {
  const { b, d, group } = k
  const h = 34.52,
    step = tau / 12
  piece(group, new T.CylinderGeometry(4.57, 4.642, 1.26, 24), surfaces.pier, v(0, -0.475))
  piece(group, new T.CylinderGeometry(4.161, 4.161, 0.74, 24), 0xaaaaa3, v(0, h + 0.096))
  piece(group, new T.CylinderGeometry(4.265, 4.265, 0.501, 24), 0x8d959a, v(0, h + 3.67))
  b.box(0x788688, v(0, h * 0.5, 0), 2.577, h, 2.397)
  for (const s of [-1, 1]) b.box(blue, v(s * 1.308, h * 0.5), 0.181, h, 1.823)
  for (let i = 0; i < 12; i++) {
    const a = step * i,
      c = a + step
    b.bar(column, at(a, 0), at(a, h + 3.848), 0.207)
    b.bar(steel, at(a, 0), at(a, 0.87), 0.283, true)
    b.beam(blue, at(a, h + 1.961, 4.069), at(c, h + 1.961, 4.069), 0.135, 3.196)
    for (const y of [h + 0.041, h + 3.47]) b.beam(white, at(a, y), at(c, y), 0.296, 0.408)
    d.bar(white, at(a + step / 2, h + 0.32, 3.95), at(a + step / 2, h + 3.414, 3.95), 0.058)
    for (let j = 0; j < 10; j++) {
      const y0 = 0.31 + (j * (h - 0.31)) / 10,
        y1 = 0.31 + ((j + 1) * (h - 0.31)) / 10
      b.bar(column, at(a, y0), at(c, y0), 0.137)
      b.bar(column, at(a, (i + j) % 2 ? y0 : y1), at(c, (i + j) % 2 ? y1 : y0), 0.133)
      d.bar(steel, at(a, y0 - 0.191), at(a, y0 + 0.186), 0.229)
    }
  }
  // The steps wrap around a square glazed lift. The inner flight is
  // short-range detail. The outer frame remains legible across the river.
  const count = 200
  const p = (i: number, h1: number, r: number) => at((tau * i) / 40, 0.15 + ((h + 0.21) * i) / count + h1, r)
  for (let i = 0; i < count; i++) {
    d.beam(0x827f75, p(i, 0, 1.619), p(i, 0, 3.195), 0.508, 0.106)
    d.bar(steel, p(i, 1.048, 3.176), p(i + 1, 1.048, 3.176), 0.048)
    if (i % 3 === 0) d.bar(steel, p(i, 0, 3.176), p(i, 1.048, 3.176), 0.046)
  }
  // Skywalk and ground-level entrance pavilion.
  b.box(0xc6c9c5, v(9.773, 4.335, 0), 12.442, 0.537, 3.049)
  for (const s of [-1, 1]) {
    b.box(railing, v(9.761, 5.149, s * 1.438), 12.542, 1.176, 0.056)
    for (let j = 0; j <= 7; j++) d.box(steel, v(3.792 + 1.726 * j, 5.148, s * 1.436), 0.048, 1.226, 0.063)
  }
  for (const x of [6.53, 12.32]) {
    b.bar(white, v(x, -0.31, 0), v(x, 4.165, 0), 0.273)
    d.shadow(v(x, -0.028, 0), 0.784, 0.635)
  }
  b.box(blue, v(0.184, 1.932, -4.357), 5.821, 3.922, 2.585)
  for (let j = -3; j <= 3; j++) d.box(steel, v(0.187 + j * 0.954, 1.911, -5.681), 0.047, 3.908, 0.069)
  b.box(white, v(0.184, 3.963, -4.507), 6.328, 0.304, 3.218)
}

function endPavilion(k: CenterKit) {
  const { b, d, group } = k
  const x = 76.891,
    z = -1.093,
    r = 7.21
  // Rising silver shell with an arched recess in the river elevation.
  // The aperture varies with azimuth, including the glazing below it.
  const n = 96
  const q = (a: number, y: number, dr = 0) => v(x + (r + dr) * Math.cos(a), y, z + (r + dr) * Math.sin(a))
  for (let i = 0; i < n; i++) {
    const a = ((i + 0.5) * tau) / n
    const cut = 8.716 * Math.sqrt(Math.max(0, 1 - Math.pow(Math.sin(a) * 1.13, 2)))
    const sill = Math.cos(a) > 0.296 ? cut : 0
    const width = ((r + 0.1) * tau) / n
    if (sill > 0.04) {
      b.box(blue, q(a, sill / 2, -0.294), width, sill, 0.273, Math.PI / 2 - a)
      d.box(0x537481, q(a, sill / 2, -0.113), 0.044, sill, 0.127, Math.PI / 2 - a)
    }
    const roof = 15.88 + Math.cos(a) * 0.961
    b.box(0xd8d8d2, q(a, (roof + sill) / 2), width, roof - sill, 0.298, Math.PI / 2 - a)
    d.box(steel, q(a, roof + 0.003), width, 0.161, 0.352, Math.PI / 2 - a)
    for (let j = 1; j < 9; j++) {
      const y = roof - j * 1.715
      if (y > sill) d.box(0xa7a8a1, q(a, y, 0.143), width, 0.028, 0.033, Math.PI / 2 - a)
    }
  }
  const roof = piece(group, new T.CylinderGeometry(7.145, 7.145, 0.26, 52), 0xa6a7a1, v(x, 15.813, z))
  roof.rotation.z = 0.131
  b.box(white, v(79.44, 8.76, 6.018), 14.722, 0.486, 7.218)
  for (const a of [74.11, 85.92]) b.bar(column, v(a, -0.61, 8.707), v(a, 8.74, 8.707), 0.325)
}
function offices(k: CenterKit) {
  const { b, d, signs } = k
  // Long blue glazed upper floor. Leave a covered passage below it.
  b.box(white, v(43.392, 7.764, 1.128), 56.276, 6.792, 14.151)
  b.box(0x8e948c, v(43.776, 11.258, 1.375), 59.425, 0.351, 19.626)
  b.box(white, v(43.691, 11.012, 1.375), 59.624, 0.261, 19.8)
  b.box(0xbfc5c2, v(43.259, 4.39, 1.176), 57.873, 0.357, 15.776)
  b.box(0x8e9596, v(43.814, 2.101, -1.057), 55.632, 4.202, 10.456)
  for (const x of [23.74, 61.65]) {
    b.box(blue, v(x, 2.034, 6.919), 17.571, 4.392, 5.996)
    b.box(white, v(x, 4.388, 9.541), 18.279, 0.458, 2.167)
    for (let j = -7; j <= 7; j++) d.box(0x467288, v(x + j * 1.22, 2.128, 9.96), 0.055, 4.268, 0.079)
  }
  for (const s of [-1, 1]) {
    const z = s === 1 ? 8.383 : -6.786
    b.box(blue, v(43.541, 7.673, z), 56.819, 6.664, 0.623)
    const dz = z + s * 0.352
    for (let i = 0; i <= 28; i++) d.box(0x64879a, v(15.17 + 2.029 * i, 7.632, dz), 0.053, 6.497, 0.096)
    for (let j = 0; j <= 7; j++) d.box(0x65889c, v(43.545, 4.529 + j * 0.902, dz), 56.846, 0.049, 0.113)
    for (let j = 0; j < 8; j++) {
      const x = 15.657 + j * 7.82
      b.bar(white, v(x, -0.409, dz + s * 0.47), v(x, 4.552, dz + s * 0.47), 0.273)
      if (s < 0) {
        b.bar(white, v(x, 4.465, dz + s * 0.47), v(x, 11.097, dz + s * 0.47), 0.236)
        d.box(steel, v(x, 2.108, -6.39), 0.147, 4.282, 0.13)
      }
    }
  }
  b.box(blue, v(43.146, 2.069, 4.349), 18.994, 4.35, 0.166)
  for (let j = 0; j <= 12; j++) d.box(0x6b8994, v(34.068 + j * 1.501, 2.097, 4.501), 0.075, 4.287, 0.118)
  signs.label('K-water  여주보사업소', '#f3f5fb', '#1465a4', 629, 65)(v(44.393, 9.068, 8.931), 12.861, 1.197)
  signs.label('여주보 문화관', '#f4f8fd', '#2e6491')(v(43.266, 3.426, 4.493), 3.821, 0.683)
  b.box(0xdddbd1, v(15.308, 6.713, 1.052), 1.007, 8.367, 14.239)
  for (const side of [-1, 1]) b.box(white, v(43.097, 10.891, 1.155 + side * 9.624), 59.127, 0.241, 0.395)
}

export function yeojuHall(k: CenterKit) {
  // The bike connection is north-east, 22–28 m outside the local frame.
  // Stop both pavement and landscaping before the actual lane geometry.
  k.floor(surfaces.pavers, 41.727, -0.215, 100.81, 31.23, -0.066, 3.168)
  watchtower(k)
  offices(k)
  endPavilion(k)
  const { b, d } = k
  // Roof capping, transverse ribs and equipment are most visible when
  // approaching from the air. Leave the central roofline low.
  for (const z of [-8.117, 10.817]) {
    b.box(0xb6bdbe, v(43.804, 11.618, z), 59.442, 0.33, 0.145)
    d.box(steel, v(43.804, 11.791, z), 59.64, 0.033, 0.187)
  }
  for (let i = 0; i < 31; i++) d.box(0xbabfc2, v(14.534 + 1.903 * i, 11.445, 1.384), 0.039, 0.033, 18.796)
  for (let i = 0; i < 4; i++) {
    const x = 22.92 + 1.86 * i
    b.box(0x9aa3a4, v(x, 11.816, 1.042), 1.341, 0.778, 1.216)
    d.bar(0x676e72, v(x, 12.21, 1.042), v(x, 12.236, 1.042), 0.852)
  }
  // The river terrace is level whilst the embankment falls to the cycle
  // path. Taper its stair flights to the measured ground at each landing.
  for (const x of [9.966, 41.305, 72.694]) {
    const h = -0.04 - k.bed(x, -18.566)
    const n = Math.max(1, Math.ceil(h / 0.162))
    for (let i = 0; i < n; i++) {
      const hh = h * (1 - i / n)
      const z = -15.82 - ((i + 0.5) * 4.066) / n
      b.box(surfaces.pier, v(x, hh * 0.5 - h - 0.372, z), 4.772, hh + 0.586, 4.066 / n + 0.014)
      d.box(0xece3ce, v(x, hh - h - 0.077, z - 1.581 / n), 4.735, 0.017, 0.034)
    }
    for (const side of [-1, 1]) {
      const u = x + side * 2.304
      b.bar(steel, v(u, 0.863, -15.65), v(u, 0.985 - h, -19.911), 0.064)
      for (let j = 0; j < 4; j++)
        d.bar(
          steel,
          v(u, -0.323 - (h * j) / 3, -15.69 - 1.408 * j),
          v(u, 0.866 + ((0.121 - h) * j) / 3, -15.69 - 1.408 * j),
          0.054,
        )
    }
  }
  for (const x of [1.346, 23.46, 50.311, 60.563, 86.793]) {
    garden(k, x, -14.321, 14, -0.062, 0.65, 1.164)
    b.model('sugar-maple2', v(x, -0.238, -14.798), 4.76 + Math.sin(x), x, 0xbed486, true, 0.791)
  }
  for (const x of [8.147, 20.435, 66.257, 73.422]) {
    b.model('pruned-garden-pine1', v(x, -0.136, 13.349), 4.396, x, 0xb9c490, true, 1.091)
    for (let i = 0; i < 5; i++)
      b.model(
        'juniper-shrub2',
        v(x + 1.133 * i - 2.213, -0.086, 13.991),
        0.872 + 0.34 * Math.cos(i),
        x + 0.84 * i,
        0xb9c388,
        true,
        1.234,
      )
  }
  b.box(blue, v(43.33, 1.883, -6.386), 54.363, 3.303, 0.255)
  for (let i = 1; i < 24; i++) d.box(0x6e8189, v(16.22 + 2.254 * i, 1.87, -6.54), 0.051, 3.371, 0.088)

  for (const [x, z, height] of [
    [2.36, 5.022, 8.911],
    [-5.662, 1.52, 5.613],
    [28.34, -12.28, 6.918],
    [66.177, -13.7, 5.241],
  ]) {
    k.b.model('pruned-garden-pine1', v(x, -0.051, z), height, x, 0xc0ca9c, true, 0.954)
  }
  garden(k, 1.193, 6.55, 15, -0.062, 0.631, 1.014)
  garden(k, 24.643, -11.289, 17, -0.062, 0.658, 0.879)
  garden(k, 59.181, 12.833, 14, -0.062, 0.68, 0.716)
}
