import { solid, surfaces } from './assets'
import { v } from './geometry'
import { type CenterKit, ink } from './center-kit'
import { cycleStand, garden, parkedCycle, seat } from './center-fittings'

// The shop, solar rack and gravel run-up occupy the long side of the
// mapped bicycle rest area. OSM 547277731, projected envelope 19.7 × 8.1 m.
// The wall on the river side cannot be seen in the source photograph.
const pane = solid(0x315057, 0.207, 0.439)
pane.userData = { variant: 'binae-panes', glazing: 'station' }
const frame = 0xbabfbe,
  graphite = 0x3c4248
const roof = solid(0x2a3945, 0.336, 0.667)
export function binaeCafe(k: CenterKit) {
  const { b, d, signs } = k
  k.floor(surfaces.chipseal, 0, 7.186, 29.63, 27.898, -0.077, 3.68)
  // The grocery shares an access with the road but sits upstream of
  // the stamp pin. Project a second entrance from its own frontage.
  k.apron(surfaces.chipseal, -8.419, 8.419, 21.135, -0.077, 3.68)
  k.floor(surfaces.concrete, 0, 0, 20.86, 8.882, 0.003, 3.411)
  b.box(0xe5ded1, v(0, 1.749), 19.641, 3.499, 8.032)
  b.box(0xc3bfaf, v(0, 0.137), 19.823, 0.269, 8.124)
  b.box(graphite, v(0, 3.593), 19.956, 0.884, 8.376)
  for (let i = 0; i < 113; i++) d.box(0x222b35, v(-9.871 + 0.1762 * i, 3.593, 4.206), 0.023, 0.824, 0.049)
  for (const x of [-7.57, -4.09, 3.554, 7.23]) {
    b.box(pane, v(x, 1.732, 4.048), 2.47, 1.279, 0.092)
    for (const s of [-1, 1]) {
      d.box(frame, v(x, 1.732 + s * 0.655, 4.066), 2.573, 0.053, 0.119)
      d.box(frame, v(x + s * 1.247, 1.732, 4.074), 0.045, 1.347, 0.104)
    }
    d.box(frame, v(x + 0.211, 1.734, 4.121), 0.039, 1.277, 0.048)
    d.box(0x545854, v(x, 2.433, 4.168), 2.506, 0.078, 0.334)
  }
  b.box(pane, v(0, 1.269, 4.054), 2.596, 2.538, 0.158)
  for (const x of [-1.312, -0.521, 0.37, 1.302]) d.box(frame, v(x, 1.276, 4.143), 0.054, 2.579, 0.072)
  for (const y of [0.052, 1.115, 1.993, 2.551]) d.box(frame, v(0, y, 4.144), 2.657, 0.052, 0.074)
  d.box(frame, v(0.279, 1.23, 4.212), 0.036, 0.533, 0.042)
  signs.label('비 내 쉼 터', '#eff7f7', '', 251, 58)(v(-0.896, 1.578, 4.154), 0.657, 0.143)
  b.box(0x124975, v(0, 3.64, 4.293), 2.94, 0.958, 0.288)
  signs.print(376, 125, (c) => {
    c.fillStyle = '#16588c'
    c.fillRect(0, 0, 376, 125)
    ink(c, '비 내 쉼 터', 188, 47, 47, '#fff', 293)
    ink(c, 'Coffee   &   Restaurant', 188, 94, 17, '#efcb75', 284)
  })(v(0, 3.64, 4.442), 2.912, 0.948)
  k.floor(surfaces.pavers, 0, 5.862, 2.821, 3.445, -0.015, 1.867)
  k.floor(surfaces.canalFoot, 4.174, 5.398, 4.767, 2.43, -0.033)
  seat(k, 3.829, 5.946, 1.969, -0.03)
  seat(k, 3.829, 4.701, 1.969, -0.03)
  for (const x of [3.181, 4.474]) b.box(graphite, v(x, 0.328, 5.305), 0.083, 0.707, 0.602)
  b.box(surfaces.deck, v(3.829, 0.724, 5.352), 2.12, 0.091, 0.754)
  for (const s of [-1, 1])
    d.beam(0x8d603b, v(-1.45, -0.061, 5.615 + 0.283 * s), v(-1.45, 0.861, 5.614), 0.531, 0.097)
  signs.label('비내섬', '#eee3bf', '#302b2a', 156, 61)(v(-1.44, 0.563, 5.791), 0.381, 0.139, 0, -0.308)
  // The tilted photovoltaic panels cast a continuous shadow. Ribs,
  // tie rods, and outdoor compressor fans are omitted at long range.
  for (let i = 0; i < 6; i++) {
    const x = -9.827 + i * 3.925
    for (const z of [-3.462, 3.462]) b.bar(frame, v(x, 3.603, z), v(x, 5.738 + z * 0.186, z), 0.084, true)
    b.beam(frame, v(x, 4.995, -3.987), v(x, 6.481, 3.987), 0.069, 0.113)
    if (i < 5) {
      d.bar(frame, v(x, 4.204, 3.464), v(x + 3.922, 6.357, 3.464), 0.039)
      d.bar(frame, v(x, 6.357, 3.464), v(x + 3.922, 4.214, 3.464), 0.039)
    }
  }
  for (let i = 0; i < 17; i++) {
    const x = -9.818 + i * 1.23
    if (i < 16) b.beam(roof, v(x + 0.613, 5.026, -3.964), v(x + 0.613, 6.521, 4.062), 1.213, 0.067)
    d.beam(frame, v(x, 5.056, -3.958), v(x, 6.562, 4.07), 0.041, 0.052)
  }
  for (let i = 0; i <= 5; i++) d.box(frame, v(0, 5.083 + i * 0.299, -3.947 + i * 1.598), 19.767, 0.044, 0.041)
  for (const x of [-3.48, 2.953]) {
    b.box(0xcecbc4, v(x, 4.373, 3.201), 0.905, 0.672, 0.488)
    d.bar(0x6c716c, v(x - 0.113, 4.378, 3.441), v(x - 0.113, 4.378, 3.496), 0.507)
    for (let j = 0; j < 8; j++) d.box(frame, v(x - 0.113, 4.176 + j * 0.057, 3.503), 0.381, 0.023, 0.026)
  }
  cycleStand(k, -6.452, 6.196, 7, -0.076)
  parkedCycle(k, -6.26, 6.416, -0.074, 0.02)
  garden(k, 9.882, 5.186, 7, -0.08, 0.525, 0.883)
  for (const x of [-12.802, 12.615])
    b.model('sugar-maple2', v(x, -0.111, 6.797), 6.918, x, 0xc4c896, true, 1.134)
  b.model('family-sedan2', v(9.873, -0.071, 10.127), 1.541, 2.713, 0xd2c5b4, true)
  d.shadow(v(9.873, -0.068, 10.127), 2.123, 4.336, 2.713)
}
