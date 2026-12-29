// Four CC0 scans in two KTX2 atlases. Pack tangent-space normal XY
// and linear roughness together. There are no per-building textures.
import fs from 'node:fs/promises'
import sharp from 'sharp'
import { compress } from './compress.mjs'
const tiles = ['red_brick_03', 'plastered_wall_02', 'corrugated_iron_04', 'roof_tiles']
async function get(url, path) {
  try {
    return await fs.readFile(path)
  } catch {}
  const response = await fetch(url, {
    headers: { 'User-Agent': 'RealTour/1.0 local game asset preparation' },
  })
  if (!response.ok) throw Error(url + ' ' + response.status)
  const data = Buffer.from(await response.arrayBuffer())
  await fs.writeFile(path, data)
  return data
}
async function photo(id, map, width) {
  const info = JSON.parse(await get('https://api.polyhaven.com/files/' + id, '.cache/' + id + '.files'))
  const data = await get(info[map]['1k'].jpg.url, '.cache/' + id + '_' + map + '_1k.jpg')
  return sharp(data).removeAlpha().resize(width, width).toColourspace('srgb').raw().toBuffer()
}
for (const mobile of [true, false]) {
  const span = mobile ? 256 : 512,
    size = 2 * span,
    border = span / 32,
    n = span - 2 * border
  const rgb = Buffer.alloc(size * size * 3),
    material = Buffer.alloc(rgb.length)
  for (const [k, id] of tiles.entries()) {
    const [color, normal, arm] = await Promise.all(
      ['Diffuse', 'nor_gl', 'arm'].map((key) => photo(id, key, n)),
    )
    const x = (k % 2) * span,
      y = (k >> 1) * span
    for (let j = 0; j < span; j++)
      for (let i = 0; i < span; i++) {
        const src = (((j + n - border) % n) * n + ((i + n - border) % n)) * 3,
          dst = ((j + y) * size + i + x) * 3
        for (let c = 0; c < 3; c++) rgb[dst + c] = color[src + c]
        material[dst] = normal[src]
        material[dst + 1] = normal[src + 1]
        material[dst + 2] = arm[src + 1]
      }
  }
  for (const [out, mode] of [
    [rgb, 'color'],
    [material, 'orm'],
  ]) {
    const input = await sharp(out, { raw: { width: size, height: size, channels: 3 } })
      .png()
      .toBuffer()
    await compress(input, mode, 'construction', size, mobile)
  }
}
