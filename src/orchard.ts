import * as T from 'three'
import { insideField } from './fields'
import { type Ground } from './terrain'
import { type Batch, v } from './geometry'
import { random } from './route'

type Crown = (
  x: number,
  y: number,
  z: number,
  key: number,
  height: number,
  width: number,
  colour: number,
  tint: number,
  nearLimit?: number,
) => void
// Fit low-trained fruit trees to the principal axis of the field. These
// rows illustrate an orchard. They are not measurements of individual trees.
export function* orchards(ground: Ground, b: Batch, high: boolean, place: Crown) {
  const { x: ox, y: oy, z: oz } = b.root.position
  const reach = high ? 260 : 190,
    limit = high ? 26 : 17
  let work = 0
  for (const field of ground.farms.fields) {
    if (field.kind !== 3) continue
    const { angle, seed, x0, x1, z0, z1 } = field
    const s = Math.sin(angle),
      c = Math.cos(angle)
    const ax = (x0 + x1) * 0.5,
      az = (z0 + z1) * 0.5
    let length = 0,
      width = 0
    const pts = field.rings[0]
    for (let i = 0; i < pts.length; i += 2) {
      const u = pts[i] - ax,
        w = pts[i + 1] - az
      length = Math.max(length, Math.abs(u * c + w * s))
      width = Math.max(width, Math.abs(u * s - w * c))
    }
    const pitch = 3.72 + (seed % 17) * 0.057,
      spacing = 2.66 + (seed % 13) * 0.046
    const n = Math.floor((2 * width - 0.92) / pitch),
      m = Math.floor((2 * length - 0.74) / spacing)
    const trained = (seed & 3) !== 0
    for (let i = 0; i < n; i++) {
      const d = (i - n * 0.5 + 0.5) * pitch
      let previous: T.Vector3 | undefined
      for (let k = 0; k < m; k++) {
        if (++work % 100 === 0) yield
        const r = random(seed ^ Math.imul(i + 1, 701777) ^ Math.imul(k + 1, 335239))
        const along = (k - m * 0.5 + 0.5) * spacing + (r() - 0.5) * 0.33
        const lateral = d + (r() - 0.5) * 0.19
        const x = ax + c * along + s * lateral,
          z = az + s * along - c * lateral
        const dx = x - ox,
          dz = z - oz
        const last = previous
        previous = undefined
        const d2 = dx * dx + dz * dz
        if (d2 > reach * reach || !insideField(field, x, z) || ground.buildings.near(x, z, 1.48)) continue
        const info = ground.near(x, z)
        if (info.closest && info.distance < ground.route.half(info.closest.station) + 2.46) continue
        if (
          ground.connections.occupies(x, z, 1.23) ||
          ground.reserved(x, z, 1.47) ||
          ground.planted.near(x, z, 2.8) ||
          ground.route.atlas.sample(x, z).bank < 1.4
        )
          continue
        const h = 2.12 + 1.13 * r(),
          wide = 0.89 + 0.25 * r(),
          y = ground.onMesh(x, z) - 0.092
        const tint = 0.68 + 0.36 * r(),
          key = trained ? 1 : 2
        const near = d2 < (146 + limit) ** 2 && info.distance < limit + 4
        if (near) {
          const p = v(dx, y - oy, dz)
          b.model(
            trained ? 'sugar-maple2' : 'plane-tree2',
            p,
            h,
            r() * 6.28,
            new T.Color(0xb1c473).multiplyScalar(tint),
            true,
            wide,
            0.09 * (r() - 0.5),
            limit,
          )
          if (trained) {
            const post = p.clone().add(v(c * 0.33, 0, s * 0.33))
            const tip = post.clone().add(v(0, 2.61))
            if (k % 2 === 0)
              b.detailBox(0xb7b6a7, post.clone().lerp(tip, 0.5), 0.067, 2.61, 0.067, -angle, 33)
            if (last && Math.abs(last.y - tip.y) < 0.54) b.bar(0x6b7266, tip, last, 0.012)
            previous = tip
          }
        }
        place(x, y, z, key, h, wide, tint, -0.25 + 0.69 * r(), near ? limit : 0)
        ground.farms.stats.orchard++
      }
    }
  }
}
