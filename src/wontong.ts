import * as T from 'three'
import { canvasTexture, solid } from './assets'
import { Batch, surface, v } from './geometry'
import { random, type Route } from './route'
import type { Ground } from './terrain'

// OSM shares one centreline for this part of the road and the two
// approaches. The strip between them is interpolated in tools/wontong.py.
export const junction = { start: 225769.688, end: 225894.37, stop: 225942.02, road: 56023768 }
export const isApron = (way: { start: number; end: number }) =>
  Math.abs(way.start - junction.start) < 0.01 && Math.abs(way.end - junction.end) < 0.01

// The mesh only needs one cutout texture for the full run of field netting.
let green: T.MeshStandardMaterial | undefined
function fabric() {
  if (!green) {
    const map = canvasTexture(128, 128, (c) => {
      c.fillStyle = '#087463'
      for (let k = 0; k < 128; k += 8) {
        c.fillRect(k, 0, 3, 128)
        c.fillRect(0, k, 128, 3)
      }
      c.fillStyle = '#278372'
      c.fillRect(0, 0, 128, 3)
      c.fillRect(0, 125, 128, 3)
    })
    map.wrapS = T.RepeatWrapping
    map.wrapT = T.RepeatWrapping
    green = new T.MeshStandardMaterial({ map, roughness: 0.87, alphaTest: 0.41, side: T.DoubleSide })
  }
  return green
}
const dark = solid(0x416052, 0.54, 0.24)
export function fieldBoundary(batch: Batch, track: Route, ground: Ground, start: number, near: boolean) {
  const from = Math.max(start, junction.start + 1)
  const end = Math.min(start + 64, junction.end + 12)
  if (from >= end) return
  const root = batch.root,
    base = root.position
  const verts: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  const value = (d: number, h: number, x = 0) =>
    track
      .frame(d)
      .offset(track.half(d) + 0.49 + x, h)
      .sub(base)
  let j = 0
  for (let d = from; ; d = Math.min(d + 1, end)) {
    const y = 0.835 + 0.026 * Math.sin(d * 1.43) - 0.035 * Math.sin(d * 0.86)
    const sag = 0.058 * Math.sin(d * 0.4)
    verts.push(...value(d, -0.23, sag).toArray(), ...value(d, y, sag).toArray())
    const u = (d - start) / 1.1
    uv.push(u, 0, u, 1)
    if (j) faces.push(j - 2, j, j - 1, j, j + 1, j - 1)
    j += 2
    if (d >= end) break
  }
  surface(root, verts, uv, faces, fabric())
  const rand = random(Math.trunc(start))
  for (let d = Math.ceil(from / 3) * 3; d < end; d += 3) {
    batch.bar(dark, value(d, -0.28), value(d, 0.97), 0.027, true)
    if (near) batch.bar(0x517367, value(d, 0.806), value(Math.min(d + 3, end), 0.806), 0.009)
    for (let row = 0; row < (near ? 3 : 2); row++) {
      const q = value(d + 0.26 * rand(), 0, 2.3 + row * 4.9 + rand() * 0.55)
      const x = base.x + q.x,
        z = base.z + q.z
      if (ground.buildings.near(x, z, 1.5) || ground.connections.occupies(x, z, 1.2)) continue
      q.y = ground.onMesh(x, z) - base.y - 0.17
      const h = 2.2 + rand() * 0.89
      batch.model(
        row === 0 && near ? 'hazel-shrub1' : 'hazel-shrub2',
        q,
        h,
        rand() * 6,
        0xaeba7f,
        near,
        1.17,
        0,
        140,
      )
      if (row === 0 && near) batch.shadow(q.clone().add(v(0, 0.19)), 2.02, 1.96, 0, 0.43, 1.02)
    }
  }
}
