import * as T from 'three'
import { coveredLimits, crossSection } from './bore'
import type { Link, Route } from './route'

type Gate = { x: number; y: number; z: number; dx: number; dz: number; height: number; m: number }
type Bounds = { left: number; right: number; top: number; bottom: number }
const full = (): Bounds => ({ left: -1, right: 1, top: 1, bottom: -1 })

// A straight ray from the rider to the outside has to pass through every
// cross section on that side of the bore. A rectangle *around* each arch
// is conservative, both at a bend and at a change of grade. The two ends
// are evaluated separately, including when the player looks sideways.
export class TunnelView {
  private clip = new T.Matrix4()
  private narrow = new T.Matrix4()
  readonly frustum = new T.Frustum()
  closed = false
  restricted = false
  private sections = new WeakMap<Link, Gate[]>()
  private gates(route: Route, link: Link) {
    const cached = this.sections.get(link)
    if (cached) return cached
    const { start, end, shared } = coveredLimits(route, link),
      gates: Gate[] = []
    const steps = Math.ceil((end - start) / 12)
    for (let i = 0; i <= steps; i++) {
      const m = start + ((end - start) * i) / steps,
        frame = route.frame(m)
      const { height, width, center } = crossSection(route, m, frame, shared)
      const p = frame.offset(center)
      gates.push({
        x: p.x,
        y: p.y - 0.62,
        z: p.z,
        dx: frame.right.x * (width + 0.83),
        dz: frame.right.z * (width + 0.83),
        height: height + 1.51,
        m,
      })
    }
    this.sections.set(link, gates)
    return gates
  }
  private opening(gates: Gate[], shift: T.Vector3, m: number, forward: boolean) {
    const e = this.clip.elements
    const rect = full()
    let tested = false
    for (const g of gates) {
      if ((forward ? g.m - m : m - g.m) < 10) continue
      let x0 = Infinity,
        y0 = Infinity,
        x1 = -Infinity,
        y1 = -Infinity,
        behind = 0
      for (let k = 0; k < 4; k++) {
        const x = g.x + shift.x + (k & 1 ? g.dx : -g.dx)
        const z = g.z + shift.z + (k & 1 ? g.dz : -g.dz)
        const y = g.y + shift.y + (k & 2 ? g.height : 0)
        const w = e[3] * x + e[7] * y + e[11] * z + e[15]
        if (w <= 0.02) {
          behind++
          continue
        }
        const u = (e[0] * x + e[4] * y + e[8] * z + e[12]) / w
        const v = (e[1] * x + e[5] * y + e[9] * z + e[13]) / w
        x0 = Math.min(x0, u)
        x1 = Math.max(x1, u)
        y0 = Math.min(y0, v)
        y1 = Math.max(y1, v)
      }
      if (behind === 4) return
      if (behind) continue
      tested = true
      rect.left = Math.max(rect.left, x0)
      rect.right = Math.min(rect.right, x1)
      rect.bottom = Math.max(rect.bottom, y0)
      rect.top = Math.min(rect.top, y1)
      if (rect.left > rect.right || rect.bottom > rect.top) return
    }
    return tested ? rect : full()
  }
  update(route: Route, m: number, camera: T.PerspectiveCamera, shift: T.Vector3) {
    this.closed = this.restricted = false
    const link = route.link(m)
    if (link.structure !== 2 || link.end - link.start < 100 || Math.min(m - link.start, link.end - m) < 22)
      return
    const gates = this.gates(route, link)
    this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    const a = this.opening(gates, shift, m, true),
      b = this.opening(gates, shift, m, false)
    if (!a && !b) {
      this.closed = true
      return
    }
    const bounds = a ?? b!
    if (a && b) {
      bounds.left = Math.min(a.left, b.left)
      bounds.right = Math.max(a.right, b.right)
      bounds.bottom = Math.min(a.bottom, b.bottom)
      bounds.top = Math.max(a.top, b.top)
    }
    const { left: l, right: r, bottom: d, top: t } = bounds
    // Allow for wind and shadow penumbrae at the edge of the portal.
    const w = r - l + 0.048,
      h = t - d + 0.048
    this.narrow.set(2 / w, 0, 0, -(r + l) / w, 0, 2 / h, 0, -(t + d) / h, 0, 0, 1, 0, 0, 0, 0, 1)
    this.frustum.setFromProjectionMatrix(this.narrow.multiply(this.clip))
    this.restricted = true
  }
}
