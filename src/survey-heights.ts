// Survey rows are kept tile-local. Component 3 distinguishes a measurement
// used for the ground, a point on a deck, water, or a road-profile control.
export type HeightPacket = [confidence: string, detail: string, rows: number[]]
export type HeightPoint = { x: number; z: number; height: number; source: number; id: number }

function bytes(code: string) {
  const source = atob(code)
  const data = new Uint8Array(source.length)
  for (let i = 0; i < source.length; i++) data[i] = source.charCodeAt(i)
  return data
}

export class SurveyHeights {
  private mask: Uint8Array
  private index?: Uint16Array
  private samples?: Int8Array
  private rows: number[]
  constructor(
    private x: number,
    private z: number,
    [confidence, detail, rows]: HeightPacket,
  ) {
    this.mask = bytes(confidence)
    this.rows = rows
    if (!detail) return
    const packet = bytes(detail)
    const header = new DataView(packet.buffer)
    const count = header.getUint16(0, true)
    const start = 2 + 2 * count
    if (count > 1024 || packet.length !== start + 289 * count) throw Error('Invalid local elevation grid')
    this.index = new Uint16Array(1024)
    for (let i = 0; i < count; i++) this.index[header.getUint16(2 + i * 2, true)] = i + 1
    this.samples = new Int8Array(packet.buffer, start)
  }
  // x and z are in 8 m sampling units. Each occupied block stores a
  // shared 17th column and row so no branch is needed at a tile seam.
  offset(x: number, z: number) {
    if (!this.index) return 0
    const a = Math.min(31, x >> 4),
      b = Math.min(31, z >> 4)
    const slot = this.index[(b << 5) + a]
    if (!slot) return 0
    const i = Math.min(511, x | 0),
      j = Math.min(511, z | 0),
      f = x - i,
      g = z - j
    const k = (slot - 1) * 289 + (j & 15) * 17 + (i & 15)
    const p = this.samples!
    const left = p[k] + (p[k + 17] - p[k]) * g,
      right = p[k + 1] + (p[k + 18] - p[k + 1]) * g
    return left + (right - left) * f
  }
  influence(x: number, z: number) {
    const k = Math.round(x * 0.25) + 129 * Math.round(z * 0.25)
    const value = this.mask[k >> 1] ?? 0
    return (k & 1 ? value >> 4 : value & 15) / 15
  }
  *points(): IterableIterator<HeightPoint> {
    for (let i = 0; i < this.rows.length; i += 5) {
      yield {
        x: this.x + this.rows[i] * 0.1,
        z: this.z + this.rows[i + 1] * 0.1,
        height: this.rows[i + 2] * 0.01,
        source: this.rows[i + 3],
        id: this.rows[i + 4],
      }
    }
  }
}

export type ElevationCheck = { count: number; old: number[]; updated: number[] }
export type TerrainSurvey = {
  points: number
  contours: number
  localPoints: number
  localContours: number
  usable: number
  nearby: number
  inMap: number
  coarse: number
  fine: number
  tiles: number
  gridBytes: number
  peakBytes: number
  confidenceRuns: number[][]
  samples: number
  validation: ElevationCheck & { road: ElevationCheck }
  gps: Record<string, ElevationCheck>
}
