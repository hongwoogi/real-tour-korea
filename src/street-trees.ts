export type TreePacket = [kinds: string[], roads: string[], data: number[]]
export type StreetTree = { x: number; z: number; kind: string; road: string; height: number; median: boolean }

// WGS84 → EPSG:5179 at build time. Local decimetres keep every record
// at four uint16s, independently of how far its tile is from the origin.
export class StreetTrees {
  private data: Uint16Array
  private kinds: string[]
  private roads: string[]
  constructor(
    private ox: number,
    private oz: number,
    [kinds, roads, packed]: TreePacket,
  ) {
    this.data = new Uint16Array(packed)
    this.kinds = kinds
    this.roads = roads
  }
  *near(cx: number, cz: number, radius: number): Generator<StreetTree> {
    const data = this.data,
      limit = radius * radius
    for (let i = 0; i < data.length; i += 4) {
      const x = this.ox + data[i] * 0.1,
        z = this.oz + data[i + 1] * 0.1
      if ((cx - x) ** 2 + (cz - z) ** 2 > limit) continue
      const code = data[i + 2]
      yield {
        x,
        z,
        kind: this.kinds[code >>> 6],
        road: this.roads[data[i + 3]],
        height: code & 31,
        median: !!(code & 32),
      }
    }
  }
}

// Only positions actually accepted by the 3D road/structure tests suppress
// other vegetation. The audit map always retains the full municipal inventory.
export class PlantedTrees {
  private cells = new Map<number, number[]>()
  count = 0
  add(x: number, z: number) {
    const key = Math.floor(x / 8) * 131072 + Math.floor(z / 8)
    let row = this.cells.get(key)
    if (!row) this.cells.set(key, (row = []))
    row.push(x, z)
    this.count++
  }
  near(x: number, z: number, r: number) {
    if (!this.count) return false
    for (let i = Math.floor((x - r) / 8); i <= Math.floor((x + r) / 8); i++) {
      for (let j = Math.floor((z - r) / 8); j <= Math.floor((z + r) / 8); j++) {
        const row = this.cells.get(i * 131072 + j)
        if (!row) continue
        for (let k = 0; k < row.length; k += 2)
          if ((x - row[k]) ** 2 + (z - row[k + 1]) ** 2 < r * r) return true
      }
    }
    return false
  }
}
