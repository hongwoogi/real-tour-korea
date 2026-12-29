import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { v } from './geometry'
import { tiedHair } from './hair'

// A soft six-panel trail cap. The crown, bill, brim reinforcement and sewn
// tapes share one draw. Coordinates are in the hiker's head joint space.
const patches: T.BufferGeometry[] = []
function panel(cols: number, rows: number, point: (x: number, y: number) => T.Vector3, col: number) {
  const geom = new T.BufferGeometry(),
    positions: number[] = [],
    tri: number[] = [],
    rgb: number[] = []
  const color = new T.Color(col)
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const u = i / cols,
        k = j * (cols + 1) + i
      const p = point(u, j / rows)
      positions.push(p.x, p.y, p.z)
      const tint = 1 + 0.027 * Math.cos(u * 37)
      rgb.push(color.r * tint, color.g * tint, color.b * tint)
      if (j && i) tri.push(k - cols - 2, k - cols - 1, k, k - cols - 2, k, k - 1)
    }
  }
  geom.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geom.setAttribute('color', new T.Float32BufferAttribute(rgb, 3))
  geom.setIndex(tri)
  geom.computeVertexNormals()
  patches.push(geom)
}
const pi = Math.PI
function crown(t: number, k: number, pad = 0) {
  const theta = 2 * pi * t,
    a = k * 1.563
  const x = Math.sin(theta),
    z = Math.cos(theta)
  const r = Math.cos(a) * (1 - 0.009 * Math.cos(6 * theta)) + pad
  return v(
    0.085 * x * r,
    0.078 + 0.103 * Math.sin(a) + (0.009 * z - 0.008 * x * x) * Math.cos(a),
    -0.008 + 0.117 * z * r,
  )
}
function peak(t: number, k: number) {
  const theta = (t - 0.5) * 2.58
  const x = Math.sin(theta)
  const span = k * Math.max(0, Math.cos((t - 0.5) * pi)) ** 0.66
  const base = crown(theta / (2 * pi), 0, -0.003)
  return base.add(v(0.017 * x * span, 0.001 - 0.011 * span - 0.008 * x * x * span, 0.062 * span))
}
panel(48, 12, crown, 0x9f9074)
panel(44, 2, (t, k) => crown(t, 0.089 * k - 0.026, 0.009), 0x373e38)
for (let j = 0; j < 6; j++)
  panel(2, 10, (t, k) => crown(j / 6 + 0.004 * (t - 0.5), k * 0.97, 0.007), 0x897b61)
panel(26, 5, peak, 0x333d3b)
panel(26, 1, (t, k) => peak(t, 0.89 + k * 0.038).add(v(0, 0.00058, 0)), 0xb19a73)
panel(26, 1, (t, k) => peak(t, 1).add(v(0, -0.0035 * k, 0)), 0x252c2d)
panel(14, 2, (t, k) => crown(0.5 + (t - 0.5) * 0.105, 0.011 + k * 0.063, 0.022), 0x2d3634)
panel(4, 2, (t, k) => crown(0.474 + (t - 0.5) * 0.013, 0.006 + k * 0.076, 0.03), 0xb69557)
panel(8, 4, (t, k) => crown((t - 0.5) * 0.053, 0.144 + 0.143 * k, 0.01), 0x35433e)
panel(
  9,
  1,
  (t, k) => crown((t - 0.5) * 0.04, 0.196 + 0.052 * (1 - Math.abs(t * 2 - 1)) + 0.014 * k, 0.016),
  0xf3d599,
)
patches.push(...tiedHair(true))
const geometry = mergeGeometries(patches)
for (const patch of patches) patch.dispose()
const cotton = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.98, side: T.DoubleSide })
export function trailCap(head: T.Object3D) {
  const hat = new T.Mesh(geometry, cotton)
  hat.castShadow = true
  hat.receiveShadow = true
  head.add(hat)
}
