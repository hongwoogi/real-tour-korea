import * as T from 'three'
import { solid, surfaces, canvasTexture } from './assets'
import { piece, surface, Batch, v, place } from './geometry'
import { type Frame, type Route, type Link } from './route'
import { coveredLimits, crossSection } from './bore'
import { portal } from './portals'

// Keep sunlight at the entrances. In the interior, attenuate indirect sky
// light and add the diffuse spill from lamp rows beyond the four live lights.
const soot = surfaces.concrete.clone()
soot.color.setHex(0x8e8a80)
soot.roughness = 0.86
soot.userData = { variant: 'tunnel-lining' }
soot.onBeforeCompile = (shader) => {
  shader.vertexShader =
    'attribute vec3 archInfo; varying vec3 bore;\n' +
    shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nbore=archInfo;')
  shader.fragmentShader =
    'varying vec3 bore;\n' +
    shader.fragmentShader
      .replace(
        '#include <map_fragment>',
        `
      #include <map_fragment>
      float wetFoot=1.-smoothstep(.02,.62,bore.y);
      float segment=abs(fract(bore.x*.125+.5)-.5);
      float joint=1.-smoothstep(.00085,.0036,segment);
      diffuseColor.rgb*=1.-.21*wetFoot-.24*joint;
    `,
      )
      .replace(
        '#include <lights_fragment_end>',
        `
      #include <lights_fragment_end>
      float deep=smoothstep(.0,18.,bore.z);
      reflectedLight.indirectDiffuse*=mix(1.,.125,deep);
      reflectedLight.indirectSpecular*=mix(1.,.082,deep);
      float glow=pow(.5+.5*cos(bore.x*.785398),2.);
      reflectedLight.indirectDiffuse+=deep*diffuseColor.rgb*vec3(.175,.111,.064)*(.31+.87*glow);
    `,
      )
}
export const tunnelPaving = surfaces.asphalt.clone()
tunnelPaving.color.multiplyScalar(0.62)
tunnelPaving.userData = { variant: 'tunnel-asphalt' }
const stripe = solid(0xe9e4d5, 0.78),
  trafficLine = solid(0xe6a52b)
const verdigris = solid(0x317061, 0.77)
const railLight = new T.MeshStandardMaterial({ color: 0xfff8db, emissive: 0xffd396, emissiveIntensity: 2.91 })
const hazard = solid(0x242528)
const coping = solid(0x686962, 0.89)
const conduit = solid(0x464843, 0.73, 0.19)
const jacket = solid(0x302e29, 0.52, 0.17)
const amber = solid(0xb89236)
const lamp = new T.MeshStandardMaterial({ color: 0xe6f8fa, emissive: 0xffefd1, emissiveIntensity: 4.4 })
const signs = new Map<string, T.MeshStandardMaterial>()
function plaque(title: string) {
  if (signs.has(title)) return signs.get(title)!
  const map = canvasTexture(768, 156, (c) => {
    c.fillStyle = '#2c3936'
    c.fillRect(0, 0, 768, 156)
    c.lineWidth = 4
    c.strokeStyle = '#b9b9ab'
    c.strokeRect(11, 10, 746, 136)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = '#efede2'
    c.font = '650 84px Pretendard, sans-serif'
    c.fillText(title, 384, 85, 694)
  })
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.53, metalness: 0.23 })
  signs.set(title, mat)
  return mat
}

export function roofY(route: Route, m: number) {
  return route.half(m) > 2.65 ? 5.33 : 4.18
}
export function tunnel(root: T.Group, b: Batch, route: Route, start: number, link: Link) {
  const cover = coveredLimits(route, link),
    { shared, railway } = cover
  const first = Math.max(start, link.start),
    end = Math.min(start + 64, link.end)
  const beginTube = Math.max(cover.start, first),
    endTube = Math.min(cover.end, end)
  const mountain = link.end - link.start > 110
  const nearGate = beginTube === cover.start && route.link(link.start - 0.01).structure !== 2
  const farGate = endTube === cover.end && route.link(link.end + 0.01).structure !== 2
  const origin = root.position
  type Row = { frame: Frame; section: ReturnType<typeof crossSection> }
  const rows = new Map<number, Row>()
  const row = (m: number) => {
    let r = rows.get(m)
    if (!r) {
      const frame = route.frame(m)
      r = { frame, section: crossSection(route, m, frame, shared) }
      rows.set(m, r)
    }
    return r
  }
  const at = (m: number, x: number, y: number) => row(m).frame.offset(x, y).sub(origin)
  const count = 22
  const arch = (m: number, i: number, outer = 0) => {
    const { width, height, spring, center } = row(m).section
    const w = width + outer
    if (i === 0 || i === count) return at(m, center + (i === 0 ? -w : w), -0.34)
    const a = ((i - 1) * Math.PI) / (count - 2)
    return at(m, center - w * Math.cos(a), spring + Math.sin(a) * (height - spring + outer))
  }
  // The parallel motor road is a second, distinct OSM way. The registered
  // carriageway is 6.5 m. Let the shoulders absorb the changing centre gap.
  if (shared) {
    const points: number[] = [],
      index: number[] = [],
      uv: number[] = []
    const n = Math.ceil((end - first) / 1.8),
      hw = shared.carriageway * 0.5
    for (let i = 0; i <= n; i++) {
      const m = first + ((end - first) * i) / n
      const { road, width, center } = row(m).section
      const k = points.length / 3
      const edge = center - width - 0.1
      for (const x of [edge, -1.49]) {
        points.push(...at(m, x, -0.132).toArray())
        uv.push((x - edge) / 4.5, (m - link.start) / 4.5)
      }
      if (i < n) index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
      if (i === 0) continue
      const prev = first + ((end - first) * (i - 1)) / n
      const last = row(prev).section.road
      const bar = (x: number, y: number, w: number, h: number, mat: T.Material, follow = true) =>
        b.beam(mat, at(prev, x + (follow ? last : 0), y), at(m, x + (follow ? road : 0), y), w, h)
      for (const side of [-1, 1]) {
        bar(side * hw, -0.119, 0.119, 0.009, stripe)
        bar(side * 0.112, -0.118, 0.109, 0.009, trafficLine)
      }
      bar(-1.33, 0.0, 0.58, 0.27, surfaces.concrete, false)
      bar(-1.55, 0.175, 0.15, 0.23, surfaces.concrete, false)
      bar(-1.435, 0.8, 0.092, 0.084, coping, false)
      bar(-1.435, 0.494, 0.05, 0.051, coping, false)
      b.box(coping, at(m, -1.435, 0.47), 0.072, 0.692, 0.082, row(m).frame.yaw)
      if (i % 3 === 1) b.box(lamp, at(m, -1.396, 0.735), 0.038, 0.046, 0.143, row(m).frame.yaw)
      bar(1.04, -0.021, 0.19, 0.04, surfaces.concrete, false)
      bar(1.393, -0.026, 0.59, 0.046, surfaces.walk, false)
      bar(0.882, 0.009, 0.076, 0.012, stripe, false)
      bar(-0.921, 0.009, 0.076, 0.012, stripe, false)
    }
    const pavement = surface(root, points, uv, index, tunnelPaving)
    pavement.name = 'tunnel-road:' + shared.road
  }
  if (endTube - beginTube < 0.001) return
  for (const outer of [0, 0.72]) {
    const points: number[] = [],
      uv: number[] = [],
      index: number[] = [],
      archInfo: number[] = []
    const steps = Math.ceil((endTube - beginTube) / 2)
    for (let i = 0; i <= steps; i++) {
      const m = beginTube + (i * (endTube - beginTube)) / steps
      for (let j = 0; j <= count; j++) {
        const q = arch(m, j, outer)
        points.push(q.x, q.y, q.z)
        uv.push(j * (shared ? 0.296 : 0.173), (m - link.start) / 3.13)
        if (!outer)
          archInfo.push(
            m - start,
            q.y + origin.y - row(m).frame.p.y,
            Math.min(m - cover.start, cover.end - m),
          )
        const k = i * (count + 1) + j
        if (j < count && i < steps) index.push(k, k + 1, k + count + 1, k + 1, k + count + 2, k + count + 1)
      }
    }
    const wall = surface(root, points, uv, index, outer ? surfaces.concrete : soot)
    if (!outer) {
      wall.geometry.setAttribute('archInfo', new T.Float32BufferAttribute(archInfo, 3))
      wall.name = 'lining:' + (shared?.name || link.name)
    }
    wall.castShadow = true
  }
  for (const m of [...(nearGate ? [beginTube] : []), ...(farGate ? [endTube] : [])]) {
    if (mountain) {
      portal(root, row(m).frame, row(m).section, shared?.name || link.name, m === endTube, railway)
      continue
    }
    const p: number[] = [],
      uv: number[] = [],
      indices: number[] = []
    for (let j = 0; j <= count; j++) {
      for (const depth of [0, 0.72]) {
        const point = arch(m, j, depth)
        p.push(...point.toArray())
        uv.push(j * 0.21, depth)
      }
      if (j < count) {
        const k = j * 2
        indices.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
        b.bar(coping, arch(m, j), arch(m, j + 1), 0.087)
      }
    }
    surface(root, p, uv, indices, surfaces.concrete).castShadow = true
    const g = place(root, route.frame(m))
    if (m === end) g.rotation.y += Math.PI
    const title = link.name || '자전거 터널'
    piece(g, new T.BoxGeometry(2.19, 0.505, 0.13), coping, v(0, roofY(route, m) + 0.36, 0.058))
    piece(g, new T.PlaneGeometry(2.14, 0.462), plaque(title), v(0, roofY(route, m) + 0.36, 0.128))
    for (const s of [-1, 1]) {
      const width = route.half(m) + 1.39
      const w = at(m, s * width, 1.15)
      b.box(surfaces.concrete, w, 0.94, 2.66, 1.26, route.frame(m).yaw)
      b.box(0x3a3936, at(m, s * width, 0.99), 0.95, 1.62, 1.28, route.frame(m).yaw)
      for (let k = 0; k < 5; k++)
        b.box(amber, at(m, s * width, 0.32 + k * 0.31), 0.97, 0.128, 1.31, route.frame(m).yaw)
    }
  }
  for (let m = beginTube; m < endTube; m += 4) {
    const next = Math.min(endTube, m + 4)
    const a = row(m).section,
      d = row(next).section,
      yaw = row(m).frame.yaw
    for (const side of [1, -1]) {
      const x = a.center + side * (a.width - 0.076),
        x2 = d.center + side * (d.width - 0.076)
      const line = (mat: T.Material | number, y: number, w: number, depth: number) =>
        b.beam(mat, at(m, x, y), at(next, x2, y), w, depth)
      line(0x686762, 0.12, 0.236, 0.245)
      if (shared) {
        line(verdigris, 1.45, 0.054, 0.28)
        line(0xbbbbb4, 1.69, 0.068, 0.066)
      } else if (railway) {
        // Two lines of services on the former railway lining.
        line(conduit, 1.13, 0.033, 0.042)
        line(jacket, 1.78, 0.088, 0.101)
        line(conduit, 1.89, 0.059, 0.035)
        b.box(conduit, at(m, x - side * 0.013, 1.52), 0.115, 0.883, 0.041, yaw)
      } else {
        line(0xb99a4a, 0.23, 0.335, 0.035)
        line(0x7e827e, 1.19, 0.079, 0.075)
        line(0x3e4442, 1.49, 0.05, 0.04)
      }
      b.box(lamp, at(m, x - side * 0.127, 0.514), 0.072, 0.054, 0.139, yaw)
    }
    if (m % 8 === 0) {
      if (!mountain || m % 24 === 0)
        for (let j = 0; j < count; j++) b.bar(0x626362, arch(m, j), arch(m, j + 1), mountain ? 0.021 : 0.045)
    }
  }
  for (let m = Math.ceil(beginTube / 8) * 8; m < endTube; m += 8) {
    const { height: h, center, width, road } = row(m).section
    const yaw = row(m).frame.yaw
    if (link.name === '봉안터널') {
      const side = m % 16 === 0 ? 1 : -1,
        x = side * (width - 0.213)
      b.box(0x494b48, at(m, x, 2.39), 0.225, 0.085, 0.42, yaw)
      b.box(railLight, at(m, x, 2.314), 0.177, 0.104, 0.254, yaw)
    } else if (shared) {
      for (const x of [road - 1.66, road + 1.72, -0.76]) {
        const y = h - 0.18 - 3.74 * (1 - Math.sqrt(1 - ((x - center) / width) ** 2))
        b.box(hazard, at(m, x, y), 0.45, 0.167, 1.14, yaw)
        b.box(lamp, at(m, x, y - 0.094), 0.3, 0.07, 0.91, yaw)
      }
    } else {
      b.box(0x3b4143, at(m, center, h - 0.052), 0.37, 0.149, 1.73, yaw)
      b.box(lamp, at(m, center, h - 0.136), 0.214, 0.065, railway ? 0.82 : 1.55, yaw)
    }
  }
}

// Adjacent lights are reused as the camera travels inside an underpass.
