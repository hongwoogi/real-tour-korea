import * as T from 'three'
import { compact } from './budget'
import { random } from './route'

import { plantClock } from './foliage'

export function animateReeds(shader: T.WebGLProgramParametersWithUniforms) {
  shader.uniforms.windTime = plantClock
  shader.vertexShader =
    'uniform float windTime;\n' +
    shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 a=(modelMatrix*instanceMatrix[3]).xyz;
        float gust=sin(windTime*1.83+dot(a.xz,vec2(.208,.87))+.34*position.x);
        transformed.xz+=vec2(.047,.021)*gust*position.y*position.y;
      #endif
    `,
    )
}

// The same clump supplies the close geometry and the cutout rendered for
// distant banks. Gradients are in linear light. All instances share one mesh.
export function reedBed(distant = false) {
  const rng = random(915228),
    scene = new T.Group()
  const points: number[] = [],
    normals: number[] = [],
    indices: number[] = [],
    colours: number[] = []
  const blade = new T.Color(),
    tip = new T.Color()
  const segment = (
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    w: number,
    tone: T.Color,
    value: number,
    join: boolean,
  ) => {
    if (distant) w *= 2.55
    const k = points.length / 3
    for (const s of [-1, 1]) {
      points.push(x + s * w * dx, y, z + s * w * dz)
      normals.push(-0.54 * dz, 0.842, 0.54 * dx)
      colours.push(tone.r * value, tone.g * value, tone.b * value)
    }
    if (join) indices.push(k - 2, k, k - 1, k - 1, k, k + 1)
  }
  const n = distant ? 17 : compact ? 38 : 70
  for (let i = 0; i < n; i++) {
    const radius = Math.sqrt(rng()),
      a = i * 2.39996 + rng() * 0.47,
      dx = Math.cos(a),
      dz = Math.sin(a)
    const x = dx * radius * 0.531,
      z = dz * radius * 0.43
    const stem = rng() < 0.39
    const h = (0.671 + 0.68 * rng()) * (1.21 - radius * 0.32) * (stem ? 1.23 : 1)
    const curve = 0.07 + radius * (stem ? 0.18 : 0.47)
    const lean = 0.13 * rng() + curve * dx,
      side = curve * dz
    blade
      .setHex(0x657235)
      .lerp(tip.setHex(0xb59853), rng() ** 1.6)
      .multiplyScalar(0.81 + 0.41 * rng())
    const point = (t: number, w: number, c: T.Color, strength: number, join = true) => {
      segment(x + lean * t * t, t * h, z + side * t * t, dz, -dx, w, c, strength, join)
    }
    point(0, 0.018, blade, 0.3, false)
    point(0.49, 0.015, blade, 0.82)
    point(1, stem ? 0.007 : 0, blade, 1.27)
    if (stem) {
      tip.setHex(0xdfc790).lerp(new T.Color(0x967455), rng() * 0.85)
      point(0.89, 0.006, tip, 0.85, false)
      point(0.976, 0.034, tip, 0.98)
      point(1.064, 0.023, tip, 1.15)
      point(1.14, 0, tip, 1.32)
    }
    // Drooping leaves grow on both sides at different heights.
    const count = distant ? 1 : stem ? 4 : 2
    for (let j = 0; j < count; j++) {
      const t = 0.105 + (0.62 * (j + rng() * 0.78)) / count,
        b = a + 3.14159 * j + rng() * 0.98,
        ex = Math.cos(b),
        ez = Math.sin(b)
      const reach = 0.182 + rng() * 0.28,
        rise = reach * (0.48 + 0.53 * rng())
      const sx = x + t * t * lean,
        sz = z + t * t * side
      segment(sx, h * t, sz, ez, -ex, 0.008, blade, 0.47 + t, false)
      segment(
        sx + ex * 0.38 * reach,
        h * t + rise * 0.74,
        sz + ez * 0.38 * reach,
        ez,
        -ex,
        0.026,
        blade,
        0.91 + t,
        true,
      )
      segment(
        sx + ex * reach,
        h * t + rise * (0.39 + rng() * 0.63),
        sz + ez * reach,
        ez,
        -ex,
        0,
        blade,
        1.22 + t,
        true,
      )
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute(
    'normal',
    new T.Int8BufferAttribute(
      normals.map((n) => Math.round(127 * n)),
      3,
      true,
    ),
  )
  g.setAttribute(
    'color',
    new T.Uint8BufferAttribute(
      colours.map((v) => Math.min(255, Math.round(v * 255))),
      3,
      true,
    ),
  )
  g.setIndex(indices)
  const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.93 })
  mat.name = distant ? '먼 갈대' : '갈대'
  mat.userData.variant = 'river-reeds'
  mat.onBeforeCompile = animateReeds
  scene.add(new T.Mesh(g, mat))
  const bounds = new T.Box3().setFromObject(scene)
  return { scene, animations: [], size: bounds.getSize(new T.Vector3()), min: bounds.min }
}
