import * as T from 'three'
import { compact } from './budget'
import type { Atlas } from './atlas'

// The outer ring reaches 2,304 m about a 64 m grid point. Our floating
// origin is rounded to 512 m, so the farthest corner is at most 2,560 m
// along either axis. Crop the imagery to that square at the native texel
// spacing. The camera, both mirrors and the shoulders share the same atlas.
const edge = compact ? 256 : 512
const canvas = document.createElement('canvas')
canvas.width = canvas.height = (edge * 5) / 4
const ctx = canvas.getContext('2d')!
const photo = new T.CanvasTexture(canvas)
photo.colorSpace = T.SRGBColorSpace
photo.flipY = false
photo.anisotropy = 4
const center = new T.Vector2(-1e9, -1e9)
let previous = ''
let version = -1
export const groundUniforms = {
  landColour: new T.Uniform(photo),
  landCenter: new T.Uniform(center),
}
export function projectColour(atlas: Atlas, shift: T.Vector3) {
  const x = -shift.x,
    z = -shift.z
  const sameOrigin = center.x === x && center.y === z
  if (atlas.version === version && sameOrigin) return
  version = atlas.version
  const tiles = Array.from(atlas.local).filter((t) => t.image)
  const left = x - 2560,
    top = z - 2560
  const key = tiles
    .map((t) => t.x + '_' + t.z)
    .sort()
    .join(',')
  if (sameOrigin && previous === key) return
  previous = key
  center.set(x, z)
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const t of tiles)
    ctx.drawImage(t.image!, ((t.x - left) * edge) / 4096, ((t.z - top) * edge) / 4096, edge, edge)
  photo.needsUpdate = true
}
