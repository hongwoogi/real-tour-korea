// Keep one asset set for the lifetime of a WebGL context, even when a phone
// rotates. The canvas and field of view can still be resized independently.
export const compact =
  typeof window !== 'undefined' &&
  (new URLSearchParams(window.location?.search).has('compact') ||
    innerWidth < 710 ||
    matchMedia('(pointer:coarse)').matches ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <= 4)
export const assetBase = compact ? './assets/mobile/' : './assets/'

// Adapt the 3D drawing buffer only. Keep HUD, input, motion, sun cascades,
// world LOD and asset caches stable. A steady 30 Hz cap isn't overload.
export class FrameBudget {
  private level = 0
  private idle = 0
  private frames = 0
  private elapsed = 0
  private late = 0
  private strain = 0
  private headroom = 0
  private cooldown = 0
  get scale() {
    return this.level === 0 ? 1 : this.level === 1 ? 0.86 : 0.72
  }
  private clear() {
    this.frames = this.elapsed = this.late = 0
  }
  private change(level: number) {
    this.clear()
    this.strain = this.headroom = this.idle = 0
    if (level === this.level) return false
    this.level = level
    this.cooldown = 1.5
    return true
  }
  sample(seconds: number, moving: boolean, fullSize: boolean) {
    // A capture or a manual opt-out must restore the configured resolution
    // before that frame is drawn. Ignore hidden-tab time and isolated pauses.
    if (fullSize) return this.change(0)
    if (!(seconds > 0) || seconds > 0.15) {
      this.clear()
      this.strain = this.headroom = 0
      return false
    }
    if (!moving) {
      this.clear()
      this.strain = this.headroom = 0
      this.idle += seconds
      return this.idle >= 0.68 && this.level > 0 && this.change(0)
    }
    this.idle = 0
    if (this.cooldown > 0) {
      this.cooldown -= seconds
      return false
    }
    this.frames++
    this.elapsed += seconds
    if (seconds > 0.041) this.late++
    if (this.elapsed < 1) return false
    const mean = this.elapsed / this.frames,
      late = this.late / this.frames
    this.strain = mean > 0.036 || (mean > 0.028 && late > 0.14) ? this.strain + 1 : 0
    this.headroom = mean < 0.0215 && late < 0.045 ? this.headroom + 1 : 0
    this.clear()
    if (this.strain >= 2 && this.level < 2) return this.change(this.level + 1)
    if (this.headroom >= 9 && this.level > 0) return this.change(this.level - 1)
    return false
  }
}
