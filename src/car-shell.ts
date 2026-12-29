import * as T from 'three'

// Simplified body for distant bays and street traffic. Keep the wheelbase,
// roof, windscreen and sill aligned with the full vehicle, so the silhouette
// and reflections stay at the same height as a car changes LOD.
type Point = [number, number, number]
type Coating = [number, number, number, number, number]
const body: Coating = [0xffffff, 1, 0.27, 0.41, 0]
const glass: Coating = [0x28333e, 0, 0.135, 0.57, 0]
const tyre: Coating = [0x191b22, 0, 0.84, 0.07, 0]
const trim: Coating = [0x282931, 0, 0.31, 0.37, 0]
const lamp: Coating = [0xe7e9e1, 0, 0.21, 0.49, 0.31]
const red: Coating = [0xa61c0e, 0, 0.28, 0.22, 0.52]

export function distantCar(van: boolean) {
  const xyz: number[] = [],
    rgb: number[] = [],
    response: number[] = [],
    ids: number[] = []
  function quad(a: Point, b: Point, c: Point, d: Point, [color, ...material]: Coating) {
    const i = xyz.length / 3,
      tint = new T.Color(color)
    ids.push(i, i + 1, i + 2, i, i + 2, i + 3)
    for (const p of [a, b, c, d]) {
      xyz.push(...p)
      rgb.push(tint.r, tint.g, tint.b)
      response.push(...material)
    }
  }
  // The next cross section encloses a strip of bodywork or glass.
  function ring(y: number, x: number, rear: number, front: number): Point[] {
    return [
      [-x, y, rear],
      [-x, y, front],
      [x, y, front],
      [x, y, rear],
    ]
  }
  let lower = ring(0.16, 0.752, van ? -2.41 : -2.08, van ? 2.41 : 2.08)
  function panel(r: Point[], side: Coating, front = side, rear = side) {
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) % 4
      quad(lower[k], lower[j], r[j], r[k], k === 1 ? front : k === 3 ? rear : side)
    }
    lower = r
  }
  panel(ring(0.29, 0.81, van ? -2.47 : -2.18, van ? 2.47 : 2.19), trim)
  if (van) {
    panel(ring(0.95, 0.834, -2.46, 2.35), body)
    panel(ring(1.09, 0.824, -2.46, 1.74), body)
    panel(ring(1.66, 0.813, -2.46, 1.34), body, glass)
    panel(ring(2.04, 0.79, -2.45, 1.21), body)
    panel(ring(2.12, 0.71, -2.36, 1.04), body)
    for (const s of [-1, 1]) {
      const a: Point = [s * 0.832, 1.11, 0.63],
        b: Point = [s * 0.822, 1.61, 0.63]
      const c: Point = [s * 0.822, 1.61, 1.31],
        d: Point = [s * 0.832, 1.11, 1.66]
      if (s > 0) quad(a, b, c, d, glass)
      else quad(d, c, b, a, glass)
    }
  } else {
    panel(ring(0.76, 0.83, -2.13, 2.14), body)
    panel(ring(0.88, 0.804, -2.11, 1.86), body)
    panel(ring(0.887, 0.735, -1.74, 1.02), body)
    panel(ring(1.228, 0.646, -1.09, 0.32), glass)
    panel(ring(1.29, 0.56, -0.94, 0.21), body)
  }
  quad(lower[0], lower[1], lower[2], lower[3], body)
  for (const side of [-1, 1]) {
    const rear = van ? -2.47 : -2.147,
      front = van ? 2.403 : 2.158
    const x = side * 0.62,
      lo = van ? 0.62 : 0.753
    quad(
      [x + 0.165, lo, rear],
      [x - 0.165, lo, rear],
      [x - 0.165, van ? 1.75 : 0.88, rear],
      [x + 0.165, van ? 1.75 : 0.88, rear],
      red,
    )
    quad(
      [x - 0.165, 0.669, front],
      [x + 0.165, 0.669, front],
      [x + 0.165, 0.755, front],
      [x - 0.165, 0.755, front],
      lamp,
    )
    for (const z of van ? [-1.38, 1.67] : [-1.19, 1.35]) {
      const hub: Point = [side * 0.849, 0.3, z]
      const wheel = (i: number, x: number): Point => [
        x,
        0.3 + 0.3 * Math.cos((i * Math.PI) / 4),
        z + 0.3 * side * Math.sin((i * Math.PI) / 4),
      ]
      for (let j = 0; j < 8; j++) {
        const p = wheel(j, hub[0]),
          q = wheel(j + 1, hub[0])
        quad(q, p, wheel(j, side * 0.6), wheel(j + 1, side * 0.6), tyre)
        if (j % 2 === 0) quad(hub, p, q, wheel(j + 2, hub[0]), tyre)
      }
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setIndex(ids)
  geometry.setAttribute('position', new T.Float32BufferAttribute(xyz, 3))
  geometry.computeVertexNormals()
  const pack = (a: number[]) => a.map((v) => Math.round(255 * v))
  geometry.setAttribute('color', new T.Uint8BufferAttribute(pack(rgb), 3, true))
  geometry.setAttribute('finish', new T.Uint8BufferAttribute(pack(response), 4, true))
  geometry.setAttribute('axle', new T.Uint8BufferAttribute(new Uint8Array((xyz.length / 3) * 2), 2))
  return geometry
}
