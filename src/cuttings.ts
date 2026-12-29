import * as T from 'three'
import { canvasTexture, surfaces } from './assets'
import { EarthBank } from './earth-bank'
import { type Batch, piece, surface } from './geometry'
import { catchNet } from './ihwa'
import { random, clamp } from './route'
import type { Ground } from './terrain'

import { canalCut, cuts } from './roadside'

const boundary = 484710
function burim(b: Batch, ground: Ground) {
  const f = ground.route.frame(boundary),
    base = b.root.position
  const p = (x: number, y: number, z = 0) => f.offset(-5.41 + x, y, z).sub(base)
  const panel = canvasTexture(384, 192, (c) => {
    c.fillStyle = '#276858'
    c.fillRect(0, 0, 384, 192)
    c.strokeStyle = '#ccd9cc'
    c.lineWidth = 7
    c.beginPath()
    c.roundRect(7, 7, 370, 178, 24)
    c.stroke()
    c.textAlign = 'center'
    c.font = '600 96px Pretendard, sans-serif'
    c.fillStyle = '#edf1df'
    c.fillText('부림면', 192, 128)
  })
  const material = new T.MeshStandardMaterial({ map: panel, roughness: 0.52 })
  for (const dx of [-0.388, 0.388]) b.bar(0x888c89, p(dx, -0.68, 0.17), p(dx, 1.84, 0.17), 0.047, false, true)
  b.box(0x777e78, p(0, 1.659), 1.414, 0.713, 0.063, f.yaw, true)
  const plate = piece(b.root, new T.PlaneGeometry(1.404, 0.702), material, p(0, 1.659, -0.038))
  plate.rotation.y = f.yaw
  plate.userData.ownedSign = material
  plate.name = '부림면'
  plate.castShadow = false
}

function bankPlants(
  b: Batch,
  fill: EarthBank,
  a: number,
  z: number,
  seed: number,
  mobile: boolean,
  canal: boolean,
) {
  const r = random(seed)
  for (let j = 0; j < (mobile ? 6 : 12); j++) {
    const k = 1 + Math.floor(r() * 3.92),
      t = r()
    if (k > 2 && r() > 0.58 + 0.37 * Math.sin(t * 6 + seed * 0.27)) continue
    const at = fill.rootAt(a, z, k, r(), t)
    const shrub = k >= 2 && r() < 0.17
    const h = (shrub ? 1 + r() * 1.37 : 0.31 + r() * 0.75) * (canal ? 1 : 1.25)
    at.y -= h * 0.19
    const color = r() < 0.55 ? 0xb8bb85 : canal ? 0xa0b375 : 0x93bc72
    b.model(
      shrub
        ? 'hazel-shrub2'
        : r() < 0.42
          ? 'meadow-grass-patch2'
          : r() < 0.31
            ? 'bracken-fern2'
            : 'red-oat-grass-clump2',
      at,
      h,
      r() * 6.28,
      color,
      false,
      1.45 + r() * 0.59,
      r() * 0.23 - 0.12,
      mobile ? 44 : 75,
    )
  }
}

export function cuttings(b: Batch, g: Ground, start: number, near: boolean, mobile: boolean) {
  const track = g.route,
    base = b.root.position
  if (near && boundary >= start && boundary < start + 64) burim(b, g)
  if (canalCut(start)) {
    const fill = new EarthBank(b.root, g)
    const count = near ? 24 : 12
    let previous: number | undefined, last: T.Vector3 | undefined
    for (let i = 0; i <= count; i++) {
      const m = start + (i * 64) / count
      const f = track.frame(m),
        p = f.offset(track.half(m) + 1.02, -0.03)
      const weight = clamp(Math.min(m - 9152, 11520 - m) / 42)
      if (g.connections.sideOpen(m, 1, 4.1) || track.link(m).structure) {
        previous = undefined
        last = undefined
        continue
      }
      const wall = f.offset(track.half(m) + 0.658, 0.203).sub(base)
      if (last) {
        b.beam(surfaces.pier, last, wall, 0.402, 0.758)
        if (near) {
          const up = new T.Vector3(0, 0.388, 0)
          b.beam(0xb9b6a8, last.clone().add(up), wall.clone().add(up), 0.416, 0.052)
        }
      }
      last = wall
      const a = previous
      previous = fill.cutting(previous, p.x, p.y, p.z, f.right.x, f.right.z, 1, weight, true)
      if (a !== undefined && near && weight === 1)
        bankPlants(b, fill, a, previous, start * 491 + i * 701, mobile, true)
    }
    for (const off of [14, 46]) {
      const m = start + off
      if (g.connections.sideOpen(m, 1, 3) || track.link(m).structure) continue
      const f = track.frame(m),
        p = f.offset(track.half(m) + 1.39, -0.126)
      if (!g.beneath(p.x, p.y, p.z, 6.3, 0.94))
        b.model('city-street-lamp2', p.sub(base), 5.76, f.yaw - Math.PI * 0.5, 0xab997d, near)
    }
    fill.finish()
  }
  const positions: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  for (const { from, to, side, mesh } of cuts) {
    const first = Math.max(start, from),
      last = Math.min(start + 64, to)
    if (first >= last) continue
    const fill = new EarthBank(b.root, g)
    const n = Math.ceil((last - first) / (near ? 2.76 : 5.26))
    const corner = (m: number) => {
      const f = track.frame(m),
        h = track.half(m)
      const at = (dx: number, y: number) => f.offset(side * (h + dx), y).sub(base)
      return { at, m, yaw: f.yaw, axis: f.right }
    }
    const post = (p: ReturnType<typeof corner>) => {
      if (mesh) {
        b.box(0x727971, p.at(0.664, 1.54), 0.105, 2.04, 0.094, p.yaw, true)
        b.bar(0x717771, p.at(0.664, 2.52), p.at(0.398, 2.84), 0.092, true, true)
        if (near) b.box(0x71756d, p.at(0.664, 0.65), 0.213, 0.047, 0.219, p.yaw, true)
      } else {
        b.box(0x747978, p.at(0.68, 0.18), 0.156, 1.27, 0.119, p.yaw, true)
        if (near) {
          b.box(0x797d77, p.at(0.564, 0.51), 0.147, 0.216, 0.115, p.yaw, true)
          b.box(0x4d504e, p.at(0.399, 0.54), 0.047, 0.04, 0.042, p.yaw)
        }
      }
    }
    const behind = (p: ReturnType<typeof corner>, last?: number) => {
      const q = p.at(0.86, 0.599).add(base)
      const weight = clamp(Math.min(p.m - from, to - p.m) / 12)
      return fill.cutting(last, q.x, q.y, q.z, side * p.axis.x, side * p.axis.z, side, weight)
    }
    let prev: ReturnType<typeof corner> | undefined, bank: number | undefined
    for (let i = 0; i < n; i++) {
      const a = prev ?? corner(first + (i * (last - first)) / n)
      const z = corner(first + ((i + 1) * (last - first)) / n)
      if (g.connections.sideOpen((a.m + z.m) / 2, side, (z.m - a.m) * 0.5 + 0.46)) {
        prev = undefined
        bank = undefined
        continue
      }
      if (!prev) post(a)
      post(z)
      prev = z
      if (!mesh) {
        b.beam(0x858d87, a.at(0.51, 0.55), z.at(0.51, 0.55), 0.069, 0.32)
        if (near)
          for (const y of [0.445, 0.653]) b.beam(0xa3ada9, a.at(0.457, y), z.at(0.457, y), 0.063, 0.083)
        continue
      }
      const before = bank ?? behind(a)
      bank = behind(z, before)
      if (near && a.m < 165231) bankPlants(b, fill, before, bank, start * 491 + i * 373, mobile, false)
      b.beam(surfaces.pier, a.at(0.663, -0.03), z.at(0.663, -0.03), 0.577, 1.27)
      b.beam(0x767268, a.at(0.663, 0.594), z.at(0.663, 0.594), 0.639, 0.079)
      for (const h of near && !mobile ? [0.76, 1.48, 2.48] : [0.76, 2.48])
        b.beam(0x666f66, a.at(0.629, h), z.at(0.629, h), 0.031, 0.031)
      b.beam(0x676e68, a.at(0.406, 2.805), z.at(0.406, 2.805), 0.032, 0.032)
      if (near) {
        const k = positions.length / 3
        for (const p of [a, z]) {
          positions.push(
            ...p.at(0.628, 0.604).toArray(),
            ...p.at(0.628, 2.528).toArray(),
            ...p.at(0.398, 2.84).toArray(),
          )
          const u = (p.m - start) * 1.125
          uv.push(u, 0, u, 2.179, u, 2.64)
        }
        faces.push(k, k + 1, k + 3, k + 1, k + 4, k + 3, k + 1, k + 2, k + 4, k + 2, k + 5, k + 4)
      }
    }
    fill.finish()
  }
  if (faces.length) {
    const mesh = surface(b.root, positions, uv, faces, catchNet())
    mesh.name = '낙석 방지망'
  }
}
