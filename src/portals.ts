import * as T from 'three'
import { canvasTexture, surfaces } from './assets'
import { Batch, piece, place, v } from './geometry'
import { random, type Frame } from './route'
import type { crossSection } from './bore'

const names = new Map<string, T.MeshStandardMaterial>()
function letters(text: string) {
  let mat = names.get(text)
  if (mat) return mat
  const map = canvasTexture(512, 104, (c) => {
    c.font = '830 81px Pretendard, sans-serif'
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineJoin = 'round'
    c.strokeStyle = '#252520'
    c.lineWidth = 7
    c.strokeText(text, 256, 54, 492)
    c.fillStyle = '#f6f7f4'
    c.fillText(text, 256, 54, 492)
  })
  mat = new T.MeshStandardMaterial({
    map,
    roughness: 0.63,
    alphaTest: 0.48,
    emissive: 0x92989b,
    emissiveIntensity: 0.14,
  })
  names.set(text, mat)
  return mat
}

// Portal details are photo-based approximations. The opening is generated
// from the same transverse section as the lining and the earth above it.
export function portal(
  root: T.Group,
  frame: Frame,
  section: ReturnType<typeof crossSection>,
  name: string,
  far: boolean,
  railway: boolean,
) {
  const { center, width: w, spring, height: h } = section
  const g = place(root, frame, center)
  g.name = 'portal:' + name
  if (far) g.rotation.y += Math.PI
  const side = w + 1.31,
    top = h + 1.37
  const b = new Batch(g)
  const shape = new T.Shape()
  shape.moveTo(-side, -1.23)
  shape.lineTo(-w, -1.23)
  for (let j = 0; j <= 32; j++) {
    const a = (Math.PI * j) / 32
    shape.lineTo(-w * Math.cos(a), spring + (h - spring) * Math.sin(a))
  }
  shape.lineTo(w, -1.23)
  shape.lineTo(side, -1.23)
  shape.lineTo(side, top)
  shape.lineTo(-side, top)
  shape.closePath()
  const face = new T.ExtrudeGeometry(shape, { depth: 1.12, bevelEnabled: false })
  const uv = face.attributes.uv
  for (let j = 0; j < uv.count; j++) uv.setXY(j, uv.getX(j) / 3.72, uv.getY(j) / 3.72)
  piece(g, face, railway ? surfaces.pier : surfaces.concrete, v(0, 0, -1.04))
  b.box(surfaces.formwork, v(0, top, -0.33), side * 2 + 0.14, 0.14, 1.07)
  for (const s of [-1, 1]) {
    // The splayed retaining wall has a sloping cap and a deeper foot.
    const a = v(s * (side - 0.1), top - 0.1, 0.05),
      d = v(s * (side + 2.3), 0.64, 4.9)
    const bottom = v(s * (side + 2.3), -0.76, 4.9),
      foot = v(s * (side - 0.1), -1, 0.05)
    const polygon = new T.BufferGeometry()
    polygon.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        [...a.toArray(), ...d.toArray(), ...bottom.toArray(), ...foot.toArray()],
        3,
      ),
    )
    polygon.setAttribute('uv', new T.Float32BufferAttribute([0, 1.72, 1.38, 0.32, 1.38, 0, 0, 0], 2))
    polygon.setIndex([0, 1, 2, 0, 2, 3])
    polygon.computeVertexNormals()
    piece(g, polygon, surfaces.formwork, v())
    b.beam(surfaces.pier, a, d, 0.33, 0.16)
    b.box(surfaces.formwork, v(s * (side - 0.08), top * 0.49, 0.12), 0.35, top + 0.04, 0.39)
    b.box(0x5f6364, v(s * (w + 0.045), 1.19, 0.084), 0.042, 2.48, 0.073)
  }
  if (railway) {
    // Traces of the old railway, including wall conduits, electrical
    // cabinets, hanging name letters and vegetation over the concrete lip.
    const sign = piece(g, new T.PlaneGeometry(2.87, 0.563), letters(name), v(0, h - 0.64, 0.192))
    sign.castShadow = false
    for (const s of [-1, 1]) b.bar(0x353738, v(s * 0.68, h - 0.58, 0.13), v(s * 0.68, h + 0.21, 0.13), 0.014)
    b.box(0x787b76, v(-w - 0.52, 2.37, 0.212), 0.55, 0.7, 0.29)
    b.box(0x333835, v(-w - 0.52, 2.51, 0.366), 0.28, 0.087, 0.023)
    for (const cy of [2.16, 2.02]) b.box(0x3f494b, v(-w - 0.52, cy, 0.36), 0.37, 0.034, 0.023)
    b.box(0x35587c, v(w + 0.58, 2.11, 0.112), 0.62, 0.72, 0.061)
    for (let j = 0; j < 4; j++)
      b.box(0xb0c9cd, v(w + 0.58, 2.26 - j * 0.083, 0.149), 0.41 - (j % 2) * 0.07, 0.032, 0.02)
    b.bar(0x888883, v(-w - 0.32, 2.74, 0.19), v(-w - 0.32, 3.36, 0.19), 0.046)
    b.bar(0xc6c4b9, v(-w - 0.32, 3.33, 0.19), v(-w - 0.32, 3.33, 0.67), 0.045)
    b.box(0xebece4, v(-w - 0.32, 3.25, 0.65), 0.185, 0.163, 0.303)
    b.box(0x202520, v(-w - 0.32, 3.25, 0.81), 0.116, 0.116, 0.022)
    const plants = new T.Group(),
      ivyGroup = new Batch(plants),
      lod = new T.LOD()
    lod.addLevel(plants, 0).addLevel(new T.Group(), 74, 0.06)
    g.add(lod)
    const r = random(Math.round(frame.p.x * 100))
    const ivy = name === '봉안터널' ? 1 : 0.34 + r() * 0.44
    for (let j = 0; j < 31; j++) {
      const x = (r() * 2 - 1) * side
      const bunch = 0.46 + r() * 0.64
      const level = top - 0.013 + r() * 0.21
      b.model('hazel-shrub2', v(x, level, -r() * 1.22), bunch + 0.57, r() * 6.28, 0xaabd82, true, 1.28)
      if (r() > ivy) continue
      const reach = Math.abs(x) > w + 0.24 ? 3.7 : top - h + 0.21
      const depth = Math.min(reach, 0.33 + r() ** 0.91 * 3.5) * (0.76 + r() * 0.23)
      const trail = (px: number, d: number, z: number, angle: number) => {
        const leaf = new T.Color(0x94b873).multiplyScalar(0.61 + 0.66 * r())
        ivyGroup.model(
          'hanging-vine-curtain1',
          v(px, top - d + 0.16, z),
          d,
          angle,
          leaf,
          true,
          1.32 + r() * 0.65,
          r() * 0.25 - 0.125,
        )
      }
      trail(x, depth, 0.266 + r() * 0.15, r() * 6.28)
      if (r() < 0.68)
        trail(x + r() * 0.38 - 0.19, depth * (0.52 + 0.46 * r()), 0.143 + r() * 0.17, r() * 6.28)
    }
    ivyGroup.finish()
  } else {
    b.box(0x414951, v(0, h + 0.562, 0.122), 4.89, 0.76, 0.097)
    piece(g, new T.PlaneGeometry(3.6, 0.633), letters(name), v(0, h + 0.566, 0.188))
    for (const s of [-1, 1]) {
      b.box(0x252927, v(s * (w + 0.66), 1.05, 0.18), 0.67, 1.76, 0.12)
      for (let i = 0; i < 2; i++) {
        const y = 0.69 + i * 0.73
        b.beam(0xf2ac0a, v(s * (w + 0.89), y + 0.29, 0.265), v(s * (w + 0.431), y, 0.265), 0.14, 0.13)
        b.beam(0xf2ac0a, v(s * (w + 0.89), y - 0.29, 0.265), v(s * (w + 0.431), y, 0.265), 0.14, 0.13)
      }
    }
  }
  b.finish()
}
