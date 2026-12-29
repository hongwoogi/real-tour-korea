import { atFence, clearBank, canalCut } from './roadside'
import { cuttings } from './cuttings'
import { hogye, hogyeSurface, hogyeVerge } from './hogye'
import { anyangLanding } from './walkway'
import { vergeCrown } from './crown-clearance'
import { passBarrier } from './ihwa'
import { endArchSetback } from './arches'
import { paldang } from './paldang'
import { roadDeck } from './road-deck'
import { fieldBoundary, isApron, junction } from './wontong'
import { crosswalkSurface, drawCrosswalks } from './crosswalks'
import { atLookout, drawLookouts } from './lookouts'
import { anyang } from './anyang'
import * as T from 'three'
import { Route, random, clamp } from './route'
import { Batch, surface, v } from './geometry'
import { surfaces, canvasTexture, solid, variationTexture } from './assets'
import { plaza, archAt, kiosk } from './plaza'
import { type Ground } from './terrain'
import { understory } from './verge'
import { Shoulder } from './shoulder'
import { tunnel, tunnelPaving } from './tunnel'
import { railwayBridge, roadside } from './crossings'
import { finishGate } from './finish'
import { clearing } from './landmarks'
import { jeongseojinRoad, crossing as atCrosswalk } from './junction'
import { boothOffset, chunkSize, roadSpans, waterSide } from './roadside'

const paint = (color: number) =>
  new T.MeshStandardMaterial({
    color,
    side: T.DoubleSide,
    roughness: 0.82,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
const stripe = paint(0xdad7c9),
  median = paint(0xd2aa61)
const blueStripe = paint(0x548fb0)
const metal = solid(0xb6bdba, 0.37, 0.48)
const roadMark = new T.MeshStandardMaterial({
  map: canvasTexture(512, 1024, (c) => {
    c.lineJoin = 'round'
    c.lineCap = 'round'
    c.strokeStyle = '#dfdacc'
    c.lineWidth = 10
    c.scale(2, 3.3)
    for (const x of [60, 195]) {
      c.beginPath()
      c.arc(x, 222, 41, 0, 7)
      c.stroke()
    }
    c.stroke(
      new Path2D(
        'M60 222 L98 157 L169 157 L118 222 Z M118 222 L87 132 M68 132 H103 M195 222 L160 128 L185 128 M128 86 V20 M79 60 L128 15 L177 60',
      ),
    )
  }),
  alphaTest: 0.34,
  roughness: 0.91,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -1,
})
// Fine aggregate showing through paint, worn in patches rather than at
// every tile boundary. World rebasing is a multiple of all four periods.
for (const mat of [stripe, median, blueStripe, roadMark]) {
  mat.userData.variant = mat === roadMark ? 'cycle-stencil' : 'road-paint'
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.wearNoise = { value: variationTexture }
    shader.vertexShader =
      'varying vec2 paintPoint;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
      #include <project_vertex>
      paintPoint=transformed.xz+modelMatrix[3].xz;`,
      )
    shader.fragmentShader =
      'varying vec2 paintPoint;uniform sampler2D wearNoise;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float wearBand=texture2D(wearNoise,paintPoint*.00390625).r;
      float chips=texture2D(wearNoise,paintPoint*.0625).r;
      float stone=texture2D(wearNoise,paintPoint*.3125).r;
      float scuff=wearBand*.26+chips*.31+stone*.43;
      if(scuff<.236)discard;
      diffuseColor.rgb*=mix(.38,1.027,smoothstep(.233,.52,scuff))*(.79+.25*wearBand);
    `,
      )
  }
}
const joint = paint(0x484843)
// The exposed supports of Hwangsan Berang-gil are light tubular
// steel with blue crossheads. Follow each streamed road chunk's frame.
function berangDeck(
  batch: Batch,
  track: Route,
  base: T.Vector3,
  start: number,
  begin: number,
  end: number,
  near: boolean,
) {
  const steel = 0xb1b8b7,
    blue = 0x216291,
    cap = 0x3976a2
  const p = (d: number, x: number, h: number) =>
    track
      .frame(start + d)
      .offset(x, h)
      .sub(base)
  const n = Math.ceil((end - begin) / 5.29)
  for (const s of [-1, 1])
    for (let i = 0; i < n; i++) {
      const a = begin + ((end - begin) * i) / n,
        c = begin + ((end - begin) * (i + 1)) / n
      batch.beam(blue, p(a, 1.301 * s, -0.484), p(c, 1.301 * s, -0.484), 0.214, 0.592)
      batch.beam(cap, p(a, 1.317 * s, -0.756), p(c, 1.317 * s, -0.756), 0.288, 0.127)
    }
  for (let m = Math.ceil((start + begin) / 8) * 8; m < start + end; m += 8) {
    if (!track.pierClear(m)) continue
    const f = track.frame(m)
    const q = (x: number, h: number, z = 0) => f.offset(x, h, z).sub(base)
    batch.beam(blue, q(-1.727, -0.948), q(1.727, -0.948), 0.83, 0.398)
    for (const s of [-1, 1]) {
      const x = s * 1.314
      batch.bar(steel, q(x, -21.71), q(x, -1.094), 0.236)
      batch.bar(cap, q(x, -1.438), q(x, -1.065), 0.343)
      if (near) {
        batch.bar(blue, q(x, -1.535), q(x, -1.389), 0.311)
        for (const dir of [-1, 1])
          batch.beam(cap, q(x, -0.939, dir * 0.203), q(x, -0.59, dir * 0.772), 0.259, 0.254)
      }
    }
    if (m % 24 === 0) batch.beam(blue, q(-1.323, -4.01), q(1.323, -4.01), 0.286, 0.252)
  }
}

export function roadChunk(
  track: Route,
  id: number,
  near: boolean,
  ground: Ground,
  mobile = false,
  reverse = false,
) {
  const root = new T.Group(),
    batch = new Batch(root),
    start = id * chunkSize
  if (start > track.total) return root
  root.userData.routeChunk = true
  const terminal = start <= track.total && start + 64 > track.total
  const base = track.pos(start)
  root.position.copy(base)
  const r = random(100233 + id * 7777),
    section = track.section(start)
  const square = clamp(archAt - start, 0, 64)
  const coast = start < 320,
    spans = roadSpans(track, start)
  const half = coast ? 2.42 : 1.93
  const marked = track.link(start + 24)
  const frameList = new Map<number, ReturnType<Route['frame']>>()
  function frame(d: number) {
    if (!frameList.has(d)) {
      const f = track.frame(start + d),
        delta = track.half(start + d) - half
      const offset = (x = 0, y = 0, z = 0) => {
        const fixed = coast ? clamp((4.1 - Math.abs(x)) / (4.1 - half - 0.2)) : 1
        return f.offset(x + fixed * delta * Math.sign(x) * clamp((Math.abs(x) - 0.08) / (half - 0.32)), y, z)
      }
      frameList.set(d, { ...f, offset })
    }
    return frameList.get(d)!
  }
  const vertex = (d: number, x: number, y = 0) => frame(d).offset(x, y).sub(base)
  const shoulder = new Shoulder(root, ground, start, frame, near)
  // Keep all UVs local so the aggregate stays crisp hundreds of kilometres from Incheon.
  type Strip = { vertices: number[]; uv: number[]; triangles: number[]; cover?: number[]; edges?: number[] }
  const bands = new Map<T.Material, Strip>()
  function band(
    material: T.Material,
    left: number,
    right: number,
    yl = 0,
    yr = yl,
    period = 3,
    from = 0,
    to = 64,
    physical = 0,
  ): void {
    if (to <= from) return
    if (right < left) return band(material, right, left, yr, yl, period, from, to, physical)
    if (!bands.has(material))
      bands.set(material, {
        vertices: [],
        uv: [],
        triangles: [],
        cover: material.userData.puddle ? [] : undefined,
        edges: ['wear-asphalt', 'wear-road', 'wear-pavers', 'wear-sidewalk', 'wear-chipseal'].includes(
          material.userData.variant,
        )
          ? []
          : undefined,
      })
    const { vertices, uv, triangles, cover, edges } = bands.get(material)!
    const first = vertices.length / 3
    const steps = Math.ceil((to - from) / (near ? 1 : 2)),
      phase = (start % (period * 96)) / period
    for (let i = 0; i <= steps; i++) {
      const d = from + ((to - from) * i) / steps
      if (physical) {
        const f = frame(d),
          scale = track.half(start + d) / physical
        vertices.push(
          ...f.p
            .clone()
            .addScaledVector(f.right, scale * left)
            .add(v(0, yl, 0))
            .sub(base)
            .toArray(),
          ...f.p
            .clone()
            .addScaledVector(f.right, scale * right)
            .add(v(0, yr, 0))
            .sub(base)
            .toArray(),
        )
      } else vertices.push(...vertex(d, left, yl).toArray(), ...vertex(d, right, yr).toArray())
      if (edges) {
        const mm = Math.min(65535, Math.round(1000 * (right - left)))
        edges.push(0, mm, mm, 0)
      }
      const j = first + i * 2,
        f = phase + d / period
      uv.push(0, f, (right - left) / period, f)
      if (cover) {
        const dry = ground.shelter(start + d)
        cover.push(dry, dry)
      }
      if (i < steps) triangles.push(j, j + 1, j + 2, j + 1, j + 3, j + 2)
    }
  }
  if (id === 0) plaza(root, track)
  drawLookouts(batch, track, start, near)
  cuttings(batch, ground, start, near, mobile)
  if (start < hogye.join && start + 64 > hogye.turn - 21) hogyeVerge(batch, ground, start, near, mobile)
  if (start < junction.end + 12 && start + 64 > junction.start)
    fieldBoundary(batch, track, ground, start, near)
  if (start === 320) jeongseojinRoad(batch, ground)
  if (start < 85088 && start + 64 > 84504) railwayBridge(batch, track, start, near)
  if (!terminal) roadside(batch, track, ground, start, (s) => (waterSide(track, s) === 1 ? -1 : 1))
  if (square > 0) {
    band(surfaces.pavers, -2.45, 2.45, 0, 0, 2.45, 0, square)
    band(surfaces.walk, -4.1, -2.45, 0, 0, 3.8, 0, square)
    band(surfaces.walk, 2.45, 6.15, 0, 0, 3.8, 0, square)
    band(surfaces.grass, 6.15, 23.6, -0.028, -0.86, 6, 0, square)
    for (const x of [-2.45, 2.42]) band(stripe, x, x + 0.032, 0.002, 0.002, 2, 0, square)
  }
  if (terminal) {
    finishGate(root, track, reverse)
    const arch = track.total - start - endArchSetback
    band(surfaces.terra, -half, half, 0, 0, 2.59, 0, arch)
    band(median, -0.055, 0.055, 0.004, 0.004, 1, 0, arch)
    for (const s of [-1, 1]) {
      band(stripe, s * (half - 0.21), s * (half - 0.13), 0.003, 0.003, 1, 0, arch)
      band(surfaces.concrete, s * half, s * (half + 0.2), 0.001, 0.001, 1.7, 0, arch)
      band(surfaces.concrete, s * (half + 0.2), s * (half + 0.27), 0.001, -0.056, 2, 0, arch)
      const garden = s > 0 ? 5.41 : 7.54
      band(surfaces.grass, s * (half + 0.27), s * garden, -0.047, -0.068, 4.41, 0, arch)
      band(surfaces.slab, s * garden, s * (garden + 0.17), -0.037, -0.037, 1.24, 0, arch)
      band(surfaces.slab, s * (garden + 0.17), s * (garden + 0.21), -0.037, -0.41, 1.24, 0, arch)
    }
    const past = track.total - start + 6.44
    band(surfaces.walk, -3.51, 3.51, 0, 0, 2.38, arch, arch + 1.02)
    band(surfaces.ochre, -3.51, 3.51, 0, 0, 2.11, arch + 1.02, past)
    band(surfaces.terra, -3.51, 3.51, -0.065, -0.065, 2.66, past, past + 1.84)
    for (const s of [-1, 1]) {
      band(surfaces.pavers, s * 3.51, s * 3.7, 0.002, 0.002, 0.76, arch, past)
      band(surfaces.walk, s * 3.7, s * 6.61, -0.02, -0.053, 2.44, arch, past)
      band(surfaces.slab, s * 6.61, s * 6.68, -0.053, -0.153, 1.4, arch, past)
    }
  } else if (square < 64) {
    for (const { way, begin: from, end, approach, path } of spans) {
      const begin = Math.max(square, from)
      if (end <= begin) continue
      if (way.name === '팔당대교') {
        band(surfaces.road, -half, half, 0, 0, 3.78, begin, end)
        paldang(batch, track, way, start, begin, end, near, mobile)
        continue
      }
      if (way.deck) {
        roadDeck(
          batch,
          track,
          way,
          way.deck,
          start,
          begin,
          end,
          near,
          mobile,
          band,
          stripe,
          median,
          blueStripe,
          joint,
        )
        continue
      }
      if (isApron(way)) {
        // Match the continuous grey pavement and the broken left edge.
        band(surfaces.path, -half, half, 0, 0, 4.6, begin, end)
        band(surfaces.path, -half - 4.29, -half, -0.072, -0.002, 4.6, begin, end)
        band(stripe, half - 0.174, half - 0.062, 0.003, 0.003, 2, begin, end)
        for (let d = 0; d < 64; d += 8)
          band(
            stripe,
            -half + 0.058,
            -half + 0.192,
            0.003,
            0.003,
            2,
            Math.max(d, begin),
            Math.min(end, d + 3.82),
          )
        continue
      }
      if (way.name === '수산대교') {
        band(surfaces.pavers, -half, half, 0, 0, 1.85, begin, end)
        for (const x of [-1, 1])
          band(surfaces.concrete, x * half, x * (half + 0.145), -0.005, -0.019, 1.6, begin, end)
        const axis = track.susan!
        const zero = way.start - axis.record.u
        for (const pier of axis.piers) {
          const a = zero + pier - start
          if (a < begin || a >= end) continue
          band(joint, -half, half, 0.003, 0.003, 1, a, Math.min(a + 0.037, end))
        }
        continue
      }
      const newSpan = way.name === '안양천교'
      if (!newSpan)
        for (const side of [-1, 1])
          for (const [a, b] of ground.connections.openBands(start, begin, end, side)) {
            if (side < 0 && path) continue
            if (way.code !== 6) band(surfaces.concrete, side * half, side * (half + 0.17), 0, 0, 1.4, a, b)
            band(surfaces.concrete, side * (half + 0.17), side * (half + 0.17), 0, -0.105, 1.4, a, b)
          }
      const shared = way.shared,
        tube = way.structure === 2
      const paved = newSpan || section === 3 || way.code === 5 || shared || tube
      const mid = start + (begin + end) * 0.5
      const besideRiver = mid >= hogye.river && mid < hogye.corner
      const observed =
        way.name === '상주보' && way.structure === 1
          ? surfaces.road
          : way.name === '선동~미사동'
            ? surfaces.misaCycle
            : mid >= 133245 && mid < 133493
              ? surfaces.slab
              : hogyeSurface(mid)
      const finish = observed
        ? observed
        : tube
          ? way.start === track.context.dodong?.start
            ? surfaces.road
            : tunnelPaving
          : approach && way.structure === 0
            ? surfaces.terra
            : way.code === 6
              ? surfaces.rock
              : way.code === 3
                ? surfaces.deck
                : way.code === 2
                  ? surfaces.slab
                  : way.code === 4
                    ? surfaces.pavers
                    : paved
                      ? surfaces.asphalt
                      : section < 2
                        ? surfaces.road
                        : surfaces.chipseal
      const period = way.code === 3 ? 1.86 : way.code === 2 ? 3.24 : shared ? 5.05 : 4.41
      // Lane widths refer to the full carriageway at this span. Taper the
      // complete cross-section into the next width together, including the
      // cycle lane. The centreline stays in the original map coordinates.
      const h = way.half
      const strip = (
        mat: T.Material,
        left: number,
        right: number,
        y = 0.003,
        yy = y,
        size = 3,
        a = begin,
        b = end,
      ) => band(mat, left, right, y, yy, size, a, b, h)
      const bikeway = way.cycleRatio * h
      const lo = -h + (way.cycle < 0 || way.both ? bikeway : 0)
      const hi = h - (way.cycle > 0 || way.both ? bikeway : 0)
      if (way.cycle) {
        strip(finish, lo, hi, 0, 0, period)
        const separated = Math.abs(way.cycle) === 2
        for (const side of [-1, 1]) {
          if (!way.both && Math.sign(way.cycle) !== side) continue
          const inside = side * (h - bikeway)
          strip(
            way.survey === 'pass' ? surfaces.oxide : separated ? surfaces.road : surfaces.path,
            inside,
            h * side,
            0,
            0,
            3.73,
          )
          for (const [a, b] of ground.connections.openBands(start, begin, end, side)) {
            strip(stripe, inside - 0.058, inside + 0.058, 0.004, 0.004, 2, a, b)
            if (way.survey !== 'pass')
              strip(blueStripe, side * (h - 0.262), side * (h - 0.188), 0.004, 0.004, 2, a, b)
            if (!separated) continue
            // Keep the low divider away from junction mouths and from
            // merging riders where the number or side of the lanes changes.
            const t0 = track.link(way.start - 0.02),
              t1 = track.link(way.end + 0.02)
            const startLip = Math.max(
              a,
              t0.cycle === way.cycle && t0.both === way.both ? a : way.start - start + 12,
            )
            const endLip = Math.min(
              b,
              t1.cycle === way.cycle && t1.both === way.both ? b : way.end - start - 12,
            )
            if (endLip <= startLip) continue
            const curb = (x: number) => inside + side * x
            strip(surfaces.concrete, curb(-0.124), curb(-0.089), 0.001, 0.105, 2.25, startLip, endLip)
            strip(surfaces.concrete, curb(-0.089), curb(0.089), 0.105, 0.105, 2.25, startLip, endLip)
            strip(surfaces.concrete, curb(0.089), curb(0.124), 0.105, 0.001, 2.25, startLip, endLip)
          }
          const sign = way.both ? side : 1
          const d = 26
          if (d > begin + 2 && d < end - 2 && !ground.connections.sideOpen(start + d, side, 2)) {
            const f = track.frame(start + d),
              centre = side * track.half(start + d) * (1 - way.cycleRatio * 0.5)
            if (!bands.has(roadMark)) bands.set(roadMark, { vertices: [], uv: [], triangles: [] })
            const { vertices, uv, triangles } = bands.get(roadMark)!,
              i = vertices.length / 3
            for (const [x, z] of [
              [-0.49, -1.12],
              [0.49, -1.12],
              [0.49, 1.12],
              [-0.49, 1.12],
            ])
              vertices.push(
                ...f
                  .offset(centre + sign * x, 0.007, sign * z)
                  .sub(base)
                  .toArray(),
              )
            uv.push(0, 0, 1, 0, 1, 1, 0, 1)
            triangles.push(i, i + 1, i + 2, i, i + 2, i + 3)
          }
        }
      } else crosswalkSurface(band, ground.connections.longitudinal, start, begin, end, half, finish, period)
      if (tube) tunnel(root, batch, track, start, way)
      if (way.code === 6 || way.survey === 'track') continue
      if (way.name === '선동~미사동') {
        for (const [a, b] of ground.connections.divider(start, begin, end))
          band(median, -0.045, 0.045, 0.003, 0.003, 2, a, b)
        for (const side of [-1, 1]) {
          band(blueStripe, (half - 0.214) * side, (half - 0.137) * side, 0.003, 0.003, 2, begin, end)
          band(stripe, (half - 0.134) * side, (half - 0.075) * side, 0.003, 0.003, 2, begin, end)
        }
        continue
      }
      if (canalCut(mid) && !shared) {
        band(median, -half - 0.027, -half + 0.09, 0.003, 0.003, 2, begin, end)
        band(stripe, half - 0.148, half - 0.071, 0.003, 0.003, 2, begin, end)
        for (const [a, b] of ground.connections.divider(start, begin, end))
          band(median, -0.047, 0.047, 0.003, 0.003, 2, a, b)
        continue
      }
      if (besideRiver) {
        for (const [a, b] of ground.connections.divider(start, begin, end)) {
          if (shared) band(median, -0.054, 0.054, 0.003, 0.003, 2, a, b)
          else
            for (let d = 0; d < 64; d += 4) {
              band(median, -0.047, 0.047, 0.003, 0.003, 2, Math.max(a, d), Math.min(b, d + 1.18))
            }
        }
        continue
      }
      if (observed === surfaces.oxide) continue
      if (start + end > 484595 && start + begin < 484747) {
        const a = Math.max(begin, 484595 - start),
          b = Math.min(end, 484747 - start)
        strip(surfaces.oxide, h - 0.12, h + 0.525, 0.003, 0.003, 2.8, a, Math.min(b, 484712 - start))
        for (let i = 484661; i <= 484745; i += 7)
          strip(
            surfaces.oxide,
            -h + 0.2,
            -0.08,
            0.002,
            0.002,
            2.8,
            Math.max(a, i - start),
            Math.min(b, i + 1.64 - start),
          )
      }
      if (way.code === 3) {
        for (const side of [-1, 1]) {
          band(stripe, (half - 0.16) * side, (half - 0.1) * side, 0.003, 0.003, 3, begin, end)
          if (way.half > 1.65)
            band(side < 0 ? stripe : median, 0.61 * side, 0.67 * side, 0.003, 0.003, 3, begin, end)
        }
        continue
      }
      for (const side of [-1, 1])
        for (const [a, b] of ground.connections.openBands(start, begin, end, side)) {
          if (way.cycle) {
            strip(stripe, side * (h - 0.15), side * (h - 0.073), 0.003, 0.003, 2, a, b)
            continue
          }
          if (!coast && way.half >= 1.2)
            band(stripe, (half - 0.18) * side, (half - 0.11) * side, 0.002, 0.002, 3, a, b)
          if (
            !canalCut(mid) &&
            (mid < 484584 || mid > 484856) &&
            (shared || (section > 1 && !tube && way.code !== 5 && way.half >= 1.48))
          ) {
            band(blueStripe, (half - 0.302) * side, (half - 0.219) * side, 0.002, 0.002, 2, a, b)
          }
        }
      for (const [a, b] of ground.connections.divider(start, begin, end)) {
        if (shared && (way.cycle || way.oneway || way.lanes > 2)) {
          const n = Math.min(way.lanes || (way.oneway ? 1 : 2), Math.max(1, Math.floor((hi - lo) / 2.35)))
          for (let lane = 1; lane < n; lane++) {
            const x = lo + ((hi - lo) * lane) / n
            if (!way.oneway && lane === Math.ceil(n / 2))
              strip(median, x - 0.061, x + 0.061, 0.004, 0.004, 2, a, b)
            else
              for (let d = 0; d < 64; d += 8)
                strip(stripe, x - 0.066, x + 0.066, 0.004, 0.004, 2, Math.max(a, d), Math.min(b, d + 3.4))
          }
        } else if (shared && way.half > 2.5) band(median, -0.059, 0.059, 0.002, 0.002, 2, a, b)
        else if (way.code !== 5 && way.half >= 1.21 && !shared)
          for (let d = 0; d < 64; d += 4) {
            if (d + 1.29 > a && d < b)
              band(median, -0.048, 0.048, 0.002, 0.002, 2, Math.max(a, d), Math.min(d + 1.29, b))
          }
      }
    }
    drawCrosswalks(band, batch, ground, base, start, stripe, near)
    // Pedestrians crossing the cycling line use transverse stripes. Clip each
    // strip to its own 64 m chunk, including nodes at chunk boundaries.
    for (const [at] of ground.connections.crossings) {
      const a = Math.max(0, at - start - 1.49),
        b = Math.min(64, at - start + 1.49)
      if (a >= b) continue
      const bars = Math.max(3, Math.round((2 * track.half(at)) / 0.79))
      const step = ((half - 0.15) * 2) / bars
      for (let j = 0; j < bars; j++) {
        const u = -half + 0.15 + (j + 0.5) * step
        band(stripe, u - 0.253 * step, u + 0.253 * step, 0.006, 0.006, 2.4, a, b)
      }
    }
    if (
      !ground.connections.sideOpen(start + 24, 1, 1) &&
      !ground.connections.sideOpen(start + 24, -1, 1) &&
      !ground.connections.crossings.some(([s]) => Math.abs(s - start - 24) < 3) &&
      !atCrosswalk(start + 24) &&
      24 > square + 1 &&
      id % 2 === 0 &&
      !marked.cycle &&
      ![1, 3, 5, 6].includes(marked.code) &&
      marked.structure !== 2 &&
      marked.half >= 1.34 &&
      start + 64 < track.total - 60
    )
      for (const side of [1, -1]) {
        const f = frame(24)
        if (!bands.has(roadMark)) bands.set(roadMark, { vertices: [], uv: [], triangles: [] })
        const { vertices, uv, triangles } = bands.get(roadMark)!,
          i = vertices.length / 3
        for (const [x, z] of [
          [-0.55, -1.17],
          [0.55, -1.17],
          [0.55, 1.17],
          [-0.55, 1.17],
        ]) {
          vertices.push(
            ...f
              .offset(side * (half * 0.48 + x), 0.005, z * side)
              .sub(base)
              .toArray(),
          )
        }
        uv.push(0, 0, 1, 0, 1, 1, 0, 1)
        triangles.push(i, i + 1, i + 2, i, i + 2, i + 3)
      }
  }
  if (coast) {
    if (near)
      for (let i = 4; i < 64; i += 31) {
        batch.model('street-gully-grate1', vertex(i, -4.59, -0.479), 0.356, frame(i).yaw)
      }
    band(surfaces.concrete, -4.27, -4.1, -0.02, -0.02, 1.5)
    band(surfaces.concrete, -4.27, -4.27, -0.138, -0.02)
    band(surfaces.asphalt, -12.32, -4.27, -0.138, -0.138, 3.8)
    band(stripe, -4.69, -4.58, -0.135)
    band(median, -8.35, -8.24, -0.135)
    band(stripe, -12.08, -11.98, -0.135)
    band(surfaces.grass, -12.32, -16, -0.13, -0.29, 6)
    band(surfaces.grass, -16, -17.75, -0.29, -0.98, 6)
    band(surfaces.grass, -4.1, -half - 0.17, -0.023, -0.023, 4, square)
    band(surfaces.grass, half + 0.17, 4.2, -0.03, 0.035, 5, square)
    band(surfaces.grass, 4.2, 23.6, 0.035, -0.86, 5, square)
    band(surfaces.rock, 23.6, 28, -0.86, -5, 3)
    for (let i = 0; i < 64; i += 2) {
      const a = vertex(i, 21.15, -0.8),
        b = vertex(i + 2, 21.15, -0.8)
      batch.bar(0xa4abab, a, a.clone().add(v(0, 1.36)), 0.043, false, true)
      for (const y of [0.31, 1.07]) batch.bar(metal, a.clone().add(v(0, y)), b.clone().add(v(0, y)), 0.031)
      const bars = near && !mobile ? 13 : near ? 8 : 4
      for (let j = 1; j < bars; j++) {
        const mid = a.clone().lerp(b, j / bars)
        batch.bar(metal, mid, mid.clone().add(v(0, 1.28)), 0.012)
      }
    }
  }
  for (const {
    way,
    begin,
    end,
    side: shoreSide,
    shore,
    deck,
    tunnel: enclosed,
    path,
    rail,
    approach,
  } of spans) {
    if (terminal) break
    if (way.deck || way.name === '수산대교' || way.name === '팔당대교') continue
    const susanRamp = way.name === '수산대교 진입로' || way.name === '수산대교 진출로'
    const railway = way.name === '북한강철교'
    const berang = way.structure === 1 && way.code === 3 && Math.abs(way.start - 574736.979) < 0.05
    const x = half + 0.17
    if (deck) {
      // Expansion joints stay on their own span, even within a chunk.
      if (way.start === start + begin && track.link(way.start - 0.01).structure !== 1) {
        band(joint, -x, x, 0.003, 0.003, 1, begin, Math.min(end, begin + 0.126))
      }
      if (Math.abs(way.end - start - end) < 0.001 && track.link(way.end + 0.01).structure !== 1) {
        band(joint, -x, x, 0.003, 0.003, 1, Math.max(begin, end - 0.126), end)
      }
      if (way.name === '안양천교') {
        anyang(batch, track, way, start, begin, end, band, near, mobile)
        continue
      }
      band(surfaces.pier, -x - (path ? 2.04 : 0.83), x + 0.83, -0.61, -0.61, 3, begin, end)
      if (berang) berangDeck(batch, track, base, start, begin, end, near)
      else
        for (let d = Math.ceil(begin / 16) * 16; d < end; d += 16) {
          if (!track.pierClear(start + d)) continue
          const f = frame(d)
          const extent = track.half(start + d)
          const top = (dx: number) => f.p.clone().addScaledVector(f.right, dx).sub(base).add(v(0, -0.94))
          const left = -extent - (path ? 1.87 : 0.55),
            right = extent + 0.55
          batch.beam(surfaces.formwork, top(left), top(right), 1.26, 0.73)
          for (const k of [0.24, 0.76]) {
            const p = top(left + (right - left) * k)
            batch.bar(surfaces.pier, p, p.clone().add(v(0, -32)), 0.51)
          }
        }
    }
    for (const side of [-1, 1]) {
      if (side === -1 && isApron(way)) continue
      const foot = path && side === -1
      const wet = !enclosed && !approach && (side === shoreSide || deck)
      const bank = clamp(shore, 5, 25)
      if (!coast) {
        if (foot) {
          const misa = way.name === '선동~미사동'
          band(
            misa ? surfaces.misaFoot : canalCut(start) ? surfaces.canalFoot : surfaces.walk,
            -x - 1.85,
            -x,
            0.001,
            0.001,
            3.43,
            begin,
            end,
          )
          // The vertical kerb stops for side entrances. The flush tread
          // between the two traffic surfaces must remain continuous.
          if (misa) band(surfaces.pavers, -x - 0.18, -half + 0.02, 0.004, 0.004, 1.15, begin, end)
          else band(surfaces.concrete, -x, -half, 0.001, 0, 1.4, begin, end)
          band(surfaces.concrete, -x - 2.04, -x - 1.85, -0.015, 0, 2, begin, end)
          if (!deck) shoulder.add(side, true, begin, end)
        } else if (!deck && !enclosed) {
          const segments =
            start === 320
              ? [
                  [begin, Math.min(27, end)],
                  [Math.max(49, begin), end],
                ]
              : [[begin, end]]
          for (const [a, b] of segments) shoulder.add(side, false, a, b)
        } else band(surfaces.concrete, side * x, side * (x + 0.83), -0.035, -0.026, 2, begin, end)
        const lip = side * (x + (foot ? 2.04 : 0.83))
        if (deck) band(surfaces.concrete, lip, lip, foot ? -0.015 : -0.026, -0.61, 2, begin, end)
        if (way.survey === 'pass' && !deck && !enclosed && !foot) {
          passBarrier(batch, ground, start, begin, end, side, near, mobile)
        } else if (
          (rail === 2 || rail === side) &&
          !railway &&
          !(start + end > hogye.rail && start + begin < hogye.corner && side === 1)
        ) {
          const wood = side === -1 && canalCut(start)
          const cross = side * (berang ? x + 0.638 : foot ? x + 1.94 : 2.56)
          const post = (d: number) => {
            const a = vertex(d, cross)
            batch.box(
              berang ? 0xbac3c0 : wood ? 0x664332 : 0x465758,
              a.clone().add(v(0, 0.48)),
              0.085,
              1.18,
              0.085,
              frame(d).yaw,
              true,
            )
            batch.box(0x374347, a.clone().add(v(0, 0.027)), 0.174, 0.09, 0.174, frame(d).yaw)
            if (near) batch.box(0xc79026, a.clone().add(v(0, 0.96)), 0.09, 0.04, 0.09, frame(d).yaw)
          }
          const gaps = track.stations.filter(
            (s) =>
              s.name !== '팔당대교' &&
              !s.access &&
              s.at >= start + begin - 6 &&
              s.at <= start + end + 6 &&
              boothOffset(track, s.at) * side > 0,
          )
          const n = Math.ceil((end - begin) / 2)
          let connected = false
          for (let k = 0; k < n; k++) {
            const i = begin + (k * (end - begin)) / n,
              j = begin + ((k + 1) * (end - begin)) / n
            const m = start + (i + j) * 0.5
            if (
              atFence(m, side) ||
              (side === -1 &&
                ((!deck && anyangLanding(track, m)) ||
                  (way.name === '선동~미사동' && m > way.start + 40 && m < way.end - 540)))
            ) {
              if (connected) post(i)
              connected = false
              continue
            }
            if (
              (susanRamp &&
                Math.min(
                  Math.abs(track.susan!.record.start - start - i),
                  Math.abs(track.susan!.record.end - start - j),
                ) < 2.7) ||
              (side === -1 && atLookout(start + (i + j) * 0.5)) ||
              (!deck && ground.connections.sideOpen(start + (i + j) * 0.5, side, 0.76)) ||
              gaps.some((s) => Math.abs(s.at - start - (i + j) * 0.5) < 4.44)
            ) {
              if (connected) post(i)
              connected = false
              continue
            }
            post(i)
            connected = true
            const a = vertex(i, cross),
              b = vertex(j, cross)
            if (wood)
              for (const y of near ? [0.325, 0.662, 1.03] : [0.59, 1.03]) {
                batch.beam(
                  0x81543d,
                  a.clone().add(v(0, y)),
                  b.clone().add(v(0, y)),
                  0.079,
                  y === 1.03 ? 0.102 : 0.053,
                )
              }
            else
              for (const y of near ? [0.26, 0.52, 0.78, 1.08] : [0.52, 1.08]) {
                batch.bar(
                  berang ? (y === 0.52 ? 0xd29a5a : 0xb5bdba) : metal,
                  a.clone().add(v(0, y)),
                  b.clone().add(v(0, y)),
                  y > 1 ? 0.055 : berang ? 0.027 : 0.015,
                  !near,
                )
              }
            if (near && !deck && k % 2 === 0) {
              const p = vertex(i, side * (bank - 1))
              const q = ground.point(p.x + base.x, p.z + base.z)
              if (Math.abs(q.bank) < 5 && q.distance > track.half(start + i) + 3) {
                p.y = Math.max(q.level - 0.4, q.y - 0.22) - base.y
                batch.model('river-reeds', p, 1.5 + r(), r() * 6, 0xc9bd99, false)
              }
            }
          }
          if (connected) post(end)
        }
      }
      if (deck || enclosed || isApron(way)) continue
      if (clearBank(start + (begin + end) * 0.5, side)) continue
      if ((start >= 64 || !coast) && start !== 320 && !approach) {
        for (let i = Math.ceil(begin / 8) * 8; i + 4 < end; i += 8) {
          if (
            clearBank(start + i, side) ||
            clearing(start + i, side * 5) ||
            ground.connections.sideOpen(start + i + 2, side, 3.2)
          )
            continue
          if (track.stations.some((s) => Math.abs(start + i - s.at) < 4)) continue
          const p = (d: number, x: number, y = 0) => {
            const q = vertex(i + d, side * x, y)
            if ((!coast && x > 4.4) || (coast && x > 17)) {
              q.y = ground.onMesh(q.x + base.x, q.z + base.z) - base.y - 0.22 + y
            }
            return q
          }
          if (coast) {
            if (side === 1) {
              batch.model(
                near ? 'scots-pine1' : 'scots-pine2',
                p(r() * 3, 5.8 + r() * 3, -0.18),
                7.4 + r() * 3,
                r() * 6,
                0xdadfc6,
                near,
                1.2,
              )
              batch.model(
                'scots-pine2',
                p(r() * 5, 12 + r() * 5, -0.55),
                8 + r() * 4,
                r() * 6,
                0xdfdfcc,
                near,
              )
            } else {
              batch.model(near ? 'aspen1' : 'aspen2', p(2, 3.56, -0.12), 6 + r() * 3, r() * 6, 0xc7cca5, near)
              batch.model('scots-pine2', p(4, 17 + r() * 5), 9 + r() * 6, r() * 6, 0xe8e4c2, false)
            }
          } else if (!wet) {
            const riverside = side === 1 && way.name === '선동~미사동'
            const lined = riverside && start + i < way.start + 887
            const a = i + (lined ? 2.9 + r() * 0.64 : r() * 4),
              x = lined ? 4.55 + r() * 0.26 : 4.8 + r() * 3.2
            const q = frame(a).offset(x * side),
              cover = ground.point(q.x, q.z)
            const covered = track.atlas.treeCover(q.x, q.z)
            const canopy = way.survey === 'pass' && start + a < 252528
            const chance = lined
              ? 0.94
              : riverside
                ? 0.13
                : canopy
                  ? 0.68
                  : covered > 0
                    ? 0.02
                    : covered < 0
                      ? section === 1 || section === 3
                        ? 0.91
                        : 0.65
                      : section === 1
                        ? 0.57
                        : section === 3
                          ? 0.46
                          : 0.29
            if (
              !ground.farms.at(q.x, q.z) &&
              !ground.plots.occupy(q.x, q.z) &&
              !ground.beneath(q.x, cover.y, q.z, 13, 3.84) &&
              !ground.reserved(q.x, q.z, 4) &&
              !ground.connections.occupies(q.x, q.z, 1) &&
              !ground.buildings.near(q.x, q.z, 3.3) &&
              cover.bank > 2 &&
              cover.distance >= track.half(start + a) + (foot ? 2.6 : 1.25) &&
              r() < chance
            ) {
              const tree = r()
              const trunk = p(a - i, x, -0.14),
                height = lined ? 6.7 + r() * 1.7 : (canopy ? 11.7 : 6.6) + r() * 5.8
              if (ground.clipsDeck(q.x, trunk.y + base.y, q.z, height, canopy ? 1.31 : 1.19)) continue
              const crown = canopy
                ? vergeCrown(height, 1.31, cover.distance - track.half(start + a), q.y - trunk.y - base.y)
                : undefined
              batch.model(
                lined
                  ? 'plane-tree1'
                  : canopy && tree > 0.32
                    ? near && !mobile
                      ? 'sugar-maple1'
                      : 'sugar-maple2'
                    : tree < 0.3
                      ? 'plane-tree1'
                      : section === 3
                        ? 'scots-pine2'
                        : tree < 0.56
                          ? 'sugar-maple1'
                          : near
                            ? 'aspen1'
                            : 'aspen2',
                trunk,
                height,
                r() * 6,
                canopy ? 0xbac69d : 0xe4e5c5,
                near,
                crown?.width ?? 0.96 + r() * 0.23,
                r() * 0.18 - 0.09,
                0,
                crown?.branch,
              )
            }
          }
        }
        if (!wet && (way.lit || section === 1 || coast || (section !== 3 && side === 1 && id % 3 === 1))) {
          for (let i = 7; i < end; i += 32) {
            if (i < begin) continue
            const f = frame(i),
              o = (x: number, y: number, z = 0) => f.offset(x * side, y, z).sub(base)
            const lamp = o(foot ? 4.58 : 3.58, 0).add(base)
            if (
              !ground.hasLamp(lamp.x, lamp.y, lamp.z, 8.4) &&
              !ground.buildings.near(lamp.x, lamp.z, 0.76) &&
              !ground.beneath(lamp.x, lamp.y, lamp.z, 7.2, 1.75) &&
              !ground.connections.sideOpen(start + i, side, 0.9) &&
              !track.stations.some((s) => Math.abs(s.at - start - i) < 3)
            ) {
              batch.model(
                'city-street-lamp2',
                o(foot ? 4.58 : 3.58, -0.17),
                5.71,
                f.yaw - side * Math.PI * 0.5,
                0xdddcdc,
                near,
              )
            }
          }
        }
      }
      if (side < 0 && start + end > junction.start - 18 && start + end <= junction.start + 0.01) {
        if (start + begin < junction.start - 18)
          understory(
            batch,
            ground,
            frame,
            start,
            side,
            coast,
            wet,
            x,
            begin,
            junction.start - 18 - start,
            near,
            mobile,
          )
        continue
      }
      if (side < 0 && start + begin >= junction.end - 0.01 && start + begin < junction.stop + 10) {
        if (start + end > junction.stop + 10)
          understory(
            batch,
            ground,
            frame,
            start,
            side,
            coast,
            wet,
            x,
            junction.stop + 10 - start,
            end,
            near,
            mobile,
          )
        continue
      }
      if (!foot && !approach && !(side < 0 && anyangLanding(track, start + end)))
        understory(
          batch,
          ground,
          frame,
          start,
          side,
          coast,
          wet,
          x,
          Math.max(begin, square),
          end,
          near,
          mobile,
        )
    }
  }
  for (const s of track.stations) {
    if (s.at < start || s.at >= start + chunkSize) continue
    const f = track.frame(s.at),
      offset = boothOffset(track, s.at)
    // Both terminal plazas have a bespoke deck. Other stations are part of
    // the terrain build so they move with the triangular ground under them.
    if (s.at < 20) kiosk(root, s, track, f.offset(offset), f.yaw - 0.82)
    else if (terminal) {
      // K-water gives a booth location independent from the end of the ride.
      kiosk(root, s, track, v(s.pos[0], f.p.y - 0.044, s.pos[1]), f.yaw + 1.26)
    }
  }
  for (const [mat, b] of bands) {
    const mesh = surface(root, b.vertices, b.uv, b.triangles, mat)
    if (b.edges) mesh.geometry.setAttribute('shoulderMm', new T.Uint16BufferAttribute(b.edges, 2))
    if (b.cover) mesh.geometry.setAttribute('rainCover', new T.Float32BufferAttribute(b.cover, 1))
  }
  shoulder.finish()
  batch.finish()
  return root
}
