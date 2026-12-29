import * as T from 'three'
import { compact } from './budget'
import { canvasTexture, surfaces } from './assets'
import { Batch, surface, up, v, type Finish } from './geometry'
import type { Ground } from './terrain'
import { walkingStrip } from './roadside'

export const steel = 0xa4a7a3
export const iron = 0x414443
export const tau = Math.PI * 2
export const halfPi = Math.PI / 2
export function ink(
  c: CanvasRenderingContext2D,
  t: string,
  x: number,
  y: number,
  size: number,
  color: string,
  width: number,
  weight = 710,
) {
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  c.fillStyle = color
  c.font = weight + ' ' + size + 'px Pretendard, sans-serif'
  c.fillText(t, x, y, width)
}

interface Print {
  w: number
  h: number
  draw: (c: CanvasRenderingContext2D) => void
  x: number
  y: number
  faces: T.Vector3[][]
}

// Pack all labels, glazing transfers, maps and inscriptions for one site
// in one short-lived texture. A label repeated on several sides gets one cell.
export class Lettering {
  private prints: Print[] = []
  print(w: number, h: number, draw: Print['draw']) {
    const faces: Print['faces'] = []
    this.prints.push({ w, h, draw, x: 0, y: 0, faces })
    return (p: T.Vector3, width: number, height: number, yaw = 0, tilt = 0, turn = 0) => {
      const e = new T.Euler(tilt, yaw, turn, 'YXZ')
      const corner = (x: number, y: number) =>
        v(width * x, height * y)
          .applyEuler(e)
          .add(p)
      faces.push([corner(-0.5, -0.5), corner(0.5, -0.5), corner(0.5, 0.5), corner(-0.5, 0.5)])
    }
  }
  label(title: string, color: string, background: string, w = 380, h = 84) {
    return this.print(w, h, (c) => {
      if (background) {
        c.fillStyle = background
        c.fillRect(0, 0, w, h)
      }
      ink(c, title, w / 2, h / 2, h * 0.69, color, w * 0.92)
    })
  }
  finish(root: T.Group) {
    if (!this.prints.length) return
    const width = 1024
    let cx = 0,
      cy = 0,
      row = 0
    this.prints.sort((a, b) => b.h - a.h)
    for (const t of this.prints) {
      if (cx + t.w + 8 > width) {
        cx = 0
        cy += row
        row = 0
      }
      t.x = cx + 4
      t.y = cy + 4
      cx += t.w + 8
      row = Math.max(row, t.h + 8)
    }
    const height = Math.ceil((cy + row) / 4) * 4
    const scale = compact ? 0.75 : 1
    const map = canvasTexture(width * scale, height * scale, (c) => {
      c.scale(scale, scale)
      for (const t of this.prints) {
        c.save()
        c.translate(t.x, t.y)
        c.beginPath()
        c.rect(0, 0, t.w, t.h)
        c.clip()
        t.draw(c)
        c.restore()
      }
    })
    const paint = new T.MeshStandardMaterial({ map, alphaTest: 0.42, roughness: 0.67, side: T.DoubleSide })
    const coords: number[] = [],
      uvs: number[] = [],
      indices: number[] = []
    for (const { x, y, w, h, faces } of this.prints) {
      const a = (x + 1) / width,
        b = (x + w - 1) / width
      const c = 1 - (y + h - 1) / height,
        d = 1 - (y + 1) / height
      for (const points of faces) {
        const i = coords.length / 3
        for (const p of points) coords.push(p.x, p.y, p.z)
        uvs.push(a, c, b, c, b, d, a, d)
        indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
      }
    }
    const labels = surface(root, coords, uvs, indices, paint)
    labels.userData.ownedSign = paint
    labels.name = '인증센터 간판과 안내문'
    this.prints.length = 0
  }
}

// Local axes follow the entrance. Positive z is out of the front door.
// Large surfaces keep metric UVs. Foundations reach the lowest mesh corner.
export class CenterKit {
  readonly close = new T.Group()
  readonly b: Batch
  readonly d = new Batch(this.close)
  readonly signs = new Lettering()
  private readonly origin: T.Vector3
  constructor(
    readonly group: T.Group,
    readonly ground?: Ground,
  ) {
    this.b = new Batch(group)
    this.origin = group.position.clone().add(group.parent!.position)
    this.close.name = '근거리 마감'
  }
  world(x: number, z: number) {
    return v(x, 0, z).applyAxisAngle(up, this.group.rotation.y).add(this.origin)
  }
  bed(x: number, z: number) {
    if (!this.ground) return 0
    const q = this.world(x, z)
    return this.ground.onMesh(q.x, q.z) - this.origin.y
  }
  clear(x: number, z: number, w: number, l: number) {
    const g = this.ground
    if (!g) return
    const p = this.world(x, z)
    g.forecourts.push({
      x: p.x,
      z: p.z,
      u: Math.cos(this.group.rotation.y),
      v: Math.sin(this.group.rotation.y),
      w: w / 2,
      l: l / 2,
    })
  }
  floor(
    mat: T.Material,
    x: number,
    z: number,
    w: number,
    l: number,
    y = 0,
    repeat = 2.5,
    base: Finish = surfaces.slab,
  ) {
    let bottom = y - 0.12
    for (const i of [-0.5, 0, 0.5])
      for (const j of [-0.5, 0, 0.5]) bottom = Math.min(bottom, this.bed(x + w * i, z + l * j) - 0.12)
    this.b.box(base, v(x, (y + bottom - 0.014) / 2, z), w, y - bottom - 0.014, l)
    const a = x - w / 2,
      b = x + w / 2,
      c = z - l / 2,
      d = z + l / 2,
      u = w / repeat,
      t = l / repeat
    surface(
      this.group,
      [a, y, d, b, y, d, b, y, c, a, y, c],
      [0, 0, u, 0, u, t, 0, t],
      [0, 1, 2, 0, 2, 3],
      mat,
    )
    this.clear(x, z, w, l)
  }
  // Stop the paving at the outside edge of the rideable lane. A fixed
  // rectangular addition would overlap the bend at Chilgok and Eulsukdo.
  apron(mat: T.Material, left: number, right: number, z: number, y = 0, scale = 2.5) {
    const g = this.ground
    if (!g) return
    const { route } = g
    const at =
      route.stamps.find((s) => s.stamp === this.group.userData.stamp)?.at ??
      g.near(this.origin.x, this.origin.z).closest?.station
    if (!at) return
    const yaw = this.group.rotation.y,
      start = route.frame(at)
    const axis = v(Math.cos(yaw), 0, -Math.sin(yaw))
    const along = axis.dot(start.f)
    const side = Math.sign(this.origin.clone().sub(start.p).dot(start.right))
    if (Math.abs(along) < 0.84) return
    const n = Math.ceil((right - left) / 0.54)
    const p: number[] = [],
      uv: number[] = [],
      faces: number[] = []
    let distance = 0
    const steps = 12,
      stride = steps + 1
    for (let i = 0; i <= n; i++) {
      const x = left + ((right - left) * i) / n
      const m = at + along * x
      const f = route.frame(m)
      const path = side < 0 && walkingStrip(route.link(m))
      const edge = f
        .offset(side * (route.half(m) + (path ? 2.17 : 0.149)), path ? 0.012 : 0.006)
        .sub(this.origin)
        .applyAxisAngle(up, -yaw)
      if (edge.z < z - 0.22 || edge.z - z > 16.25) return
      distance = Math.max(distance, edge.z - z)
      const v0 = p.length / 3
      for (let j = 0; j <= steps; j++) {
        const t = j / steps,
          a = x + (edge.x - x) * t,
          c = z + (edge.z - z) * t
        const remaining = (edge.z - z) * (1 - t)
        // The procedural grass shoulder rises above the triangulated DEM.
        // Ease a rising ramp onto the kerb before it meets that strip.
        const bed = this.bed(a, c) + 0.049
        const curb = edge.y - 0.018 - remaining * remaining * (path ? 0.079 : 0.025)
        const h = !j ? y : j === steps ? edge.y : Math.max(y + (edge.y - y) * t, curb, bed)
        p.push(a, h, c)
        uv.push(a / scale, -c / scale)
        if (i && j) {
          const k = v0 + j
          faces.push(k - stride - 1, k - stride, k - 1, k - 1, k - stride, k)
        }
      }
    }
    const mesh = surface(this.group, p, uv, faces, mat)
    mesh.name = '인증센터 진입 포장'
    for (const col of [0, n]) {
      const q = (j: number) => v().fromArray(p, (stride * col + j) * 3)
      const sides: number[] = [],
        sidesUV: number[] = [],
        ix: number[] = []
      for (let j = 0; j <= steps; j++) {
        const a = q(j),
          base = Math.min(a.y - 0.12, this.bed(a.x, a.z) - 0.119)
        sides.push(a.x, a.y, a.z, a.x, base, a.z)
        sidesUV.push(a.z / 2, a.y / 2, a.z / 2, base / 2)
        if (j) ix.push(2 * j - 2, 2 * j, 2 * j - 1, 2 * j, 2 * j + 1, 2 * j - 1)
      }
      surface(this.group, sides, sidesUV, ix, surfaces.slab)
    }
    this.clear((left + right) / 2, z + distance / 2, right - left, distance)
  }
  // Supports a timber lookout across the sloping riverbank.
  deck(x: number, z: number, w: number, l: number, y = 0) {
    this.b.box(0x5a4030, v(x, y - 0.108, z), w, 0.156, l)
    const count = Math.ceil(l / 0.141),
      s = l / count
    for (let i = 0; i < count; i++) {
      const q = z - l / 2 + s * (i + 0.5)
      this.b.box(surfaces.deck, v(x, y - 0.026, q), w, 0.052, s - 0.004)
    }
    const n = Math.ceil((w - 0.3) / 1.85)
    for (let j = 0; j <= n; j++) {
      const a = x + (w - 0.3) * (j / n - 0.5)
      this.b.box(0x514137, v(a, y - 0.18, z), 0.108, 0.16, l - 0.12)
      for (let i = 0; i < count; i += 2) {
        const q = z - l / 2 + s * (i + 0.5)
        this.d.box(0x5d5950, v(a, y + 0.0015, q), 0.016, 0.003, 0.016)
      }
      for (const k of [-1, 1]) {
        const q = z + k * (l * 0.5 - 0.17),
          f = Math.min(y - 0.27, this.bed(a, q)) - 0.16
        this.b.box(0x564638, v(a, (y + f - 0.18) / 2, q), 0.139, y - f - 0.18, 0.139)
      }
    }
    this.clear(x, z, w, l)
  }
  finish(range = compact ? 48 : 72) {
    this.b.finish()
    this.d.finish()
    this.signs.finish(this.close)
    if (!this.close.children.length) return
    const lod = new T.LOD()
    lod.addLevel(this.close, 0)
    lod.addLevel(new T.Group(), range, 0.09)
    this.group.add(lod)
  }
}
