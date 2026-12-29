import type * as T from 'three'
import { vistas } from './center-vistas'
import { v } from './geometry'
import { clamp, type Stamp } from './route'

// The virtual camera can use a separate streamed neighbourhood while the
// traveller stays put. These offsets also frame the features beside each door.
const offsets: Record<number, number> = {
  1: 0.65,
  6: -1.03,
  7: 0.72,
  9: -0.267,
  11: 0.69,
  12: 1.28,
  13: -0.56,
  14: -1,
  15: 0.41,
  16: -1.02,
  17: 0.25,
  18: -0.58,
  19: 0.56,
  20: -1.26,
  21: 1.537,
  22: -0.32,
  23: -0.56,
  24: -1,
  25: -1.22,
  26: 1.16,
}
export type FrameType = 'door' | 'site' | 'high' | 'landmark'
export class CenterFocus {
  mode: FrameType = 'site'
  turn = 0
  pitch = 0
  zoom = 1
  dragging = false
  missing = false
  private subject?: T.Object3D
  find(local: T.Group) {
    if (!this.subject || this.subject.parent?.parent !== local) {
      const key = this.mode === 'landmark' ? 'landmark:' + this.stamp.stamp : 'booth:' + this.stamp.name
      this.subject = local.getObjectByName(key)
    }
    this.missing = !this.subject
    return this.subject
  }
  constructor(public stamp: Stamp) {}
  get at() {
    // Stream the section carrying the bridge deck, which can be
    // several hundred metres from the passport's certification booth.
    if (this.mode === 'landmark') {
      switch (this.stamp.stamp) {
        case 4:
          return 3972.7
        case 6:
          return 80627
        case 17:
          return 311598.454
        case 18:
          return 328787.454
        case 23:
          return 459318.031
      }
    }
    return this.stamp.at
  }
  reset(mode: FrameType) {
    this.mode = mode
    this.subject = undefined
    this.missing = false
    this.turn = this.pitch = 0
    this.zoom = 1
  }
  rotate(dx: number, dy: number) {
    this.turn += dx
    this.pitch = clamp(this.pitch + dy, -1.4, 1.3)
  }
  magnify(factor: number) {
    this.zoom = clamp(this.zoom * factor, 0.35, 2.5)
  }
  pose(booth: T.Object3D, camera: T.PerspectiveCamera) {
    if (this.mode === 'landmark') {
      const u = booth.position.clone().add(booth.parent!.position)
      const n = this.stamp.stamp
      const [, x, y, z, a, pitch, range] = vistas[n]!
      const target = u.add(v(x, y, z))
      const span = Math.tan((camera.fov * Math.PI) / 360)
      // Allow both ends of the building to fit between phone edges.
      // The two river crossings are longer than the other subjects. In portrait
      // keep the camera out over the water, clear of the trees on the bank.
      const crop = clamp((1 - camera.aspect) * 2)
      const crossing = n === 16 ? 0.41 : n === 18 ? 0.3 : 0
      const expansion = Math.max(0.5, this.zoom) * (1 - crossing * crop)
      const r =
        (range * expansion * 0.49) /
        Math.max(0.186, span * Math.min(1, (n === 4 ? 0.893 : 0.756) * camera.aspect))
      const angle = clamp(pitch + this.pitch + (n === 18 ? 0.019 * crop : 0), -0.1, 1.38)
      const bearing = a + this.turn - (n === 18 ? 0.065 * crop : 0)
      const point = v(
        Math.sin(bearing) * Math.cos(angle),
        Math.sin(angle),
        Math.cos(bearing) * Math.cos(angle),
      )
      const eye = target.clone().addScaledVector(point, r)
      eye.y = Math.max(eye.y, target.y - y + 2.4)
      return { eye, target }
    }
    const door = this.mode === 'door',
      high = this.mode === 'high'
    const n = this.stamp.stamp
    const x = door ? 0 : (offsets[n] ?? 0)
    const centre = booth.position.clone().add(booth.parent!.position)
    const yaw = booth.rotation.y
    const target = centre
      .clone()
      .add(v(x * Math.cos(yaw), high ? 1 : door ? (n === 10 ? 1.254 : 1.113) : 1.36, -x * Math.sin(yaw)))
    // Frame a 3.5 m vertical subject at the door and at least 5.8 m of
    // the forecourt in portrait. Vertical FOV already changes on resize.
    const span = Math.tan((camera.fov * Math.PI) / 360)
    const portrait = clamp((1 - camera.aspect) * 2)
    const padding = door ? (n === 10 ? 1.887 : 1.76) : high ? 8.45 : 3.11
    const fit = door
      ? Math.min(1 - portrait * 0.143, camera.aspect * 1.423)
      : Math.min(1, camera.aspect * 1.04)
    const base = padding / (span * fit)
    const distance = clamp(base * this.zoom, 1.69 + Math.abs(x), 36)
    const initial = door
      ? 0.143
      : high
        ? 0.56
        : n === 10
          ? -0.101
          : n === 24
            ? 0.083
            : n === 22
              ? -0.036
              : -0.255
    // At Chilgok the kiosk is under a low colonnade against a solid wall.
    // Keep eye-level views in its open half, and overhead views above it.
    const covered = n === 20 && !high
    const turn = covered ? clamp(this.turn + initial, -1.385, 1.385) : this.turn + initial
    if (covered) this.turn = turn - initial
    const azimuth = yaw + turn
    const angle = clamp(
      (high ? 0.826 : door ? 0.093 : n === 22 || n === 10 ? 0.051 : 0.137) + this.pitch,
      high && n === 20 ? 0.55 : -0.095,
      covered ? 0.37 : 1.39,
    )
    const radius = distance * Math.cos(angle)
    const eye = target
      .clone()
      .add(v(Math.sin(azimuth) * radius, Math.sin(angle) * distance, Math.cos(azimuth) * radius))
    eye.y = Math.max(eye.y, centre.y + 0.67)
    return { eye, target }
  }
}
