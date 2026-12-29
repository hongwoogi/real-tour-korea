import type { Tile } from './atlas'
import { clamp, type Route } from './route'
import type { HeightPoint } from './survey-heights'

type Axis = (v: number) => number
type Marker = { x: number; y: number; spot: HeightPoint }

const labels = ['지형 보간에 사용', '고가·교량 후보로 제외', '수면으로 분류해 제외', '주행 고도 보정에 사용']
const colour = ['#385941', '#7c626b', '#3a7195', '#ab4a19']

export class ReliefMap {
  private dots: Marker[] = []
  private image = document.createElement('canvas')
  private centreX = 0
  private centreZ = 0
  private ratio = 1
  private active: Tile[] = []
  constructor(private route: Route) {}
  pick(x: number, y: number) {
    let best = 13 * 13,
      hit: Marker | undefined
    for (const dot of this.dots) {
      const d = (dot.x - x) ** 2 + (dot.y - y) ** 2
      if (d < best) {
        hit = dot
        best = d
      }
    }
    if (hit) {
      const { spot } = hit,
        v = this.route.atlas.sample(spot.x, spot.z)
      return (
        '서울시 표고점 ' +
        spot.id +
        ' · 원본 ' +
        spot.height.toFixed(2) +
        ' m · ' +
        labels[spot.source] +
        ' · 그 위치의 지형 격자 ' +
        v.bed.toFixed(1) +
        ' m'
      )
    }
    const wx = this.centreX + x / this.ratio,
      wz = this.centreZ + y / this.ratio
    const tile = this.active.find((q) => wx >= q.x && wx < q.x + 4096 && wz >= q.z && wz < q.z + 4096)
    if (!tile) return '지형이 아직 준비되지 않았습니다.'
    const s = this.route.atlas.sample(wx, wz)
    if (s.bank < 0) return '추정 수면 높이 ' + s.level.toFixed(1) + ' m · 실제 수위와 다를 수 있습니다.'
    const city = tile.elevations?.influence((wx - tile.x) * 0.125, (wz - tile.z) * 0.125)
    return (
      '지형 격자 ' +
      s.bed.toFixed(1) +
      ' m · ' +
      (city ? '서울시 등고선·표고점과 위성 지형' : 'Copernicus GLO-30 · Mapzen') +
      ' · 도로와 교량 배치 전 지면 추정치'
    )
  }
  draw(
    c: CanvasRenderingContext2D,
    tiles: Tile[],
    w: number,
    h: number,
    ratio: number,
    x: Axis,
    z: Axis,
    ox: number,
    oz: number,
    zoom: number,
  ) {
    this.dots.length = 0
    this.active = tiles
    this.ratio = ratio
    this.centreX = ox - w / ratio / 2
    this.centreZ = oz - h / ratio / 2
    const step = zoom ? 8 : 16
    const cols = Math.ceil(w / (ratio * step)) + 4,
      rows = Math.ceil(h / (ratio * step)) + 4
    const left = Math.floor(this.centreX / step) * step - step,
      top = Math.floor(this.centreZ / step) * step - step
    const height = new Float32Array(cols * rows),
      water = new Uint8Array(cols * rows)
    const atlas = this.route.atlas
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = i + j * cols
        const point = atlas.sample(left + i * step, top + j * step)
        height[k] = point.bank < 0 ? point.level : point.bed
        water[k] = point.bank < 0 ? 1 : 0
      }
    const bitmap = this.image
    if (bitmap.width !== cols || bitmap.height !== rows) {
      bitmap.width = cols
      bitmap.height = rows
    }
    const ctx = bitmap.getContext('2d')!
    const pixels = ctx.createImageData(cols, rows)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const k = i + j * cols
        const dx = height[i === cols - 1 ? k : k + 1] - height[i === 0 ? k : k - 1]
        const dz = height[j === rows - 1 ? k : k + cols] - height[j === 0 ? k : k - cols]
        const light = clamp(((dx + dz) * 0.57) / step, -0.49, 0.19) + 1
        const high = clamp(height[k] / 65),
          ridge = clamp((height[k] - 65) / 240)
        pixels.data[4 * k] = water[k] ? 152 : (219 + 12 * high - 34 * ridge) * light
        pixels.data[4 * k + 1] = water[k] ? 207 : (236 - 24 * high - 49 * ridge) * light
        pixels.data[4 * k + 2] = water[k] ? 227 : (219 - 50 * high - 22 * ridge) * light
        pixels.data[4 * k + 3] = 255
      }
    ctx.putImageData(pixels, 0, 0)
    c.drawImage(bitmap, x(left - step * 0.5), z(top - step * 0.5), cols * step * ratio, rows * step * ratio)
    const interval = zoom >= 2 ? 5 : 10
    const paths = [new Path2D(), new Path2D()]
    // Intersect each triangle with the elevation plane. A consistent
    // diagonal removes saddle ambiguity and makes shared edges meet.
    const triangle = (a: number, b: number, d: number, u: number, v: number, sign: number) => {
      if (water[a] || water[b] || water[d]) return
      const p = height[a],
        q = height[b],
        r = height[d]
      const start = Math.ceil(Math.min(p, q, r) / interval),
        stop = Math.ceil(Math.max(p, q, r) / interval)
      for (let k = start; k < stop; k++) {
        const h = k * interval
        const line = paths[k % 5 === 0 ? 1 : 0]
        let count = 0
        const at = (x: number, z: number) => {
          if (!count++) line.moveTo(u + sign * x, v + sign * z)
          else line.lineTo(u + sign * x, v + sign * z)
        }
        if (p > h !== q > h) at((h - p) / (q - p), 0)
        if (p > h !== r > h) at(0, (h - p) / (r - p))
        if (q > h !== r > h) {
          const t = (h - q) / (r - q)
          at(1 - t, t)
        }
      }
    }
    for (let j = 0; j < rows - 1; j++)
      for (let i = 0; i < cols - 1; i++) {
        const k = i + j * cols,
          u = x(left + i * step),
          v = z(top + j * step),
          edge = step * ratio
        triangle(k, k + 1, k + cols, u, v, edge)
        triangle(k + cols + 1, k + cols, k + 1, u + edge, v + edge, -edge)
      }
    c.strokeStyle = '#7758395c'
    c.lineWidth = 0.82
    c.stroke(paths[0])
    c.strokeStyle = '#67463090'
    c.lineWidth = 1.27
    c.stroke(paths[1])
    for (const tile of tiles) {
      if (!tile.elevations) continue
      for (const spot of tile.elevations.points()) {
        const px = x(spot.x),
          py = z(spot.z)
        if (px < 0 || px > w || py < 0 || py > h || (zoom === 0 && spot.source !== 3)) continue
        this.dots.push({ x: px, y: py, spot })
      }
    }
    return interval
  }
  annotate(c: CanvasRenderingContext2D, zoom: number) {
    const printed: { x: number; y: number }[] = []
    c.save()
    c.font = '680 11px Pretendard, sans-serif'
    c.textAlign = 'left'
    c.textBaseline = 'middle'
    this.dots.sort((a, b) => b.spot.source - a.spot.source)
    for (const { x, y, spot } of this.dots) {
      c.beginPath()
      c.arc(x, y, spot.source === 3 ? 4.9 : 3.85, 0, Math.PI * 2)
      c.strokeStyle = 'white'
      c.lineWidth = 2
      c.fillStyle = colour[spot.source]
      c.stroke()
      c.fill()
      if (zoom < 2 || printed.some((p) => Math.abs(p.x - x) < 42 && Math.abs(p.y - y) < 16)) continue
      const text = spot.height.toFixed(1)
      c.lineWidth = 3.5
      c.strokeText(text, x + 6, y - 3)
      c.fillText(text, x + 6, y - 3)
      printed.push({ x, y })
    }
    c.restore()
  }
}
