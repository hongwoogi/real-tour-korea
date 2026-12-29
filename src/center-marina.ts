import * as T from 'three'
import { solid, surfaces } from './assets'
import { surface, v, type Finish } from './geometry'
import { type CenterKit, tau } from './center-kit'

// Building 628566353 and fingers 628566372..375, in local metres.
// The public building record gives a 22.6 m height. Berth occupancy,
// rigging and the outline of each sailboat are illustrative.
const navy = 0x243443,
  ivory = 0xe1e3df,
  hand = 0x9aabb3
const hull = new T.MeshStandardMaterial({ color: 0xe4e5e0, roughness: 0.387, side: T.DoubleSide })
const fascia = solid(0x596271, 0.48, 0.37)
const roof = solid(0xb6bfc4, 0.39, 0.41)
const colour = new T.MeshStandardMaterial({ color: 0x17537b, roughness: 0.186, metalness: 0.29 })
colour.userData = { glazing: 'station', variant: 'seoul-marina' }

export function seoulMarina(k: CenterKit) {
  const { group, b, d, signs } = k
  const edge = (i: number, w: number, l: number, h: number) => {
    const a = (tau * i) / 48
    return v(w * Math.cos(a), h, l * Math.sin(a) + 1.29 * Math.sin(2 * a))
  }
  const skin = (h: number, top: number, w: number, l: number, f: Finish, offset = 0) => {
    for (let i = 0; i < 48; i++) {
      const p = edge(i, w, l, (top + h) * 0.5),
        q = edge(i + 1, w, l, (top + h) * 0.5)
      b.beam(f, p, q, 0.533 + offset, top - h)
    }
  }
  const slab = (y: number, rx: number, rz: number, material: T.Material, curved = false) => {
    const xyz: number[] = [0, y, 0],
      uv: number[] = [0, 0],
      ix: number[] = []
    const h = (i: number) => (curved ? 1.576 * Math.sin((tau * i) / 24 - 0.328) : 0)
    for (let i = 0; i <= 48; i++) {
      const p = edge(i, rx, rz, y + h(i))
      xyz.push(...p.toArray())
      uv.push(p.x / 3.21, p.z / 3.21)
      if (i === 0) continue
      ix.push(0, i + 1, i)
      const q = edge(i - 1, rx, rz, y + h(i - 1))
      b.beam(curved ? fascia : hand, q, p, 0.249, curved ? 0.74 : 0.392)
    }
    surface(group, xyz, uv, ix, material).castShadow = true
  }
  k.clear(0, 0, 69, 42)
  skin(-3.22, 0, 26.54, 17.44, 0x52545b)
  slab(0.076, 26.69, 17.51, surfaces.deck)
  skin(0.012, 7.018, 18.484, 11.628, navy)
  skin(1.872, 6.839, 18.78, 11.89, colour)
  slab(6.796, 23.586, 14.617, surfaces.slab)
  skin(6.818, 19.691, 22.358, 13.661, colour)
  for (const y of [7.182, 11.153, 15.202, 19.543]) skin(y, y + 0.298, 22.574, 13.889, 0x303f4f, 0.185)
  for (let i = 0; i < 48; i++) {
    const top = 20.56 + 1.576 * Math.sin((tau * i) / 24 - 0.328)
    const a = edge(i, 22.679, 13.957, 7.101),
      c = edge(i, 22.679, 13.957, top)
    b.bar(0x6a8995, a, c, 0.126, true)
    b.beam(
      colour,
      edge(i, 22.358, 13.661, 19.861),
      edge(i + 1, 22.358, 13.661, 19.861),
      0.53,
      Math.max(0.14, 2 * (top - 19.581)),
    )
    if (i % 3 === 0) b.bar(0xbac5c3, edge(i, 19.722, 12.31, 0.033), edge(i, 21.192, 13.394, 6.568), 0.194)
    const p = edge(i, 26.463, 17.266, 1.168),
      q = edge(i + 1, 26.463, 17.266, 1.168)
    if (i < 7 || i > 17) {
      d.bar(hand, p, q, 0.052)
      d.bar(hand, p.clone().setY(0.135), p, 0.045)
    }
  }
  slab(20.73, 24.916, 15.044, roof, true)
  // The broad silver shell turns down the west end to the lower terrace.
  const arc = (i: number, z: number) => {
    const a = ((Math.PI / 2) * i) / 14
    return v(-15.4 - 11.866 * Math.sin(a), 7.056 + 14.039 * Math.cos(a) + 0.06 * z, z)
  }
  for (let i = 0; i < 14; i++) {
    b.beam(roof, arc(i, 0), arc(i + 1, 0), 18.782, 0.894)
    for (const s of [-1, 1]) b.beam(fascia, arc(i, 9.376 * s), arc(i + 1, 9.376 * s), 0.258, 1.292)
  }
  for (let j = -1; j <= 1; j++) b.bar(fascia, v(-25.611, 0, 5.986 * j), v(-27.271, 7.189, 5.986 * j), 0.423)
  // Access to the embankment and the dry terrace.
  const ramp = (x: number, z: number, width: number, run: number) => {
    const a = v(x, -0.104, z),
      c = v(x, k.bed(x, z + run) - 0.006, z + run)
    b.beam(surfaces.deck, a, c, width, 0.456)
    for (const t of [-1, 1]) {
      const q = v((width * 0.5 - 0.134) * t, 1.32)
      b.bar(hand, a.clone().add(q), c.clone().add(q), 0.049)
      for (let j = 0; j < 7; j++) {
        const p = a
          .clone()
          .lerp(c, j / 7)
          .add(q)
        d.bar(hand, p, p.clone().add(v(0, -1.12)), 0.036)
      }
    }
  }
  ramp(1.379, 13.63, 6.556, 11.89)
  signs.label('SEOUL MARINA', '#f1f1ed', '#283949', 617, 91)(v(0, 8.615, -14.871), 12.3, 1.407, Math.PI)

  const xyz: number[] = [],
    uv: number[] = [],
    tri: number[] = []
  const yacht = (origin: T.Vector3, forward: T.Vector3, i: number) => {
    const size = 0.875 + 0.093 * (i % 4)
    const side = v(-forward.z, 0, forward.x)
    const p = (x: number, y: number, z: number) =>
      origin
        .clone()
        .addScaledVector(side, x * size)
        .addScaledVector(forward, z * size)
        .add(v(0, y * size))
    const yaw = -Math.atan2(forward.z, forward.x)
    const body = (f: Finish, x: number, y: number, z: number, w: number, h: number, l: number) =>
      b.box(f, p(x, y, z), l * size, h * size, w * size, yaw)
    // Each moored hull tapers into a small transom and a raised bow.
    const stations = [
      [-4.19, 0.887, 0.24],
      [-3.274, 1.221, 0.296],
      [-1.184, 1.398, 0.33],
      [1.173, 1.192, 0.447],
      [3.079, 0.756, 0.67],
      [4.574, 0.027, 0.889],
    ]
    for (const [j, [z, r, h]] of stations.entries()) {
      const start = xyz.length / 3
      for (const [x, y] of [
        [-0.55 * r, -1.028],
        [-r, h - 0.137],
        [-r, h],
        [r, h],
        [r, h - 0.137],
        [0.55 * r, -1.028],
      ]) {
        xyz.push(...p(x, y, z).toArray())
        uv.push(x / 3, z / 3)
      }
      if (j === 0) {
        tri.push(start, start + 1, start + 4, start, start + 4, start + 5)
        continue
      }
      for (let k = 0; k < 5; k++) {
        const s = start + k
        tri.push(s - 6, s, s + 1, s - 6, s + 1, s - 5)
      }
    }
    body(0xf3f0e7, 0, 0.646, -0.378, 1.972, 0.675, 3.247)
    body(navy, 0, 0.831, -0.388, 2.028, 0.313, 3.343)
    body(ivory, 0, 1.082, -0.34, 2.053, 0.209, 3.486)
    const cover = [0x224473, 0x882e32, 0x263349, 0xb8ae96][i % 4]
    if (i % 3 !== 1) {
      b.bar(hand, p(0, 0.962, 0.234), p(0, 11.18, 0.234), 0.068)
      b.bar(cover, p(0, 1.653, -3.393), p(0, 1.882, 0.225), 0.123)
      for (const z of [-3.991, 4.316]) d.bar(0x555859, p(0, 0.687, z), p(0, 10.943, 0.234), 0.017)
      for (const x of [-1, 1]) d.bar(hand, p(x, 0.392, 0.247), p(0, 8.101, 0.234), 0.016)
    } else {
      body(cover, 0, 1.448, -1.293, 2.136, 0.125, 2.754)
      for (const s of [-1, 1]) b.bar(hand, p(s, 0.313, -2.422), p(s, 1.437, -2.122), 0.051)
    }
    for (const s of [-1, 1]) d.bar(hand, p(s * 0.799, 0.862, 2.821), p(0, 1.229, 4.288), 0.026)
  }
  let count = 0
  for (const [x, z, x1, z1] of [
    [-34.4, -10.3, -42, -18.1],
    [-6.4, -23, -12.5, -41.7],
    [21.7, -18.1, 26.9, -37.3],
    [49.6, -7.1, 56.4, -23.3],
  ]) {
    const start = v(x, -0.317, z),
      end = v(x1, -0.317, z1)
    const along = end.clone().sub(start).normalize(),
      across = v(-along.z, 0, along.x)
    const foot = start.clone().addScaledVector(along, -8.677)
    b.beam(surfaces.deck, foot, end, 1.664, 0.416)
    b.beam(navy, foot.clone().add(v(0, -0.24)), end.clone().add(v(0, -0.24)), 1.768, 0.314)
    for (const s of [-1, 1]) {
      if (x > 44 && s < 0) continue
      const line = across.clone().multiplyScalar(s)
      const slots = x < -30 ? 2 : 4
      for (let j = 0; j < slots; j++) {
        const root = start.clone().lerp(end, (j + 0.45) / slots)
        if (!((x === 21.7 || x === 49.6) && j === 2))
          yacht(root.clone().addScaledVector(line, 6.014).add(v(0, -0.194)), line, count++)
        const q = start.clone().lerp(end, j / slots)
        b.bar(hand, q.clone().add(v(0, -0.16)), q.clone().add(v(0, 0.66)), 0.093)
        if (j % 2 === 0) b.beam(surfaces.deck, q, q.clone().addScaledVector(line, 7.899), 0.896, 0.297)
      }
    }
  }
  const berthed = surface(group, xyz, uv, tri, hull)
  berthed.name = '계류 중인 요트'
  berthed.castShadow = true
  // Low floating concourse between the fingers.
  const walkway = [
    [-54, 1.06],
    [-34.4, -10.3],
    [-19.94, -19.95],
    [-6.4, -23],
    [3.327, -23.2],
    [21.7, -18.1],
    [31.65, -6.64],
    [49.6, -7.1],
    [71.144, 4.847],
  ]
  for (let i = 1; i < walkway.length; i++) {
    const [x, z] = walkway[i - 1],
      [a, t] = walkway[i]
    b.beam(surfaces.deck, v(x, -0.337, z), v(a, -0.337, t), 2.598, 0.422)
    b.beam(navy, v(x, -0.723, z), v(a, -0.723, t), 2.749, 0.414)
  }
}
