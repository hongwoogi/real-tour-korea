import * as T from 'three'
import { compact } from './budget'
import { edge as fieldSize, metres as extent, type Cropland } from './cropland'

// Small static approximation of the sky occluded by each crown, including
// those beyond the last directional shadow. Generate while placing vegetation,
// then upload a single channel when the prepared landscape becomes active.
const size = compact ? 288 : 512,
  metres = 536
const texture = new T.DataTexture(null, size, size, T.RedFormat)
const fields = new T.DataTexture(null, fieldSize, fieldSize)
fields.minFilter = fields.magFilter = T.LinearFilter
fields.name = '팜맵 경작지와 나무 그늘'
texture.minFilter = texture.magFilter = T.LinearFilter
texture.name = '수관 아래 간접광'
export const canopyLight = {
  shadeMap: new T.Uniform(texture),
  shadeArea: new T.Uniform(new T.Vector3(0, 0, 1 / metres)),
}
export class CanopyShade {
  readonly data: Uint8Array
  private dx = 0
  private dz = 0
  constructor(
    private farms: Cropland,
    origin: T.Vector3,
  ) {
    this.data = farms.data ?? new Uint8Array(size * size)
    if (farms.data) {
      this.dx = origin.x - farms.x
      this.dz = origin.z - farms.z
    } else {
      const pitch = metres / size
      this.dx = origin.x - Math.round(origin.x / pitch) * pitch
      this.dz = origin.z - Math.round(origin.z / pitch) * pitch
    }
  }
  bind(origin: T.Vector3, shift: T.Vector3) {
    const active = this.farms.data ? fields : texture
    const old = canopyLight.shadeMap.value
    if (old !== active) {
      old.dispose()
      old.image.data = new Uint8Array(0)
      canopyLight.shadeMap.value = active
    }
    active.image.data = this.data
    active.needsUpdate = true
    canopyLight.shadeArea.value.set(
      origin.x + shift.x - this.dx,
      origin.z + shift.z - this.dz,
      this.farms.data ? 1 / extent : 1 / metres,
    )
  }
  // Share the red channel with shallow occlusion along paved edges. A
  // capsule produces one continuous falloff even at a mitred corner.
  // Points supplied here are relative to the active terrain patch.
  verge(ax: number, az: number, bx: number, bz: number, half: number, strength: number) {
    const stride = this.farms.data ? 4 : 1
    const px = this.farms.data ? fieldSize : size
    const scale = px / (this.farms.data ? extent : metres)
    const radius = half + 1.3 / scale
    const x = (this.dx + ax) * scale + px * 0.5 - 0.5,
      z = (this.dz + az) * scale + px * 0.5 - 0.5
    const u = (bx - ax) * scale,
      v = (bz - az) * scale,
      inv = 1 / (u * u + v * v || 1)
    const r = radius * scale
    const x0 = Math.max(0, Math.ceil(Math.min(x, x + u) - r)),
      x1 = Math.min(px - 1, Math.floor(Math.max(x, x + u) + r))
    const z0 = Math.max(0, Math.ceil(Math.min(z, z + v) - r)),
      z1 = Math.min(px - 1, Math.floor(Math.max(z, z + v) + r))
    if (x0 > x1 || z0 > z1) return
    for (let j = z0; j <= z1; j++)
      for (let i = x0; i <= x1; i++) {
        const a = i - x,
          b = j - z
        const t = Math.min(1, Math.max(0, (a * u + b * v) * inv))
        const d = (a - u * t) ** 2 + (b - v * t) ** 2
        if (d >= r * r) continue
        const k = (j * px + i) * stride
        this.data[k] = Math.max(this.data[k], Math.round(strength * Math.min(1, (r - Math.sqrt(d)) * 0.64)))
      }
  }
  mark(x: number, z: number, height: number, spread: number, tree: boolean) {
    x += this.dx
    z += this.dz
    const stride = this.farms.data ? 4 : 1
    const span = this.farms.data ? extent : metres
    const pixels = this.farms.data ? fieldSize : size
    const px = pixels / span
    if (height < 1.05 || Math.abs(x) > span * 0.5 + 9 || Math.abs(z) > span * 0.5 + 9) return
    const d = tree ? Math.min(11, Math.max(2, height * (0.22 + 0.2 * spread))) : 0.76 + height * 0.48
    const cx = x * px + pixels * 0.5 - 0.5,
      cz = z * px + pixels * 0.5 - 0.5
    const radius = d * px,
      r2 = 1 / (radius * radius)
    const ax = Math.max(0, Math.ceil(cx - radius)),
      bx = Math.min(pixels - 1, Math.floor(cx + radius))
    const az = Math.max(0, Math.ceil(cz - radius)),
      bz = Math.min(pixels - 1, Math.floor(cz + radius))
    const opacity = tree ? 188 : 116
    for (let j = az; j <= bz; j++) {
      const row = 1 - (j - cz) ** 2 * r2
      for (let i = ax; i <= bx; i++) {
        const fraction = row - (i - cx) ** 2 * r2
        if (fraction <= 0) continue
        const k = (j * pixels + i) * stride,
          previous = this.data[k]
        this.data[k] = previous + (1 - previous / 255) * fraction * fraction * opacity
      }
    }
  }
}
