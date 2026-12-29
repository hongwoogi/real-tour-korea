// The land tile owns one short buffer. Only decode rings intersecting the
// current viewport, including when the owner tile is just outside the map.
export const fieldNames = ['', '논', '밭', '과수 재배지', '시설 재배지']
export const regionNames: Record<number, string> = {
  81: '서울·광역시',
  83: '경기',
  84: '충북',
  88: '경북',
  89: '경남',
  90: '강원',
}
export type FarmReport = {
  fields: number
  parts: number
  use: number[]
  hectares: number
  areaError: number
  p95: number
  maximum: number
  year: number
  radius: number
  extra: number
  roofs: number
}
export type Field = {
  kind: number
  source: number
  angle: number
  rings: number[][]
  x0: number
  z0: number
  x1: number
  z1: number
  area: number
  seed: number
}
export function insideField(p: Field, x: number, z: number) {
  if (x < p.x0 || z < p.z0 || x > p.x1 || z > p.z1) return false
  let inside = false
  for (const ring of p.rings)
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      if (
        ring[j + 1] > z !== ring[i + 1] > z &&
        x < ring[j] + ((ring[i] - ring[j]) * (z - ring[j + 1])) / (ring[i + 1] - ring[j + 1])
      )
        inside = !inside
    }
  return inside
}

function unpackWords(encoded: string) {
  const bytes = atob(encoded)
  const data = new Uint8Array(bytes.length)
  for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i)
  return new Int16Array(data.buffer)
}
export class FarmBlock {
  private readonly words: Int16Array
  constructor(
    private x: number,
    private z: number,
    encoded: string,
  ) {
    this.x += 2048
    this.z += 2048
    this.words = unpackWords(encoded)
  }
  *inBox(left: number, top: number, right: number, bottom: number): Generator<Field> {
    const x = this.x,
      z = this.z,
      w = this.words
    if (right < x - 2600 || bottom < z - 2600 || left > x + 2600 || top > z + 2600) return
    for (let i = 0; i < w.length; i += w[i]) {
      const end = i + w[i]
      if (w[i] < 14 || end > w.length) throw Error('손상된 팜맵 경계')
      const x0 = x + w[i + 1] * 0.125,
        z0 = z + w[i + 2] * 0.125,
        x1 = x + w[i + 3] * 0.125,
        z1 = z + w[i + 4] * 0.125
      if (right < x0 - 0.065 || bottom < z0 - 0.065 || left > x1 + 0.065 || top > z1 + 0.065) continue
      const flags = w[i + 5],
        kind = flags & 15,
        source = flags >>> 8,
        angle = (Math.PI * w[i + 6]) / 32767
      const rings: number[][] = []
      let area = 0
      const fine = !!(flags & 16)
      for (let p = i + 7; p < end; ) {
        const count = w[p++],
          ring: number[] = []
        if (count < 3 || p + count * (fine ? 4 : 2) > end) throw Error('잘못된 팜맵 꼭짓점')
        for (let j = 0; j < count; j++) {
          if (fine) {
            ring.push(x + w[p + 1] + (w[p] & 65535) / 65536, z + w[p + 3] + (w[p + 2] & 65535) / 65536)
            p += 4
          } else {
            ring.push(x + w[p] * 0.125, z + w[p + 1] * 0.125)
            p += 2
          }
        }
        let twice = 0
        for (let a = 0, b = ring.length - 2; a < ring.length; b = a, a += 2)
          twice += (ring[b] - x) * (ring[a + 1] - z) - (ring[a] - x) * (ring[b + 1] - z)
        area += Math.abs(twice) * (rings.length ? -0.5 : 0.5)
        rings.push(ring)
      }
      const seed = (Math.imul(x0 * 8, 126271) + Math.imul(z1 * 8, 213817)) >>> 0
      // These rounded bounds are only a broad phase for the high precision rings.
      const eps = fine ? 0.065 : 0
      yield { kind, source, angle, rings, x0: x0 - eps, z0: z0 - eps, x1: x1 + eps, z1: z1 + eps, area, seed }
    }
  }
}
export type Greenhouse = [x8: number, z8: number, angle: number, widthDm: number, lengthDm: number]
export class Covers {
  private readonly words: Int16Array
  constructor(
    private x: number,
    private z: number,
    encoded: string,
  ) {
    this.x = (x + 2048) * 8
    this.z = (z + 2048) * 8
    this.words = unpackWords(encoded)
    if (this.words.length % 5) throw Error('잘못된 재배 시설 좌표')
  }
  *inBox(left: number, top: number, right: number, bottom: number): Generator<Greenhouse> {
    const w = this.words
    for (let i = 0; i < w.length; i += 5) {
      const x = w[i] + this.x,
        z = w[i + 1] + this.z,
        r = w[i + 4] * 0.052
      if (x / 8 + r < left || z / 8 + r < top || x / 8 - r > right || z / 8 - r > bottom) continue
      yield [x, z, w[i + 2], w[i + 3], w[i + 4]]
    }
  }
}
