import { clamp, regions, sections, type Route } from './route'

type Track = 'raw' | 'centre' | 'rider'
type Format = 'gpx' | 'csv' | 'geojson'
type Projection = { forward: (xy: number[]) => number[] }
type Segment = { start: number; end: number }
type ExportArea = Segment & { title: string }
const names = { raw: '지도 중심선', centre: '3D 중심선', rider: '자전거 주행선' }
const credit = '© OpenStreetMap contributors · ODbL 1.0 · Copernicus DEM GLO-30 · Mapzen Terrarium'
const escapeXml = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const km = (n: number) => (n / 1000).toFixed(3)

// Emit the unsmoothed vertices and elevation knots in station order.
// Keep the 5 m sampling grid aligned with the audit, including clipped legs.
function* points(route: Route, kind: Track, area: Segment) {
  const raw = kind === 'raw',
    step = raw ? route.profileInterval : 5
  let i = route.index(area.start),
    m = area.start
  let next = (Math.floor(m / step) + 1) * step
  while (true) {
    if (raw) {
      const a = route.points[i],
        b = route.points[i + 1]
      const t = clamp((m - route.at[i]) / (route.at[i + 1] - route.at[i]))
      yield { m, x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, y: route.elevation(m) }
    } else {
      const p = kind === 'centre' ? route.pos(m) : route.frame(m).offset(route.rideOffset(m))
      yield { m, x: p.x, z: p.z, y: p.y }
    }
    if (m >= area.end) break
    // Exclude the original end vertex from the merge. The station's
    // rounded chainage is already the last sample of the whole track.
    m = Math.min(area.end, next, raw && i + 2 < route.at.length ? route.at[i + 1] : Infinity)
    if (next <= m) next += step
    if (raw && route.at[i + 1] <= m && i + 2 < route.at.length) i++
  }
}

// Midpoint metric tensor on WGS84. Consecutive samples are at most
// about 10 m apart. Measure the rounded coordinates actually written out,
// keeping only the previous sample, independent of the progress counter.
class LineDistance {
  private previous?: [number, number, number]
  horizontal = 0
  spatial = 0
  add(lon: number, lat: number, height: number) {
    const rad = Math.PI / 180
    const a = 6378137
    const e2 = 0.0066943799901413165
    if (this.previous) {
      const [x, y, h] = this.previous
      const mean = (lat + y) * 0.5 * rad
      const w = 1 - e2 * Math.sin(mean) ** 2
      const east = a / Math.sqrt(w)
      const north = (east * (1 - e2)) / w
      const d = Math.hypot(east * Math.cos(mean) * (lon - x) * rad, north * (lat - y) * rad)
      this.horizontal += d
      this.spatial += Math.hypot(d, height - h)
    }
    this.previous = [lon, lat, height]
  }
}

export async function trackFile(
  route: Route,
  origin: number[],
  projection: Projection,
  kind: Track,
  format: Format,
  area: ExportArea,
) {
  const title = '국토종주 · ' + area.title + ' · ' + names[kind]
  const guidance =
    '게임 검증용 경로입니다. 고도는 지표면 자료로 보정한 추정치입니다. 현장 통행 여부는 확인이 필요합니다.'
  const note = guidance + ' ' + credit
  const stations = route.stamps.filter((s) => s.at >= area.start && s.at <= area.end)
  const ll = (x: number, z: number) => projection.forward([origin[0] + x, origin[1] - z])
  const isGpx = format === 'gpx',
    isCsv = format === 'csv'
  const parts: Blob[] = [],
    heights: Blob[] = []
  // Keep only a small page of formatted points in JS memory at a time.
  let page: string[] = [],
    elevations: string[] = [],
    count = 0
  const flush = () => {
    parts.push(new Blob([page.join('')]))
    page = []
    if (elevations.length) {
      heights.push(new Blob([elevations.join('')]))
      elevations = []
    }
  }
  if (isGpx) {
    page.push(
      '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="LeafFish" xmlns="http://www.topografix.com/GPX/1/1">\n',
      '<metadata><name>' + escapeXml(title) + '</name><desc>' + escapeXml(note) + '</desc></metadata>\n',
    )
    for (const s of stations) {
      const [lon, lat] = ll(...s.pos)
      page.push(
        '<wpt lat="' +
          lat.toFixed(9) +
          '" lon="' +
          lon.toFixed(9) +
          '"><name>' +
          escapeXml(s.name) +
          '</name><desc>스탬프 ' +
          s.stamp +
          '번 · ' +
          s.center.kind +
          (s.access ? ' · 진입로 분기점 수집' : ' · 본선 통과') +
          ' · 획득 위치는 중심선 ' +
          km(s.at) +
          ' km</desc></wpt>\n',
      )
    }
    page.push('<trk><name>' + escapeXml(title) + '</name><trkseg>\n')
  } else if (isCsv) {
    page.push(
      'centreline_m,guide_km,longitude_deg,latitude_deg,elevation_est_m,east_5179_m,north_5179_m,grade_30m_pct\r\n',
    )
  } else {
    // GeoJSON Z means ellipsoid height. Keep model heights as properties
    // instead of passing off a DEM ordinate as a WGS84 ellipsoid height.
    page.push(
      '{"type":"FeatureCollection","features":[{"type":"Feature","geometry":{"type":"LineString","coordinates":[',
    )
  }
  const distance = new LineDistance()
  for (const p of points(route, kind, area)) {
    const [lon, lat] = ll(p.x, p.z).map((v) => v.toFixed(9))
    const ele = p.y.toFixed(3)
    distance.add(Number(lon), Number(lat), Number(ele))
    if (isGpx) page.push('<trkpt lat="' + lat + '" lon="' + lon + '"><ele>' + ele + '</ele></trkpt>\n')
    else if (isCsv)
      page.push(
        [
          p.m.toFixed(4),
          route.guide(p.m).toFixed(6),
          lon,
          lat,
          ele,
          (origin[0] + p.x).toFixed(4),
          (origin[1] - p.z).toFixed(4),
          route.grade(p.m).toFixed(3),
        ].join(',') + '\r\n',
      )
    else {
      page.push((count ? ',' : '') + '[' + lon + ',' + lat + ']')
      elevations.push((count ? ',' : '') + ele)
    }
    count++
    if (count % 4096 === 0) {
      flush()
      await new Promise((resolve) => setTimeout(resolve, 0))
    }
  }
  if (isGpx) page.push('</trkseg></trk></gpx>\n')
  else if (!isCsv) {
    const metadata = {
      name: title,
      description: guidance,
      attribution: credit,
      kind,
      start_m: area.start,
      end_m: area.end,
    }
    page.push(']},"properties":' + JSON.stringify(metadata).slice(0, -1) + ',"elevation_est_m":[')
    flush()
    parts.push(...heights)
    page.push(']}}')
    for (const s of stations)
      page.push(
        ',' +
          JSON.stringify({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: ll(...s.pos) },
            properties: {
              name: s.name,
              stamp_no: s.stamp,
              kind: s.center.kind,
              stamp_at_m: s.at,
              guide_km: route.guide(s.at),
              pickup: s.access ? '본선 진입로 분기점' : '본선 통과',
              access_m: s.access?.metres ?? null,
            },
          }),
      )
    page.push(']}')
  }
  flush()
  return {
    count,
    horizontal: distance.horizontal,
    spatial: distance.spatial,
    file: new Blob(parts, {
      type: isGpx ? 'application/gpx+xml' : isCsv ? 'text/csv;charset=utf-8' : 'application/geo+json',
    }),
  }
}

export function attachTrackFiles(
  route: Route,
  origin: number[],
  projection: Projection,
  current: () => number,
) {
  const kind = document.querySelector<HTMLSelectElement>('#fileTrack')!
  const area = document.querySelector<HTMLSelectElement>('#fileArea')!
  const format = document.querySelector<HTMLSelectElement>('#fileFormat')!
  const message = document.getElementById('fileMessage')!
  const distance = document.getElementById('fileDistance')!
  const save = document.querySelector<HTMLButtonElement>('#saveTrack')!
  regions.forEach((r, i) => area.append(new Option(r, String(i))))
  const extent = (): ExportArea => {
    if (area.value === 'all') return { start: 0, end: route.total, title: '정서진~을숙도' }
    if (area.value === 'local') {
      const m = current()
      return {
        start: Math.max(0, m - 1000),
        end: Math.min(route.total, m + 1000),
        title: '중심선 ' + km(m) + ' km 주변',
      }
    }
    const i = Number(area.value)
    return {
      start: i ? route.stations[sections[i]].at : 0,
      end: route.stations[sections[i + 1]]?.at ?? route.total,
      title: regions[i],
    }
  }
  function describe() {
    distance.hidden = true
    const range = extent()
    const what =
      kind.value === 'raw'
        ? '곡선을 다듬기 전의 도로 꼭짓점과 10 m 고도 표본을 모두 담습니다.'
        : '검증 지도와 동일한 5 m 간격과 양 끝점을 담습니다.'
    const details =
      format.value === 'csv'
        ? 'CSV에는 좌표, 추정 고도, 경사, 중심선 거리와 구간별로 환산한 안내 거리가 들어갑니다.'
        : format.value === 'geojson'
          ? 'GeoJSON에는 선과 스탬프 기준점을 담고 고도는 점 순서대로 elevation_est_m에 기록합니다.'
          : 'GPX에는 주행 시각 없이 경로, 추정 고도와 스탬프 기준점이 들어갑니다.'
    message.textContent = '중심선 ' + km(range.start) + '~' + km(range.end) + ' km · ' + what + ' ' + details
  }
  area.onchange = kind.onchange = format.onchange = describe
  save.onclick = async () => {
    const track = kind.value as Track,
      type = format.value as Format,
      range = extent()
    distance.hidden = true
    save.disabled = kind.disabled = area.disabled = format.disabled = true
    message.textContent = '선택한 경로를 만드는 중입니다.'
    try {
      const { file, count, horizontal, spatial } = await trackFile(
        route,
        origin,
        projection,
        track,
        type,
        range,
      )
      const link = document.createElement('a')
      link.href = URL.createObjectURL(file)
      link.download = '국토종주_' + names[track] + '_' + km(range.start) + '-' + km(range.end) + 'km.' + type
      document.body.append(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(link.href), 30000)
      distance.textContent =
        '파일 좌표를 이은 수평거리 ' + km(horizontal) + ' km · 추정 고도 포함 ' + km(spatial) + ' km'
      distance.hidden = false
      message.textContent =
        link.download +
        ' · 좌표 ' +
        count.toLocaleString('ko-KR') +
        '개 · ' +
        (file.size / 1048576).toFixed(2) +
        ' MiB'
    } catch {
      message.textContent = '경로를 만들지 못했습니다. 범위를 줄여 다시 시도해 주세요.'
    } finally {
      save.disabled = kind.disabled = area.disabled = format.disabled = false
    }
  }
  describe()
  return () => {
    if (area.value === 'local' && !save.disabled) describe()
  }
}
