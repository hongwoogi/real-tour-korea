// Bake in the *rest pose*, so stitching, darts and folds stay attached to the
// underlying skin through IK. The GLBs use a single atlas for the whole body.
// Preserve the existing KTX2 slot and material count. R = ambient occlusion /
// dye variation, G = roughness, B = height in a 12 mm range (nonmetal skin).
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { MeshoptEncoder } from 'meshoptimizer'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import sharp from 'sharp'
import { basis } from './compress.mjs'

const { max, min, abs, sin, cos, exp, hypot } = Math
function saturate(v) {
  return max(0, min(1, v))
}
function smooth(a, b, t) {
  const v = saturate((t - a) / (b - a))
  return v * v * (3 - 2 * v)
}
function bell(x, r) {
  let u = x / r
  return exp(-u * u)
}
function strip(v, half) {
  return 1 - smooth(half - 1, half + 1, abs(v))
}
function rect(a, b, u, v, r = 4) {
  return 1 - smooth(r - 1, r + 1, hypot(max(0, abs(a) - u + r), max(0, abs(b) - v + r)))
}
function cloth(rider, x, y, z, nz, pixels, i) {
  // Millimetres, mesh local. The hiker's backpack moves the origin forward.
  x *= 1000
  y *= 1000
  z = z * 1000 - (rider ? 0 : 114)
  const u = abs(x)
  const arm = (u > 205 && y > 70) || (u > 171 && y > 350)
  const along = (u + 430 - y) * 0.707
  const skin = y > 696 || (rider ? (arm && along > 224) || (y < -398 && y > -842) : arm && along > 565)
  let light = 1,
    height = 0,
    rough = skin ? 0.61 : 0.91
  function seam(dist, mask = 1, width = 2.5, strength = 1) {
    // Folded tape, a raised lip on one side and a recessed stitch line.
    const l = mask * strength,
      valley = bell(dist, width),
      rim = bell(dist - width * 1.8, width * 1.3)
    light += l * (0.107 * rim - 0.33 * valley)
    height += l * (0.6 * rim - 0.84 * valley)
  }
  function darts(t, scale, wave, amount, width = 3) {
    const d = t + wave,
      gain = amount * bell(d, scale)
    // Slanted, tapering tension lines normal to the stretch direction.
    const phase =
      0.176 * d +
      1.21 * sin(0.104 * d) +
      0.7 * sin(0.047 * d + wave * 0.092) +
      0.46 * cos(0.043 * x + 0.024 * y)
    const ridge = sin(phase)
    height += width * gain * (ridge * 0.42 - 0.22 * cos(2 * phase))
    light += gain * (0.074 * ridge - 0.067 * cos(2 * phase) - 0.051)
  }
  // Avoid drawing patterns on the hiker's hair where it overlaps the pack.
  const pack = !rider && z < -210 && y > 99 && y < 714
  const hair = y > 642 && u < 105 && z < -139 && !pack
  if (hair) {
    rough = 0.66
    const v = x + z * 0.53 + 4 * sin(y * 0.033)
    light += 0.132 * sin(v * 0.92) + 0.104 * sin(v * 1.76)
    height += 0.22 * cos(v * 1.33)
  } else if (pack) {
    rough = 0.93
    const body = smooth(-245, -315, z),
      back = smooth(0.38, 0.86, -nz)
    light -= 0.08 + 0.085 * bell(u - 119, 43)
    darts(y - 596, 136, 49 * sin(x * 0.018) + z * 0.3, 0.62, 3.8)
    darts(y - 183, 81, 27 * sin(x * 0.027) + 0.13 * x, 0.7, 3.3)
    // Storm flap over the top zipper and reinforced horizontal webbing.
    const flap = y - 566 + x * x * 0.00093 + 2 * sin(x * 0.044)
    const zipper = strip(flap, 6) * body
    light *= 1 - 0.8 * zipper
    height += 1.2 * zipper
    seam(flap - 9, body)
    seam(flap + 11, body)
    light += 0.25 * strip(flap, 1.6) * (0.5 + 0.5 * cos(x * 1.22)) * body
    const zip = rect(u - 67, flap + 17, 5, 18, 3) * body
    light = light * (1 - zip) + 0.22 * zip
    height += 1.8 * zip
    const band = strip(y - 316, 14) * smooth(-214, -310, z)
    light *= 1 - 0.68 * band
    height += 0.73 * band
    for (const cy of [173, 295, 432]) {
      const tab = rect(u - 113, y - cy, 18, 9) * body
      light *= 1 - 0.78 * tab
      height += 0.98 * tab
    }
    const bag = back * smooth(-355, -394, z)
    // Rounded front compartment, twill binding and two pull tabs.
    const edge = hypot(max(0, u - 78), max(0, abs(y - 307) - 86)) - 20
    seam(edge + 4, bag, 4, 1.6)
    seam(edge + 12, bag, 2.4)
    const panel = rect(x, y - 306, 95, 100, 18) * bag
    light *= 1 + panel * (0.37 + 0.112 * cos(x * 0.026))
    const zip2 = y - 365 + 0.32 * x
    const zipper2 = strip(zip2, 5) * rect(x, y - 350, 83, 62, 4) * panel
    light *= 1 - 0.8 * zipper2
    height += 1.33 * zipper2
    seam(zip2 + 7, panel)
    const tag = rect(x - 40, y - 252, 26, 14, 2) * panel
    light *= 1 - 0.76 * tag
    light += 0.85 * strip(y - 256 + abs(x - 40) * 0.65, 1.6) * tag
    // Pack compression straps continue over both side pockets.
    const straps = strip(u - 127 - (y - 315) * 0.016, 10) * body * strip(y - 386, 214)
    light *= 1 - 0.74 * straps
    height += 1.3 * straps
    const top = rect(u - 128, y - 463, 14, 21) * body
    light *= 1 - 0.77 * top
    height += 2.1 * top
    light += 0.5 * strip(u - 128, 8) * strip(y - 461, 3) * top
  } else if (y > 690) {
    if (rider && y > 831) {
      rough = 0.42
      seam(y - 863 - u * 0.19, 0.8, 2.3)
      const vent = strip(u - 38, 7) * smooth(911, 939, y) * smooth(44, 5, z)
      light *= 1 - 0.88 * vent
      height -= 3 * vent
    } else {
      rough = 0.62
      const cheek = bell(u - 38, 28) * bell(y - 803, 32) * smooth(-10, 15, z)
      light += 0.08 * cheek - 0.14 * bell(y - 753, 29) * smooth(9, 53, z)
    }
  } else if (arm) {
    if (!rider || along < 236) {
      const across = (u + y - 791) * 0.707
      const tape = rider ? 142 : 333
      seam(along - tape)
      seam(along - tape + 5, 0.75, 1.65)
      seam(across + 38, smooth(0.1, 0.7, -nz), 2.8)
      seam(along - (rider ? 208 : 551), 1, 3.2, 1.1)
      darts(along - (rider ? 96 : 308), rider ? 45 : 85, across * 0.44 + z * 0.2, rider ? 0.53 : 0.92)
      if (!rider) darts(along - 501, 49, 14 * cos(z * 0.03) + across * 0.52, 0.89)
      const trim = strip(along - (rider ? 202 : 540), 4)
      light *= 1 - 0.42 * trim
    }
  } else if (y > (rider ? 4 : -30)) {
    const back = smooth(0.15, 0.8, -nz) * smooth(-66, -107, z)
    const front = smooth(0.2, 0.84, nz) * smooth(-40, 15, z)
    // Tension below the shoulder blades and compression wrinkles around the waist.
    const side = smooth(42, 142, u)
    darts(y - 306, 90, 22 * sin(x * 0.023 + 1.6) + 0.22 * x + z * 0.15, 0.23 + 0.63 * side)
    darts(y - 114, 59, 17 * sin(x * 0.027) + 0.18 * x + 0.21 * z, 0.4 + 0.48 * side)
    darts(y - 582, 46, 28 * sin(x * 0.021) + abs(x) * 0.48, 0.68 * side)
    seam(y - (rider ? 35 : 3) + z * 0.14, 1, 3)
    seam(y - (rider ? 42 : 10) + z * 0.14, 0.78, 1.7)
    seam(u - (93 + 0.00056 * (y - 295) ** 2), back + 0.52 * front, 2.1)
    seam(u - 86 - 0.91 * (657 - y), smooth(519, 552, y), 2.6, 1.12)
    seam(u - 1.3, front, 3.6)
    seam(u - 8.6, front, 1.9)
    if (rider) {
      // Three sewn pockets on the small of the back, bottom gusset and inner shadow.
      const top = 208 + 11 * (u / 147) ** 2 + 2.5 * cos(x * 0.068),
        bottom = 62 + 8 * (u / 147) ** 2
      const pocket = back * strip(x, 145) * smooth(bottom - 5, bottom + 5, y) * smooth(top + 3, top - 3, y)
      const bulge = sin(saturate((y - bottom) / (top - bottom)) * Math.PI) * (0.5 + 0.5 * cos(x * 0.065))
      light += pocket * (0.068 * bulge - 0.095)
      height += pocket * (1.4 + 2.14 * bulge)
      seam(y - top, back, 3.6, 1.25)
      seam(y - top + 10, back, 2.25, 1.25)
      seam(y - bottom, back, 3)
      seam(u - 49 - 0.005 * (y - 109), pocket, 2.4, 1.36)
      seam(u - 133, pocket, 3.5)
      const patch = rect(x - 89, y - 91, 22, 10, 1) * pocket
      light *= 1 - 0.67 * patch
      light += 0.68 * patch * strip(y - 91, 1.7)
      seam(y - 466, 0.71, 2)
      seam(y - 413, 0.6, 2)
    } else {
      darts(y - 455, 121, 27 * sin(x * 0.013) + x * 0.47, 0.91)
      const strap = strip(u - 110 - 0.052 * (y - 455), 18) * front * strip(y - 443, 223)
      light *= 1 - 0.71 * strap
      height += 1.4 * strap
      const buckle = rect(x, y - 493, 23, 13) * front
      light *= 1 - 0.72 * max(buckle, strip(y - 493, 8) * front)
      height += 2 * buckle
    }
  } else if (y > (rider ? -396 : -853)) {
    const outer = smooth(129, 188, u)
    seam(z + (rider ? 46 : 21) + y * 0.083, outer, 3.1, 1.28)
    seam(z + (rider ? 33 : 9) + y * 0.083, outer, 1.85)
    darts(y + 88, 64, 21 * sin(z * 0.041) + 0.61 * u, 0.88)
    if (rider) {
      seam(y + 353 + z * 0.18, 1, 3.3, 1.19)
      seam(y + 365 + z * 0.18, 0.81, 1.91)
      light += 0.3 * strip(y + 364 + z * 0.18, 6)
    } else {
      darts(y + 441, 82, 18 * sin(x * 0.038) + 0.4 * z, 0.97, 4.8)
      darts(y + 778, 71, 15 * cos(x * 0.044) + 0.22 * z, 0.83, 4.6)
      seam(y + 280 + z * 0.23, outer, 2.7)
      seam(y + 319 + z * 0.23, outer, 2.4)
      seam(abs(z + 5) - 48, outer * strip(y + 191, 93), 2.6)
      seam(y + 140, smooth(0.4, 0.9, nz), 2.4)
    }
  } else if (y < -839) {
    rough = 0.68
    seam(y + 956, 1, 2.3)
    seam(y + 971, 1, 2.8)
    const tread = strip(z - 91, 69) * smooth(-956, -926, y)
    seam(((z + Math.sign(x) * (u - 120) * 0.41 + 120) % 23) - 12, tread, 2.7)
  }
  // Low-frequency colour variation still visible from the chase camera.
  const fiber = sin(x * 14.172 + y * 7.389 + z * 2.1) * 26171.169
  const rnd = fiber - Math.floor(fiber) - 0.5
  light += rnd * (rough > 0.8 ? 0.119 : 0.056)
  pixels[i] = Math.round(255 * saturate(0.5 * light))
  pixels[i + 1] = Math.round(255 * saturate(rough + rnd * 0.041))
  pixels[i + 2] = Math.round(255 * saturate(0.5 + height / 12))
}

// Recover the quantized bind coordinates stored by EXT_meshopt_compression.
function skin(d, b, off) {
  const pr = d.meshes[0].primitives[0]
  function attr(a, raw = false) {
    const m = d.accessors[a],
      view = d.bufferViews[m.bufferView],
      e = view.extensions?.EXT_meshopt_compression || {}
    const bytes = Buffer.alloc(view.byteLength)
    if (e.mode)
      MeshoptDecoder.decodeGltfBuffer(
        bytes,
        e.count,
        e.byteStride,
        b.subarray(off + e.byteOffset, off + e.byteOffset + e.byteLength),
        e.mode,
        e.filter,
      )
    else b.copy(bytes, 0, off + view.byteOffset, off + view.byteOffset + view.byteLength)
    if (raw) return bytes
    const A = {
      5120: Int8Array,
      5121: Uint8Array,
      5122: Int16Array,
      5123: Uint16Array,
      5125: Uint32Array,
      5126: Float32Array,
    }[m.componentType]
    const ar = new A(bytes.buffer, bytes.byteOffset + (m.byteOffset || 0)),
      len = m.type === 'SCALAR' ? 1 : Number(m.type.slice(-1)),
      scale = m.normalized ? { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 }[m.componentType] : 1
    return Array.from({ length: m.count }, (_, i) =>
      Array.from(
        { length: len },
        (_, j) => ar[i * (view.byteStride ? view.byteStride / A.BYTES_PER_ELEMENT : len) + j] / scale,
      ),
    )
  }
  const p = attr(pr.attributes.POSITION),
    u = attr(pr.attributes.TEXCOORD_0),
    n = attr(pr.attributes.NORMAL),
    index = attr(pr.indices).flat()
  const packed = (name) => {
    const a = pr.attributes[name]
    const accessor = d.accessors[a]
    const view = d.bufferViews[accessor.bufferView].extensions?.EXT_meshopt_compression
    if (!view || view.byteStride !== 4 || accessor.componentType !== 5121 || accessor.byteOffset)
      throw Error('Expected a packed, four-byte ' + name + ' attribute')
    return { view, bytes: attr(a, true) }
  }
  return { p, u, n, index, joints: packed('JOINTS_0'), weights: packed('WEIGHTS_0') }
}

// The source auto-rig pulls the chin down with both shoulders when the
// cyclist leans over the bars. Rebind the jaw to the skull, transitioning
// into the original neck skin below the ears. Do this for both LODs before
// compression so neither NPCs nor the player need a second skinning pass.
function fitJaw(d, { p, joints, weights }, rider) {
  const head = d.skins[0].joints.findIndex((i) => d.nodes[i].name === 'head')
  if (head < 0) throw Error('Missing head joint')
  const ids = joints.bytes,
    values = weights.bytes
  for (let i = 0; i < p.length; i++) {
    const [x, y, z] = p[i]
    if (y < 0.682 || y > 0.796 || abs(x) > 0.091) continue
    const front = z - (rider ? 0 : 0.114)
    const blend =
      smooth(0.682, 0.707, y) *
      smooth(0.091, 0.069, abs(x)) *
      smooth(-0.108, -0.036, front) *
      smooth(0.687, 0.739, y + front * 0.83)
    if (!blend) continue
    const start = i * 4
    let slot = start
    for (let j = start; j < start + 4; j++) {
      if (ids[j] === head) {
        slot = j
        break
      }
      if (values[j] < values[slot]) slot = j
    }
    // Quantize the other weights first, preserving an exact sum of 255.
    let available = 255
    for (let j = start; j < start + 4; j++) {
      if (j === slot) continue
      values[j] = min(available, Math.round(values[j] * (1 - blend)))
      available -= values[j]
    }
    ids[slot] = head
    values[slot] = available
  }
}

function raster({ p, u, n, index }, size, rider) {
  const pixels = Buffer.alloc(size * size * 3),
    coverage = new Uint8Array(size * size)
  const tex = u.map(([u, v]) => [u * size - 0.5, v * size - 0.5])
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t],
      b = index[t + 1],
      c = index[t + 2]
    const [ax, ay] = tex[a],
      [bx, by] = tex[b],
      [cx, cy] = tex[c]
    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    if (abs(det) < 0.0001) continue
    for (let y = max(0, Math.ceil(min(ay, by, cy))); y <= min(size - 1, max(ay, by, cy)); y++) {
      for (let x = max(0, Math.ceil(min(ax, bx, cx))); x <= min(size - 1, max(ax, bx, cx)); x++) {
        const f = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / det,
          g = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / det,
          h = 1 - f - g
        if (min(f, g, h) < -0.000001) continue
        const m = (v, i) => v[a][i] * f + v[b][i] * g + v[c][i] * h
        const k = y * size + x
        cloth(rider, m(p, 0), m(p, 1), m(p, 2), m(n, 2), pixels, k * 3)
        coverage[k] = 1
      }
    }
  }
  // Dilate UV chart margins for linear filtering and mipmaps.
  for (let iter = 1; iter <= 7; iter++) {
    for (let k = 0; k < coverage.length; k++) {
      if (coverage[k]) continue
      for (const j of [k - 1, k + 1, k - size, k + size]) {
        if (coverage[j] && coverage[j] <= iter) {
          for (let i = 0; i < 3; i++) pixels[k * 3 + i] = pixels[j * 3 + i]
          coverage[k] = iter + 1
          break
        }
      }
    }
  }
  for (let i = 0; i < coverage.length; i++) if (!coverage[i]) pixels.set([128, 220, 128], i * 3)
  return pixels
}

const align4 = (n) => Math.ceil(n / 4) * 4
function replaceBlock(d, bin, view, block) {
  const start = view.byteOffset,
    end = start + align4(view.byteLength)
  const padded = Buffer.alloc(align4(block.length))
  padded.set(block)
  view.byteLength = block.length
  const delta = padded.length - (end - start)
  for (const v of d.bufferViews) {
    for (const w of [v, v.extensions?.EXT_meshopt_compression]) {
      if (w?.buffer === 0 && w.byteOffset >= end) w.byteOffset += delta
    }
  }
  d.buffers[0].byteLength += delta
  return Buffer.concat([bin.subarray(0, start), padded, bin.subarray(end)])
}

function finish(d, b, off, newMap, mesh) {
  const img = d.images.find((o) => o.name.includes('rough'))
  let bin = replaceBlock(d, b.subarray(off), d.bufferViews[img.bufferView], newMap)
  for (const { view, bytes } of [mesh.joints, mesh.weights]) {
    const packed = MeshoptEncoder.encodeVertexBuffer(bytes, view.count, view.byteStride)
    bin = replaceBlock(d, bin, view, packed)
  }
  d.materials[0].extras = { ...d.materials[0].extras, tailored: true }
  const json = Buffer.from(JSON.stringify(d))
  const header = Buffer.alloc(20 + align4(json.length) + 8, 32)
  b.copy(header, 0, 0, 20)
  header.writeUInt32LE(header.length + bin.length, 8)
  header.writeUInt32LE(header.length - 28, 12)
  json.copy(header, 20)
  header.writeUInt32LE(bin.length, header.length - 8)
  header.writeUInt32LE(0x004e4942, header.length - 4)
  return Buffer.concat([header, bin])
}

export async function tailor(bytes, name) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])
  const d = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  const off = bytes.readUInt32LE(12) + 28
  const size = name.endsWith('2') ? 384 : 1024
  const mesh = skin(d, bytes, off)
  const rider = name.startsWith('cyclist')
  fitJaw(d, mesh, rider)
  const pixels = raster(mesh, size, rider)
  const src = '.cache/basis/' + name + '-cloth'
  await sharp(pixels, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toFile(src + '.png')
  execFileSync(
    basis,
    [
      '-file',
      src + '.png',
      '-output_file',
      src + '.ktx2',
      '-ktx2',
      '-uastc',
      '-uastc_level',
      '2',
      '-ktx2_zstandard_level',
      '9',
      '-mipmap',
      '-linear',
      '-max_threads',
      '5',
    ],
    { windowsHide: true },
  )
  return finish(d, bytes, off, await fs.readFile(src + '.ktx2'), mesh)
}
