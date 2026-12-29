import * as T from 'three'

// The two skins have the same nape in head-joint space. Follow the existing
// tapered hair with overlapping locks, leaving a few ends free of the tie.
// These patches are merged into the headwear draw, without alpha cards.
export function tiedHair(walking = false) {
  const v = (x: number, y: number, z: number) => new T.Vector3(x, y, z).multiplyScalar(0.001)
  const guide = new T.CatmullRomCurve3([
    v(0, 43, -106),
    v(0, 18, -110),
    v(0, 0, -119),
    v(0, -22, -132),
    v(-1, -41, -129),
    v(0, -77, -125),
    v(0, -96, -122),
    v(1, -116, -128),
  ])
  const patches: T.BufferGeometry[] = []
  function strand(points: T.Vector3[], radius: (t: number) => number, tint: number, sides: number) {
    const curve = new T.CatmullRomCurve3(points)
    const steps = points.length + 2
    const g = new T.TubeGeometry(curve, steps, 0.001, sides, false)
    g.deleteAttribute('uv')
    const p = g.getAttribute('position')
    const c = new T.Color(tint)
    const colors: number[] = []
    const offset = new T.Vector3()
    for (let i = 0; i <= steps; i++) {
      const t = i / steps,
        base = curve.getPointAt(t)
      for (let j = 0; j <= sides; j++) {
        const n = i * (sides + 1) + j
        offset.fromBufferAttribute(p, n).sub(base).multiplyScalar(radius(t)).add(base)
        p.setXYZ(n, offset.x, offset.y, offset.z)
        const shine = 0.87 + 0.22 * Math.cos((4 * Math.PI * j) / sides + 0.57 * t)
        colors.push(c.r * shine, c.g * shine, c.b * shine)
      }
    }
    g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    patches.push(g)
  }
  const browns = walking ? [0x3f2a22, 0x302019, 0x473328, 0x291d16] : [0x30221b, 0x1e1614, 0x241a18, 0x38241b]
  for (let i = 0; i < 14; i++) {
    const fine = i >= 10,
      points: T.Vector3[] = []
    const length = 0.835 + 0.156 * (0.5 + 0.5 * Math.sin(35.19 * i))
    for (let j = 0; j <= 8; j++) {
      const t = j / 8,
        u = t * length
      const a = i * 2.4 + u * 0.96 + 0.23 * Math.cos(6.3 * u + i)
      const spread = 1 + Math.max(0, u - 0.75) * 3
      const r = (13 - 5.2 * u + (fine ? 4 : 0) + 1.46 * Math.sin(10 * u + 2 * i)) * spread
      const point = guide
        .getPoint(u)
        .add(v(Math.cos(a) * r + (0.9 + 12 * Math.sin(3.3 * i)) * u ** 4, 0, Math.sin(a) * r - 9 * u ** 4))
      points.push(point)
    }
    strand(points, (t) => (fine ? 1.51 : 6.18) * (1 - 0.52 * t - 0.43 * t ** 6), browns[i % 4], fine ? 4 : 6)
  }
  strand(
    [v(0, -6, -123), v(0, -12, -127), v(0, -17, -130)],
    (t) => 18.3 + 0.63 * Math.sin(t * 3.14),
    walking ? 0x201d1a : 0x141a23,
    12,
  )
  return patches
}
