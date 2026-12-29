import * as T from 'three'

// Colour mirror in linear space. Move the near plane onto the reflecting plane,
// so geometry behind the plane (under the river or the pavement) cannot occlude it.
export class PlanarMirror {
  private view = new T.PerspectiveCamera()
  private allocated = false
  readonly fraction = new T.Uniform(1)
  readonly target: T.WebGLRenderTarget
  readonly projection = new T.Matrix4()
  constructor(
    private scene: T.Scene,
    private renderer: T.WebGLRenderer,
    layer: number,
    private blur = false,
  ) {
    this.view.layers.set(layer)
    this.view.userData.mirror = true
    this.target = new T.WebGLRenderTarget(384, 216, {
      ...(renderer.extensions.has('EXT_color_buffer_float')
        ? { type: T.UnsignedInt101111Type, format: T.RGBFormat }
        : {}),
      generateMipmaps: blur,
      minFilter: blur ? T.LinearMipmapLinearFilter : T.LinearFilter,
    })
    scene.traverse((obj) => {
      if (obj instanceof T.Light || obj instanceof T.Mesh) obj.layers.enable(layer)
    })
  }
  release() {
    if (!this.allocated) return
    this.target.dispose()
    this.allocated = false
  }
  render(camera: T.PerspectiveCamera, plane: T.Plane, scale: number) {
    const { view, target, renderer: r } = this
    const w = Math.max(64, Math.round(Math.min(850, innerWidth * scale))),
      h = Math.round(w / camera.aspect)
    view.userData.pixels = h * camera.projectionMatrix.elements[5] * 0.5
    const eye = camera.position
    const dir = camera.getWorldDirection(new T.Vector3()).reflect(plane.normal)
    view.position.copy(eye).addScaledVector(plane.normal, -2 * plane.distanceToPoint(eye))
    view.up.copy(camera.up).reflect(plane.normal)
    view.lookAt(view.position.clone().add(dir))
    view.updateMatrixWorld(true)
    view.projectionMatrix.copy(camera.projectionMatrix)
    view.near = camera.near
    view.far = camera.far
    plane.applyMatrix4(view.matrixWorldInverse)
    const c = new T.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant)
    const p = view.projectionMatrix.elements
    // Only the part below the projected horizon is sampled on a flat
    // reflector. In mirror coordinates the half-space test for a ray is
    // n.x*x/P00 + n.y*y/P11 - n.z > 0. Include roughness and wave offsets,
    // round up to eighths, and avoid reallocating at a boundary every frame.
    let limit = 1
    if (c.y < -0.08 && -c.w > (this.blur ? 0.56 : 0.8)) {
      const height = this.blur ? (-c.w - 0.56) / 54.2 : 0
      const horizon = ((Math.abs(c.x) / p[0] - c.z - height) * p[5]) / -c.y
      limit = Math.min(1, Math.max(0.25, 0.5 + 0.5 * horizon + (this.blur ? 0.135 : 0.096)))
    }
    const old = this.fraction.value
    const part = (this.fraction.value =
      old >= limit && old - limit < 0.179 ? old : Math.ceil(limit * 8) * 0.125)
    const cropped = Math.max(1, Math.ceil(h * part))
    if (w !== target.width || cropped !== target.height) target.setSize(w, cropped)
    // Sample coordinates retain the full camera's original [0,1] UV space.
    this.projection.multiplyMatrices(view.projectionMatrix, view.matrixWorldInverse)
    p[5] /= part
    p[9] = (p[9] + part - 1) / part
    const q = new T.Vector4(
      (Math.sign(c.x) + p[8]) / p[0],
      (Math.sign(c.y) + p[9]) / p[5],
      -1,
      (1 + p[10]) / p[14],
    )
    c.multiplyScalar(2 / c.dot(q))
    p[2] = c.x
    p[6] = c.y
    p[10] = c.z + 1 - 0.00001
    p[14] = c.w
    view.projectionMatrixInverse.copy(view.projectionMatrix).invert()
    this.allocated = true
    const prev = r.getRenderTarget(),
      refresh = r.shadowMap.needsUpdate
    r.shadowMap.needsUpdate = false
    try {
      r.setRenderTarget(target)
      r.clear()
      r.render(this.scene, view)
    } finally {
      r.setRenderTarget(prev)
      r.shadowMap.needsUpdate = refresh
    }
  }
}
