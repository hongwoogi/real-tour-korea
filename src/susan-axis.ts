import { Vector3 } from 'three'
import type { Point } from './route'

export type SusanRecord = {
  id: string
  ways: number[]
  a: Point
  b: Point
  u: number
  v: number
  start: number
  end: number
  path: number
  road: number
  width: number
  water: number
  height: number
  length: number
  count: number
  longest: number
  type: string
  year: number
  deck: number[]
}

// The two OSM carriageways split at different places on a single structure.
// Keep their original axes for exports, and use their mean line for the deck.
export class SusanAxis {
  readonly origin: Vector3
  readonly length: number
  readonly piers: number[]
  readonly forward: Vector3
  readonly right: Vector3
  constructor(readonly record: SusanRecord) {
    this.origin = new Vector3(record.a[0], 0, record.a[1])
    this.forward = new Vector3(record.b[0], 0, record.b[1]).sub(this.origin)
    this.length = this.forward.length()
    const gate = record.longest * 3
    this.piers = Array.from({ length: record.count - 1 }, (_, k) => {
      const i = k + 1
      return i <= 3 ? record.longest * i : gate + ((this.length - gate) * (i - 3)) / (record.count - 3)
    })
    this.forward.normalize()
    this.right = new Vector3(-this.forward.z, 0, this.forward.x)
  }
  plan(at: number): Point {
    const { start, end, u, v, path } = this.record
    const d = u + ((v - u) * (at - start)) / (end - start)
    return [
      this.origin.x + d * this.forward.x + path * this.right.x,
      this.origin.z + d * this.forward.z + path * this.right.z,
    ]
  }
  surface(d: number) {
    const a = this.record.deck
    const k = Math.max(0, Math.min(a.length - 1, (d / this.length) * (a.length - 1)))
    const i = Math.min(a.length - 2, Math.floor(k))
    return (a[i] + (a[i + 1] - a[i]) * (k - i)) * 0.01
  }
  point(d: number, x = 0, h = 0) {
    return this.origin
      .clone()
      .addScaledVector(this.forward, d)
      .addScaledVector(this.right, x)
      .setY(this.surface(d) + h)
  }
}
