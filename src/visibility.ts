import * as T from 'three'

// InstancedMesh performs a single frustum test for the entire group. This
// compact list selects individual plants and groups of details before any
// mirror / main / shadow pass. Same instance transform in all three views.
type Row = {
  mesh: T.InstancedMesh
  xyzr: Float32Array
  slots: Uint32Array
  ids: Uint32Array
  min: number
  max: number
  full: number
  inView: number
  withProxies: number
}
const rows = new WeakMap<T.Group, Row[]>()
// Reuse one frustum per pass. The height of a shadow frustum is measured
// in metres, while the reflected eye uses perspective focal length in pixels.
const clip = new T.Matrix4(),
  volume = new T.Frustum(),
  sphere = new T.Sphere()
let previous: T.Camera | undefined
function prefix(row: Row, camera: T.Camera, includeProxies: boolean) {
  if (camera !== previous) {
    previous = camera
    volume.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  }
  const { mesh, ids, xyzr } = row
  const m = mesh.matrixWorld.elements
  const focus = camera.userData.pixels ?? 0
  // Instance transforms are already in world scale. Terrain and road roots
  // translate to a floating origin and are never themselves scaled/rotated.
  for (let n = includeProxies ? row.withProxies : row.full; n > 0; n--) {
    const k = ids[n - 1] * 4
    sphere.center.set(xyzr[k] + m[12], xyzr[k + 1] + m[13], xyzr[k + 2] + m[14])
    const radius = xyzr[k + 3]
    if (focus && radius * radius * focus * focus < 0.55 * sphere.center.distanceToSquared(camera.position))
      continue
    sphere.radius = radius + 0.45
    if (volume.intersectsSphere(sphere)) return n
  }
  return 0
}
export function registerInstances(
  group: T.Group,
  mesh: T.InstancedMesh,
  min: number,
  max: number,
  pivots: T.Vector3[],
) {
  const g = mesh.geometry
  const tris = (g.index?.count ?? g.getAttribute('position').count) / 3
  if (!mesh.instanceColor || (!min && !max && (mesh.count < 5 || mesh.count * tris < 6400))) return
  if (!g.boundingSphere) g.computeBoundingSphere()
  mesh.computeBoundingSphere()
  const bounds = new Float32Array(mesh.count * 4)
  const b = new T.Sphere(),
    matrix = new T.Matrix4()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    b.copy(g.boundingSphere!).applyMatrix4(matrix)
    if (pivots.length) {
      b.radius += b.center.distanceTo(pivots[i])
      b.center.copy(pivots[i])
    }
    b.center.toArray(bounds, 4 * i)
    bounds[i * 4 + 3] = b.radius
  }
  if (!rows.has(group)) rows.set(group, [])
  // Keep the transform and colour in one place. The inverse permutation
  // lets the visible prefix change without allocating another 19 floats
  // per instance or losing a hidden item's transform.
  const ids = new Uint32Array(mesh.count),
    slots = new Uint32Array(mesh.count)
  for (let i = 0; i < ids.length; i++) {
    ids[i] = i
    slots[i] = i
  }
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.instanceColor.setUsage(T.DynamicDrawUsage)
  const record = {
    mesh,
    xyzr: bounds,
    slots,
    ids,
    min,
    max,
    full: mesh.count,
    inView: mesh.count,
    withProxies: mesh.count,
  }
  rows.get(group)!.push(record)
  // The first 15 m use the full silhouette. In smaller, distant shadow
  // maps use the paired model also used by the mirror. The proxy must
  // still render there when every instance is close to the eye.
  const highLod = mesh.castShadow && mesh.userData.detail && max > 0
  mesh.onBeforeShadow = (_r, _o, _c, camera) => {
    const distant = camera.userData.cascade > 0
    mesh.count = distant && highLod ? 0 : prefix(record, camera, distant)
  }
  mesh.onBeforeRender = (_r, _s, camera) => {
    mesh.count = camera.userData.mirror ? prefix(record, camera, true) : record.inView
  }
  mesh.onAfterShadow = mesh.onAfterRender = () => {
    mesh.count = record.full
  }
}

export class Visibility {
  private frustum = new T.Frustum()
  private clip = new T.Matrix4()
  private eye = new T.Vector3()
  private direction = new T.Vector3()
  private horizon = Infinity
  private ball = new T.Sphere()
  private origin = new T.Vector3()
  private order: number[][] = [[], [], [], [], [], []]
  tested = 0
  active = 0
  update(
    camera: T.PerspectiveCamera,
    root: T.Group,
    light: T.Vector3,
    exterior?: T.Frustum,
    sight = Infinity,
  ) {
    previous = undefined
    this.tested = this.active = 0
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    this.eye.copy(camera.position)
    camera.getWorldDirection(this.direction)
    this.horizon = sight + this.direction.dot(this.eye)
    for (const parent of root.children) {
      if (parent.visible && parent instanceof T.Group)
        this.visit(
          parent,
          root.position,
          light,
          parent.userData.landscape && exterior ? exterior : this.frustum,
        )
    }
  }
  private visit(parent: T.Group, shift: T.Vector3, sun: T.Vector3, frustum: T.Frustum) {
    const group = rows.get(parent)
    if (!group) return
    this.origin.copy(shift).add(parent.position)
    const b = this.ball
    for (const row of group) {
      const { mesh, xyzr, slots, ids, min, max } = row
      const order = this.order
      for (const list of order) list.length = 0
      let n = 0,
        changed = false
      for (let k = 0, i = 0; k < xyzr.length; k += 4, i++) {
        b.center.set(xyzr[k], xyzr[k + 1], xyzr[k + 2]).add(this.origin)
        const dist = b.center.distanceToSquared(this.eye)
        if (max && dist > max * max) continue
        const proxy = dist < min * min
        b.radius = xyzr[k + 3] + 0.88
        if (this.horizon < Infinity && this.direction.dot(b.center) - b.radius > this.horizon) continue
        if (!frustum.intersectsSphere(b)) {
          // Keep off-camera shadow casters whose ground projection can enter
          // the visible area. Limit this to the sun shadow cascades.
          if (!mesh.castShadow || dist > 156 ** 2) continue
          const shadow = Math.min(42, b.radius / Math.max(0.16, sun.y))
          b.center.addScaledVector(sun, -shadow)
          b.radius += shadow * 0.86
          if (!frustum.intersectsSphere(b)) continue
          order[proxy ? 5 : 4].push(i)
        } else {
          order[proxy ? 5 : dist < 21 ** 2 ? 0 : dist < 54 ** 2 ? 1 : dist < 133 ** 2 ? 2 : 3].push(i)
        }
      }
      // The first contiguous prefix contains the camera-visible objects.
      // The others still cast into the scene. Shorter prefixes let each
      // light and mirror ignore entire distant groups without buffer copies.
      for (const list of order)
        for (const i of list) {
          if (ids[n] !== i) {
            const from = slots[i],
              leaving = ids[n]
            ids[n] = i
            slots[i] = n
            ids[from] = leaving
            slots[leaving] = from
            changed = true
            const out = mesh.instanceMatrix.array,
              colors = mesh.instanceColor!.array
            for (let a = n * 16, b = from * 16, j = 0; j < 16; j++, a++, b++) {
              const t = out[a]
              out[a] = out[b]
              out[b] = t
            }
            for (let a = n * 3, b = from * 3, j = 0; j < 3; j++, a++, b++) {
              const t = colors[a]
              colors[a] = colors[b]
              colors[b] = t
            }
          }
          n++
        }
      // A paired low LOD also covers the closest plants in the smaller
      // reflection and distant shadows. Append outside the eye/near prefix.
      row.withProxies = n
      row.full = mesh.count = n - order[5].length
      row.inView = row.full - order[4].length
      if (min && !mesh.castShadow) {
        if (row.full) mesh.layers.enable(0)
        else mesh.layers.disable(0)
      }
      mesh.visible = n > 0
      if (changed) {
        mesh.instanceMatrix.needsUpdate = true
        mesh.instanceColor!.needsUpdate = true
      }
      this.tested += ids.length
      this.active += row.full
    }
  }
}
