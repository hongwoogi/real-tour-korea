import type { Route } from './route'
import { clamp } from './route'

export function canvasSpace(element: HTMLCanvasElement) {
  const scale = Math.min(2, window.devicePixelRatio || 1)
  const w = element.clientWidth,
    h = element.clientHeight
  const [pw, ph] = [Math.round(w * scale), Math.round(h * scale)]
  if (element.width !== pw || element.height !== ph) {
    element.width = pw
    element.height = ph
  }
  const c = element.getContext('2d')!
  c.setTransform(scale, 0, 0, scale, 0, 0)
  c.clearRect(0, 0, w, h)
  return { c, w, h, scale }
}

// Keep local maxima as the profile is reduced to screen resolution, so short
// passes do not disappear between adjacent screen pixels.
export function elevationChart(
  canvas: HTMLCanvasElement,
  route: Route,
  m: number,
  dark = false,
  agreement?: (m: number) => string,
  reverse = false,
) {
  const { c, w, h } = canvasSpace(canvas)
  if (!w || !h) return
  const y = (height: number) => h - 11 - (h - 28) * clamp(height / 570)
  const light = dark ? '#b6fa6e' : '#087459'
  const gradient = c.createLinearGradient(0, 0, 0, h - 9)
  gradient.addColorStop(0, dark ? '#b7e880ab' : '#56b98a99')
  gradient.addColorStop(1, dark ? '#53908624' : '#b6dbd234')
  c.font = '550 11px Pretendard,sans-serif'
  c.fillStyle = dark ? '#cbdad4' : '#5b736d'
  c.lineWidth = 1
  for (const level of [0, 250, 500]) {
    c.fillText(level + ' m', 1, y(level) - 4)
    c.strokeStyle = dark ? '#ffffff2e' : '#dbe7dd'
    c.beginPath()
    c.moveTo(0, y(level))
    c.lineTo(w, y(level))
    c.stroke()
  }
  const area = new Path2D()
  area.moveTo(0, h - 11)
  for (let x = 0; x < w; x++) {
    const column = reverse ? w - 1 - x : x
    const a = (column * route.total) / w,
      b = ((column + 1) * route.total) / w
    let peak = 0
    for (let s = a; s < b; s += 10) peak = Math.max(peak, route.elevation(s))
    area.lineTo(x, y(peak))
    if (agreement) {
      c.fillStyle = agreement((a + b) / 2)
      c.fillRect(x, h - 5, 1, 4)
    }
  }
  area.lineTo(w, h - 11)
  c.fillStyle = gradient
  c.fill(area)
  c.strokeStyle = light
  c.lineWidth = 1.5
  c.stroke(area)
  c.fillStyle = dark ? '#f1edd4' : '#26584e'
  const screenX = (at: number) => ((reverse ? route.total - at : at) * w) / route.total
  const peak = screenX(route.stations[14].at)
  c.fillText('이화령 548 m', peak + 5, 12)
  const px = clamp(screenX(m), 2, w - 2),
    py = y(route.elevation(m))
  c.strokeStyle = dark ? '#ecffe9' : '#163d37'
  c.lineWidth = 1.7
  c.beginPath()
  c.moveTo(px, 3)
  c.lineTo(px, h - 1)
  c.stroke()
  c.beginPath()
  c.arc(px, py, 4.3, 0, Math.PI * 2)
  c.fillStyle = dark ? '#162824' : '#c2fc74'
  c.fill()
  c.stroke()
}
