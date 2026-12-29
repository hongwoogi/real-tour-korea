import type { Vector2 } from 'three'
import { type Batch, v } from './geometry'
import type { Ground } from './terrain'
import { compact } from './budget'

interface Face {
  a: Vector2
  b: Vector2
  base: number
  height: number
  floors: number
  bays: number
  style: number
  seed: number
  distance: number
  clearance: number
}

// Rebuilds can be hundreds of metres apart. Collect façades along the road,
// then use instance culling to select the ones actually facing the camera.
export class Trims {
  private faces: Face[] = []
  private remaining = compact ? 760 : 2320
  constructor(
    private batch: Batch,
    private ground: Ground,
  ) {}
  wall(
    a: Vector2,
    b: Vector2,
    base: number,
    height: number,
    floors: number,
    bays: number,
    style: number,
    seed: number,
  ) {
    const { x, z } = this.batch.root.position
    const width = a.distanceTo(b)
    if (width < 2.3 || height < 2.35 || height / floors < 1.95) return
    const dx = b.x - a.x,
      dz = b.y - a.y
    let distance = Infinity,
      clearance = Infinity
    // Clockwise exterior rings have their outward normal on the left.
    for (let j = 0; j <= Math.ceil(width / 32); j++) {
      const t = j / Math.ceil(width / 32),
        px = x + a.x + t * dx,
        pz = z + a.y + t * dz
      const p = this.ground.near(px, pz).closest
      if (!p || dx * (p.z - pz) - dz * (p.x - px) < -0.32 * width) continue
      const d = Math.hypot(px - p.x, pz - p.z)
      if (d > (compact ? 41 : 67)) continue
      distance = Math.min(distance, d + 0.05 * Math.abs(p.station - this.ground.centre))
      clearance = Math.min(clearance, d - this.ground.route.half(p.station))
    }
    if (!Number.isFinite(distance)) return
    this.faces.push({ a, b, base, height, floors, bays, style, seed, distance, clearance })
  }
  *finish() {
    this.faces.sort((a, b) => a.distance - b.distance)
    for (const wall of this.faces) {
      if (this.remaining < 32) break
      this.emit(wall)
      yield
    }
    this.faces.length = 0
  }
  private emit({ a, b, base, height, floors, bays, style, seed, clearance }: Face) {
    const length = a.distanceTo(b),
      dx = (b.x - a.x) / length,
      dz = (b.y - a.y) / length
    const yaw = -Math.atan2(dz, dx),
      radius = compact ? 53 : 94
    const width = length / bays,
      step = height / floors
    const metal = seed % 3 ? 0x656867 : 0x4f555a
    const pale = seed % 2 ? 0xd5d4c7 : 0xd7d6d2
    const add = (color: number, s: number, y: number, p: number, w: number, h: number, d: number) => {
      if (this.remaining <= 0) return
      this.remaining--
      this.batch.detailBox(
        color,
        v(a.x + dx * s - dz * p, base + y, a.y + dz * s + dx * p),
        w,
        h,
        d,
        yaw,
        radius,
      )
    }
    if (style === 3) {
      for (let i = 0; i <= bays; i++) add(metal, i * width, height * 0.5, 0.068, 0.083, height, 0.14)
      for (let j = 1; j < floors; j++) add(metal, length * 0.5, j * step, 0.052, length, 0.18, 0.116)
      return
    }
    // Set the downpipe in the corner and carry straps over the pipe.
    if (length > 4.4) {
      add(metal, 0.146, height * 0.5, 0.077, 0.104, height + 0.1, 0.121)
      for (let j = 0; j < Math.min(floors, 6); j++)
        add(0x999c91, 0.146, (j + 0.69) * step, 0.089, 0.139, 0.041, 0.151)
    }
    const entrance =
      length >= 6.1 && clearance > 1.48 && step >= 2.5 && seed % 3 !== 1 ? Math.floor((bays - 1) * 0.5) : -1
    const border = style === 2 ? 0x4c595e : pale
    for (let j = 0; j < Math.min(floors, compact ? 3 : 6); j++) {
      const factoryBand = style === 2 && (7 - (j % 8)) % 3 !== 1
      for (let i = 0; i < bays; i++) {
        if (this.remaining < 9) return
        const mid = (i + 0.5) * width
        if (j === 0 && i === entrance) {
          const w = width * 0.81,
            h = Math.min(3.88, step * 0.895),
            awning = Math.min(1.06, clearance - 0.77)
          add(metal, mid, h * 0.5, 0.083, w, h, 0.173)
          add(0x30404a, mid, h * 0.5, 0.179, w - 0.194, h - 0.179, 0.057)
          add(0xa8aca9, mid, h * 0.5, 0.223, 0.063, h - 0.17, 0.078)
          add(metal, mid, h * 0.8, 0.216, w - 0.17, 0.081, 0.068)
          for (const dir of [-1, 1]) add(pale, mid + 0.126 * dir, 0.97, 0.267, 0.032, 0.64, 0.045)
          add(seed % 4 ? 0x4e6765 : 0x804734, mid, h + 0.06, awning * 0.48, w + 0.45, 0.135, awning)
          add(metal, mid, h - 0.02, awning * 0.94, w + 0.47, 0.099, 0.08)
          continue
        }
        if (factoryBand) continue
        const wide = style === 1 && i % 4 < 2
        const low = (j + (wide ? 0.125 : 0.3125)) * step,
          high = (j + 0.90625) * step
        const w = width * (wide ? 0.985 : 0.701)
        // Sills, narrow lintels and protruding jambs cast genuine sun shadows.
        add(pale, mid, low - 0.037, 0.075, w + 0.083, 0.081, 0.216)
        add(border, mid, high + 0.041, 0.048, w + 0.075, 0.086, 0.152)
        if (j < 3 && style !== 2) {
          for (const dir of [-1, 1])
            add(border, mid + dir * w * 0.5, (low + high) * 0.5, 0.033, 0.067, high - low, 0.085)
        }
        if ((seed + i * 29 + j * 41) % 11 === 2 && low > 0.83 && style !== 2) {
          add(0x999995, mid - 0.38, low - 0.586, 0.17, 0.85, 0.055, 0.43)
          add(0xd0cec4, mid - 0.38, low - 0.296, 0.222, 0.747, 0.56, 0.351)
          for (let k = 0; k < 5; k++)
            add(0x747772, mid - 0.49, low - 0.137 - k * 0.076, 0.404, 0.404, 0.043, 0.019)
        }
      }
    }
  }
}
