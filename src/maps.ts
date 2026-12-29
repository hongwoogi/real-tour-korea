import { Route } from './route'
type XY = [number, number]
const tau = 2 * Math.PI
function line(c: CanvasRenderingContext2D, points: XY[], color: string, width: number) {
  c.strokeStyle = color
  c.lineWidth = width
  c.lineJoin = c.lineCap = 'round'
  c.beginPath()
  points.forEach(([x, y]) => c.lineTo(x, y))
  c.stroke()
}
function dot(c: CanvasRenderingContext2D, x: number, y: number, size: number, col: string) {
  c.fillStyle = col
  c.beginPath()
  c.arc(x, y, size, 0, tau)
  c.fill()
}

const backdrop = document.createElement('canvas')
backdrop.width = backdrop.height = 600
let originX = -1e8,
  originZ = -1e8,
  mapVersion = -1
const scale = 0.78
const hues = ['#e7ecdb', '#91d5ea', '#afd2ac', '#eee9df', '#e7e6c7', '#d0e6bd', '#e7eadf', '#ebe7dd']
function renderVicinity(route: Route, x: number, z: number) {
  const c = backdrop.getContext('2d')!
  originX = x
  originZ = z
  mapVersion = route.atlas.version
  const xy = (a: number, b: number): XY => [300 + (a - x) * scale, 300 + (b - z) * scale]
  // Paint a small north-up crop once per 100 metres. Streets and building
  // outlines come from the same local squares as the terrain renderer.
  for (let j = 0; j < 600; j += 4)
    for (let i = 0; i < 600; i += 4) {
      const a = x + (i - 298) / scale,
        b = z + (j - 298) / scale
      c.fillStyle = hues[route.atlas.cover(a, b)]
      c.fillRect(i, j, 4, 4)
    }
  for (const t of route.atlas.local) {
    for (const [outline] of route.atlas.online.buildings(t)) {
      if (Math.abs(outline[0] / 2 - x) > 474 || Math.abs(outline[1] / 2 - z) > 474) continue
      c.beginPath()
      c.fillStyle = '#cecfc6'
      for (let k = 0; k < outline.length; k += 2) c.lineTo(...xy(outline[k] * 0.5, outline[k + 1] * 0.5))
      c.closePath()
      c.fill()
    }
    for (const [coords, width] of [...t.streets, ...t.crossings]) {
      const pts: XY[] = []
      for (let k = 0; k < coords.length; k += 2) pts.push(xy(coords[k], coords[k + 1]))
      const w = Math.max(2, Math.abs(width) * scale * 1.05)
      if (width > 7) line(c, pts, '#d5cdc0', w + 3)
      line(c, pts, width < 0 ? '#98a4a5' : width >= 10 ? '#fff5d2' : '#fffefa', w)
    }
  }
  for (const stamp of route.stamps) {
    const p = route.pos(stamp.at)
    if (Math.abs(p.x - x) > 485 || Math.abs(p.z - z) > 485) continue
    dot(c, ...xy(p.x, p.z), 16, 'white')
    dot(c, ...xy(p.x, p.z), 10, '#bf394a')
  }
}

export function minimap(el: HTMLCanvasElement, route: Route, m: number, direction: 1 | -1 = 1) {
  const ctx = el.getContext('2d')!,
    frame = route.frame(m),
    { x, z } = frame.p
  if (Math.abs(x - originX) > 116 || Math.abs(z - originZ) > 116 || mapVersion !== route.atlas.version)
    renderVicinity(route, x, z)
  ctx.imageSmoothingEnabled = true
  ctx.drawImage(backdrop, -100 + (originX - x) * scale, -100 + (originZ - z) * scale)
  const pts: XY[] = []
  for (let s = Math.max(0, m - 750); s <= Math.min(route.total, m + 750); s += 6) {
    const p = route.pos(s)
    pts.push([200 + (p.x - x) * scale, 200 + (p.z - z) * scale])
  }
  line(ctx, pts, 'white', 23)
  line(ctx, pts, '#059a80', 13)
  const a = Math.atan2(direction * frame.f.z, direction * frame.f.x) + Math.PI / 2
  ctx.save()
  ctx.translate(200, 200)
  ctx.rotate(a)
  dot(ctx, 0, 0, 53, '#13696a40')
  ctx.lineWidth = 8
  ctx.strokeStyle = 'white'
  ctx.fillStyle = '#143b42'
  ctx.shadowColor = '#15272f80'
  ctx.shadowBlur = 12
  ctx.beginPath()
  ctx.moveTo(0, -38)
  ctx.lineTo(26, 29)
  ctx.lineTo(0, 18)
  ctx.lineTo(-26, 29)
  ctx.closePath()
  ctx.stroke()
  ctx.fill()
  ctx.restore()
}

export function overview(el: HTMLCanvasElement, route: Route, m: number, direction: 1 | -1 = 1) {
  const c = el.getContext('2d')!
  c.fillStyle = '#e3efea'
  c.fillRect(0, 0, 840, 530)
  c.fillStyle = '#d6e9e5'
  for (let i = 0; i < 840; i += 30) for (let j = 0; j < 530; j += 30) dot(c, i, j, 2, '#bfd8d0')
  const xy = (x: number, z: number): XY => [251 + x * 0.00152, 69 + z * 0.00152]
  const pts = route.points.map(([x, z]) => xy(x, z))
  line(c, pts, '#fbfffe', 12)
  line(c, pts, '#82999c', 6)
  const split = route.index(m) + 1
  line(c, direction === 1 ? pts.slice(0, split) : pts.slice(split), '#03966e', 7)
  for (const [i, s] of route.stations.entries()) {
    if (!s.stamp) continue
    const p = route.pos(s.at),
      [x, y] = xy(p.x, p.z)
    dot(c, x, y, 8, '#fff')
    dot(c, x, y, 5, (m - s.at) * direction >= 0 ? '#059567' : '#55737c')
    const label: Record<number, [string, number, number]> = {
      0: ['인천 아라뱃길', -160, -6],
      3: ['서울', -17, -34],
      6: ['양평', 15, -11],
      11: ['충주', 12, -6],
      14: ['이화령', -87, 17],
      16: ['상주', 15, 7],
      21: ['대구', 24, 12],
      26: ['부산 을숙도', 21, 8],
    }
    if (i in label) {
      const [name, dx, dy] = label[i]
      c.fillStyle = '#254a51'
      c.font = 'bold 22px Pretendard,sans-serif'
      c.fillText(name, x + dx, y + dy)
    }
  }
  const p = route.pos(m),
    [x, y] = xy(p.x, p.z)
  dot(c, x, y, 19, 'white')
  dot(c, x, y, 15, '#14534c')
  dot(c, x, y, 8, '#bfff55')
}
