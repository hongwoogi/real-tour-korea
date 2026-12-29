import { fieldNames, regionNames } from './fields'
import { ReliefMap } from './relief-map'
import type { SurveyLamp } from './lamp-survey'
import type { StreetTree } from './street-trees'
import { deckFor, metroName } from './sites'
import { courtLayout } from './courts'
import { plotNames, sports, isFarm } from './plots'
import {
  type CityCrossing,
  type Trail,
  type GroundArea,
  type Building,
  type Road,
  type Bridge,
  type Tile,
  type Feature,
  type WireInfo,
  type Arm,
} from './atlas'
import { type Route, clamp } from './route'
import { canvasSpace } from './chart'

export const status = (d: number) => (d <= 10 ? 'good' : d <= 30 ? 'check' : 'far')
export const lineColours = { good: '#009871', check: '#dc8a17', far: '#d74439' }

function terrain(tile: Tile) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 513
  const c = canvas.getContext('2d')!,
    data = c.createImageData(513, 513)
  const tones = [
    [224, 231, 207],
    [168, 208, 218],
    [169, 204, 168],
    [235, 234, 225],
    [219, 223, 183],
    [199, 223, 184],
    [233, 231, 219],
    [231, 228, 219],
  ]
  for (let j = 0; j < 513; j++)
    for (let i = 0; i < 513; i++) {
      const idx = 513 * j + i,
        code = tile.kind(i, j)
      const a = Math.min(127, i >> 2),
        b = Math.min(127, j >> 2) * 129
      const gx = tile.ground[b + a + 1] - tile.ground[b + a]
      const gz = tile.ground[b + a + 129] - tile.ground[b + a]
      const shade = code === 1 ? 0 : clamp((gx + gz) * 0.097, -43, 25)
      const tone =
        tile.land[idx] === 193 ? [143, 180, 217] : tile.land[idx] === 129 ? [146, 195, 217] : tones[code]
      for (let k = 0; k < 3; k++) data.data[idx * 4 + k] = tone[k] + shade
      data.data[idx * 4 + 3] = 255
    }
  c.putImageData(data, 0, 0)
  return canvas
}

const amenities: Record<string, string> = {
  bus: '버스정류장',
  rental: '따릉이 대여소',
  access: '한강 나들목',
  rack: '자전거 거치대',
  toilet: '화장실',
  pump: '공기주입기',
  fountain: '급수대',
  guidepost: '이정표',
  picnic_table: '야외 탁자',
  water_tap: '수도꼭지',
}
function drawMarker(c: CanvasRenderingContext2D, x: number, y: number, kind: string) {
  c.save()
  c.translate(x, y)
  c.fillStyle =
    kind === 'bus'
      ? '#1155a1'
      : kind === 'rental'
        ? '#007c49'
        : kind === 'access'
          ? '#186c51'
          : kind === 'rack'
            ? '#314f64'
            : kind === 'toilet'
              ? '#496580'
              : kind === 'pump'
                ? '#9a5926'
                : kind === 'guidepost'
                  ? '#705239'
                  : kind === 'picnic_table'
                    ? '#50673e'
                    : '#047d89'
  c.strokeStyle = 'white'
  c.lineWidth = 1.6
  c.beginPath()
  c.arc(0, 0, 9, 0, Math.PI * 2)
  c.fill()
  c.stroke()
  c.fillStyle = 'white'
  if (kind === 'bus') {
    c.lineWidth = 1.17
    c.beginPath()
    c.roundRect(-4.3, -5, 8.6, 9.4, 1.75)
    c.moveTo(-4.2, 0.35)
    c.lineTo(4.2, 0.35)
    c.moveTo(-2.79, 4.39)
    c.lineTo(-2.79, 5.93)
    c.moveTo(2.79, 4.39)
    c.lineTo(2.79, 5.93)
    c.stroke()
    c.fillRect(-3, 1.73, 1.36, 1.3)
    c.fillRect(1.6, 1.73, 1.36, 1.3)
  } else if (kind === 'rental') {
    c.lineWidth = 1.22
    c.stroke(
      new Path2D(
        'M -4 0 a 2.6 2.6 0 1 1 -.001 0 M 4 0 a 2.6 2.6 0 1 1 -.001 0 M -4 2.6 L -1 -2 L 1 2.6 H -4 M 1 2.6 L 3 -1 H -1 M -2 -3 H 0 M 4 2.6 L 2 -4 H 4',
      ),
    )
  } else if (kind === 'access' || kind === 'rack') {
    c.lineWidth = 1.4
    c.stroke(
      new Path2D(
        kind === 'access'
          ? 'M -5 5 V 0 A 5 5 0 0 1 5 0 V 5 M 0 6 V -2 M -2 0 L 0 -2 L 2 0'
          : 'M -4 5 V -3 Q -4 -6 0 -6 Q 4 -6 4 -3 V 5 M -5 5 H 5 M -4 -1 H 4',
      ),
    )
  } else if (kind === 'guidepost' || kind === 'picnic_table' || kind === 'water_tap') {
    c.lineWidth = 1.3
    c.stroke(
      new Path2D(
        kind === 'guidepost'
          ? 'M 0 -5 V 6 M -4 -4 H 3 L 5 -2 L 3 0 H -4 Z'
          : kind === 'picnic_table'
            ? 'M -4 -3 H 4 M -5 5 L -1 -3 M 1 -3 L 5 5 M -6 1 H 6'
            : 'M -5 -1 H 2 Q 5 -1 5 2 H 2 V 1 H -5 Z M -2 -4 H 2 M 0 -4 V -1 M 3 4 V 5',
      ),
    )
  } else if (kind === 'fountain') {
    c.beginPath()
    c.moveTo(0, -6)
    c.bezierCurveTo(-13, 9, 13, 9, 0, -6)
    c.fill()
  } else if (kind === 'pump') {
    c.lineWidth = 1.35
    c.stroke(new Path2D('M -4 -5 L 1 -5 M -1.5 -4 L -1.5 5 M -4 5 L 1 5 M -1.5 -1 C 2 -5 5 -2 4 3'))
  } else {
    c.font = '800 9px Pretendard,sans-serif'
    c.textAlign = 'center'
    c.fillText('WC', 0, 3)
  }
  c.restore()
}
export class AuditMap {
  private cache = new WeakMap<Tile, HTMLCanvasElement>()
  private covers: { path: Path2D; width: number; length: number }[] = []
  private farms: { path: Path2D; kind: number; source: number; area: number }[] = []
  private plots: { path: Path2D; area: GroundArea }[] = []
  private sites: { path: Path2D; building: Building; deck?: string }[] = []
  private pixelsPerMetre = 1
  private pedestrianPoints: { x: number; y: number; record: CityCrossing }[] = []
  private inventoryLamps: { x: number; y: number; lamp: SurveyLamp }[] = []
  private inventoryTrees: { x: number; y: number; tree: StreetTree }[] = []
  private trees: { x: number; y: number; height: number }[] = []
  private bridges: { path: Path2D; road: Bridge; width: number }[] = []
  private streets: { path: Path2D; road: Road; width: number }[] = []
  private trails: { path: Path2D; trail: Trail; width: number }[] = []
  private branches: { path: Path2D; arm: Arm; width: number }[] = []
  private supports: { x: number; y: number; index: number; info: WireInfo }[] = []
  private facilities: { x: number; y: number; feature: Feature }[] = []
  private points: number[][] = []
  rider = false
  private zoom = 2
  point(m: number) {
    if (this.rider) return this.route.frame(m).offset(this.route.rideOffset(m))
    return this.route.pos(m)
  }
  private focus = 0
  private complete = false
  private deferredPick?: () => void
  private prevRevision = -1
  private satellite = false
  public relief = false
  private elevations: ReliefMap
  private guide = document.querySelector<HTMLElement>('#building')!
  private initial = this.guide.textContent
  private scale = 1
  constructor(
    private canvas: HTMLCanvasElement,
    private route: Route,
    private colour: (m: number) => string,
    jump: (m: number) => void,
  ) {
    this.elevations = new ReliefMap(route)
    const toggle = document.querySelector<HTMLButtonElement>('#relief')!
    const setRelief = (enabled: boolean) => {
      this.relief = enabled
      toggle.setAttribute('aria-pressed', String(enabled))
      const loc = new URL(location.href)
      if (enabled) loc.searchParams.set('terrain', '')
      else loc.searchParams.delete('terrain')
      history.replaceState(null, '', loc)
      this.guide.textContent = this.initial
    }
    const plus = document.querySelector<HTMLButtonElement>('#plus')!
    const minus = document.querySelector<HTMLButtonElement>('#minus')!
    const base = document.querySelector<HTMLButtonElement>('#base')!
    const zoom = (d: number) => {
      this.zoom = clamp(this.zoom + d, 0, 5)
      plus.disabled = this.zoom === 5
      minus.disabled = this.zoom === 0
      this.draw(this.focus)
    }
    plus.onclick = () => zoom(1)
    minus.onclick = () => zoom(-1)
    const toggleMap = (active: boolean) => {
      if (active) {
        this.satellite = false
        base.setAttribute('aria-pressed', 'false')
      }
      setRelief(active)
      this.draw(this.focus)
    }
    toggle.onclick = () => toggleMap(!this.relief)
    if (new URL(location.href).searchParams.has('terrain')) setRelief(true)
    base.onclick = () => {
      if (this.relief) setRelief(false)
      this.satellite = !this.satellite
      base.setAttribute('aria-pressed', String(this.satellite))
      this.draw(this.focus)
    }
    canvas.onclick = (e) => {
      const { left, top, width, height } = canvas.getBoundingClientRect(),
        x = e.clientX - left,
        y = e.clientY - top
      // The route can be drawn before the farm, building and water hit
      // regions arrive. Avoid snapping a tap on a nearby feature to the
      // route. Keep only the latest tap, relative to the original view.
      this.deferredPick = undefined
      if (this.complete) return inspect(x, y)
      const { focus, zoom, rider, relief, satellite } = this
      this.deferredPick = () => {
        const current = canvas.getBoundingClientRect()
        if (
          focus === this.focus &&
          zoom === this.zoom &&
          rider === this.rider &&
          relief === this.relief &&
          satellite === this.satellite &&
          width === current.width &&
          height === current.height
        )
          inspect(x, y)
      }
    }
    const inspect = (x: number, y: number) => {
      const ctx = canvas.getContext('2d')!
      if (this.relief) {
        const nearest = this.points.reduce(
          (best, p) => (Math.hypot(p[0] - x, p[1] - y) < Math.hypot(best[0] - x, best[1] - y) ? p : best),
          [Infinity, Infinity, 0],
        )
        const report = this.elevations.pick(x, y)
        if (Math.hypot(nearest[0] - x, nearest[1] - y) < 12 && !report.startsWith('서울시 표고점'))
          jump(nearest[2])
        else this.guide.textContent = report
        return
      }
      const item = this.facilities
        .filter((item) => Math.hypot(x - item.x, y - item.y) < 13)
        .sort((a, b) => Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y))[0]
      if (item) {
        const [kind, px, pz, source, label, node, , portal, city] = item.feature,
          origin = this.point(this.focus)
        const distance = Math.round(Math.hypot(px - origin.x, pz - origin.z))
        const stop = item.feature[9]
        if (stop) {
          const [, , , offset, osm, primary] = stop
          const labels = this.facilities
            .filter((q) => q.feature[9]?.[5] === primary)
            .map((q) => q.feature[9]![1] + ' ' + q.feature[9]![0])
          this.guide.textContent =
            '버스정류장 · ' +
            label +
            ' · 국토교통부 TAGO 2026. 11. 9. · ' +
            labels.join(' / ') +
            ' · 지도 중심선까지 ' +
            offset.toFixed(2) +
            ' m' +
            (osm != null ? ' · 인접 OSM 정류장과 ' + osm.toFixed(2) + ' m' : '') +
            ' · 배차·운행 여부 미확인'
          return
        }
        if (city) {
          const [title, ax, az, id, mode, capacity] = city
          const report =
            kind === 'rental'
              ? '서울시 따릉이 ' +
                id +
                '번 · ' +
                title +
                ' · ' +
                mode +
                ' 거치대 ' +
                capacity +
                '대분 · 2026년 6월 기준'
              : '서울시 화장실 · ' + title + ' · ' + mode
          const matched =
            source === 'city'
              ? ''
              : ' · ' +
                (source === 'mois' ? '행정안전부' : 'OSM') +
                ' 좌표와 서울시 좌표의 차이 ' +
                Math.hypot(ax - px, az - pz).toFixed(1) +
                ' m'
          this.guide.textContent =
            report + matched + ' · 선택 지점에서 직선 ' + distance + ' m · 운영 여부 미확인'
          return
        }
        this.guide.textContent =
          amenities[kind] +
          (label ? ' · ' + label : '') +
          ' · ' +
          (source === 'seoul'
            ? '서울시 나들목 ' + node
            : source === 'mois'
              ? '행정안전부 주변시설 좌표'
              : node
                ? 'OSM 노드 ' + node
                : 'OSM 표지') +
          ' · 선택 지점에서 직선 ' +
          distance +
          ' m' +
          (kind === 'guidepost' || kind === 'picnic_table'
            ? ''
            : kind === 'water_tap'
              ? ' · 음용 가능 여부 미확인'
              : ' · 운영 여부 미확인')
        if (portal)
          this.guide.textContent +=
            ' · OSM 통로 ' +
            portal[0] +
            ' · 입구까지 ' +
            portal[6].toFixed(1) +
            ' m · 연결로 ' +
            portal[7] +
            (portal[5] ? ' · 통로 폭 기록 ' + portal[5] + ' m' : ' · 입구 크기 추정')
        return
      }
      const support = this.supports
        .filter((p) => Math.hypot(x - p.x, y - p.y) < 8)
        .sort((a, b) => Math.hypot(x - a.x, y - a.y) - Math.hypot(x - b.x, y - b.y))[0]
      if (support) {
        const [id, voltage, cables, status] = support.info
        this.guide.textContent = [
          ['송전탑', '전력 설비 문형 지지대', '발전소 연결점', '송전선 절점 · 지지대 유무 미확인'][
            status[support.index]
          ],
          'OSM 송전선 ' + id,
          voltage ? voltage + ' kV' : '전압 미상',
          cables ? '전선 ' + cables + '가닥' : '전선 수 미상',
          '높이와 처짐은 추정값',
        ].join(' · ')
        return
      }
      const walks = this.pedestrianPoints.filter((t) => Math.hypot(t.x - x, t.y - y) < 9)
      if (walks.length) {
        walks.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))
        const [, , key, junction, kind, lamp, name, , distance] = walks[0].record
        const joined = this.route.context.crosswalks
        const along = joined?.along.find((g) => g.city.includes(key))
        const source = along
          ? ' · 주행로 횡단 구간과 일치 (OSM ' + along.ways.join(', ') + ')'
          : joined?.across.some((g) => g.city === key)
            ? ' · 양쪽 보행로 연결 확인'
            : ' · 입체교차 여부 미확인'
        this.guide.textContent =
          '서울시 횡단보도 ' +
          key +
          ' · 2026년 8월 · ' +
          (name || '교차로 ' + junction) +
          ' · ' +
          kind +
          ' · 보행 신호등 ' +
          (lamp ? '있음' : '없음') +
          ' · 주행선까지 수평 ' +
          distance.toFixed(1) +
          ' m' +
          source
        return
      }
      let nearest: StreetTree | undefined,
        dist = 7 ** 2
      for (const dot of this.inventoryTrees) {
        const d = (dot.x - x) ** 2 + (dot.y - y) ** 2
        if (d < dist) {
          nearest = dot.tree
          dist = d
        }
      }
      let selected: SurveyLamp | undefined
      for (const dot of this.inventoryLamps) {
        const d = (dot.x - x) ** 2 + (dot.y - y) ** 2
        if (d < dist && d < 36) {
          selected = dot.lamp
          dist = d
        }
      }
      if (selected && !this.points.some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 < Math.max(12, dist))) {
        this.guide.textContent =
          '서울시 가로등 · ' +
          selected.id +
          ' · 2026년 11월 위치 자료 · 3D는 4.25 m 이내의 도로 가장자리와 맞는 곳에 배치하며 높이와 모양은 추정합니다.'
        return
      }
      if (
        nearest &&
        !selected &&
        !this.points.some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 < Math.max(12, dist))
      ) {
        const { kind, road, height, median } = nearest
        this.guide.textContent = [
          '서울시 가로수',
          road,
          kind,
          '추정 높이 ' + height + ' m',
          median ? '수종별 또는 전체 중앙값' : '주변 수관 높이 지도에서 추정',
        ]
          .filter(Boolean)
          .join(' · ')
        return
      }
      const hit = this.sites.find((b) => ctx.isPointInPath(b.path, x * this.scale, y * this.scale))
      if (hit?.deck) {
        this.guide.textContent =
          hit.deck + ' 인근 한강 전망쉼터 · OSM 쉼터 윤곽과 벤치 위치 · 데크 높이와 난간은 추정'
        return
      }
      if (hit) {
        const [, dm, , src, , , foot, levels, , title, parts, cityMatch] = hit.building
        const provenance = [
          '지도에 높이 정보 없음',
          '지도 높이 기록',
          '층수 × 3.07 m 추정',
          'GHSL 주변 평균 등으로 추정',
          '건축물대장 높이 · 주소 매칭',
          '건축물대장 층수 × 3.07 m 추정',
          '3D-GloBFP 등으로 추정',
          '행정안전부 층수 × 3.07 m 추정',
          '서울 GIS · 대장 또는 OSM 높이',
          '서울 GIS · 층수 × 3 m 추정',
          'IFC 서울 · 유리 파빌리온 공식 높이',
        ][src]
        const db = ['OSM', 'Overture · OSM', 'Overture · 동아시아 건물', '행정안전부 · Esri Korea'][foot]
        this.guide.textContent =
          db +
          ' 윤곽 · ' +
          (levels ? '지상 ' + levels + '층 · ' : '') +
          (dm > 0 ? (dm / 10).toFixed(1) + ' m · ' : '') +
          provenance
        const metro = metroName(hit.building[0])
        if (metro) this.guide.textContent = metro + ' · ' + this.guide.textContent + ' · 역사 외관은 추정'
        if (hit.building[12]) this.guide.textContent += ' · 팜맵 시설 재배지와 86% 이상 일치 · 아치 지붕 추정'
        if (cityMatch)
          this.guide.textContent +=
            ' · 내장 윤곽과 자료 사각형의 교집합 비율 ' +
            cityMatch[0] +
            '% · 중심 차이 ' +
            (cityMatch[1] / 10).toFixed(1) +
            ' m'
        if (parts) {
          const [ways, tagged, layers] = parts
          this.guide.textContent +=
            ' · OSM 부분 도형 ' +
            ways.length +
            '개 중 높이 기록 ' +
            tagged +
            '개 · 3D 단면 ' +
            layers.length +
            '단 · 최고 ' +
            (layers.at(-1)![1] / 10).toFixed(1) +
            ' m'
        }
        if (title) {
          const [use, frame, cover, year, classified, local] = title
          if (local)
            this.guide.textContent +=
              ' · 부산시 주소점이 윤곽에서 ' +
              (local[1] * 0.1).toFixed(1) +
              ' m 안쪽 · 대장과의 건축면적 비율 ' +
              local[0] +
              '%'
          this.guide.textContent +=
            ' · ' +
            [
              '건축물대장',
              use,
              frame,
              cover ? (classified ? '지붕 비고에서 분류한 ' : '지붕 ') + cover : '',
              year ? year + '년 사용승인' : '',
            ]
              .filter(Boolean)
              .join(' · ')
        }
        return
      }
      // Leave the centreline interactive at the shared node. On an
      // approach show the source way and distinguish tagged and inferred widths.
      if (!this.points.some(([a, b]) => (x - a) ** 2 + (y - b) ** 2 <= 64)) {
        ctx.save()
        const branch = this.branches.find((item) => {
          ctx.lineWidth = Math.max(11, item.width + 4)
          return ctx.isPointInStroke(item.path, x * this.scale, y * this.scale)
        })
        const bridge = this.bridges.find((item) => {
          ctx.lineWidth = Math.max(10, item.width + 3)
          return ctx.isPointInStroke(item.path, x * this.scale, y * this.scale)
        })
        const street =
          !bridge && !branch
            ? this.streets.find((item) => {
                ctx.lineWidth = Math.max(6, item.width + 2)
                return ctx.isPointInStroke(item.path, x * this.scale, y * this.scale)
              })
            : null
        const path =
          !branch && !street && !bridge
            ? this.trails.find((item) => {
                ctx.lineWidth = Math.max(6, item.width + 3)
                return ctx.isPointInStroke(item.path, x * this.scale, y * this.scale)
              })
            : null
        ctx.restore()
        if (path) {
          const [id, , kind, , dm, , label, cover, tag, sub] = path.trail
          const names: Record<string, string> = {
            cycleway: '자전거길',
            path: '오솔길',
            footway: '보행로',
            steps: '계단',
            track: '농로·임도',
            pedestrian: '보행자 도로',
          }
          this.guide.textContent = [
            label,
            sub === 'sidewalk' ? '보도' : (names[kind] ?? kind),
            'OSM 도로 ' + id,
            (tag ? '지도 폭 ' : '추정 폭 ') + (dm * 0.1).toFixed(1) + ' m',
            cover ? '바닥 재질 ' + cover : '바닥 재질 추정',
          ]
            .filter(Boolean)
            .join(' · ')
          return
        }
        if (street?.road[7]) {
          const [id, name, wire, , layer, gauge] = street.road[7]
          this.guide.textContent = [
            name || '철도',
            'OSM 선로 ' + id,
            gauge ? '궤간 ' + gauge + ' mm' : '',
            wire ? '가공전차선 기록' : '',
            layer ? '지도 레이어 ' + layer : '',
            '지형과 교량을 연결한 추정 높이',
          ]
            .filter(Boolean)
            .join(' · ')
          return
        }
        if (street?.road[6]) {
          const [id, name, , lanes, oneway, measured] = street.road[6]
          const width = measured ? '지도 폭 ' + measured + ' m' : '추정 폭 ' + street.road[1] + ' m'
          this.guide.textContent = [
            name || '주변 도로',
            'OSM 도로 ' + id,
            lanes ? lanes + '차로' : '',
            oneway ? '일방통행' : '',
            width,
          ]
            .filter(Boolean)
            .join(' · ')
          return
        }
        if (branch) {
          const [, way, kind, dm, , name, tag] = branch.arm
          const type = ['일반 도로', '자전거길', '보행로', '흙·자갈길', '계단', '콘크리트 길'][kind]
          this.guide.textContent =
            (name || type) +
            ' · OSM 도로 ' +
            way +
            ' · 폭 ' +
            (dm / 10).toFixed(1) +
            ' m' +
            (tag ? ' (지도에 폭 기재)' : ' (도로 유형·차로 수 기반 추정)') +
            ' · 경로와 노드 공유'
          return
        }
        if (bridge) {
          const [, , , , , id, , record, , info, rail] = bridge.road
          if (rail) {
            this.guide.textContent = [
              rail[0],
              '철도교 · OSM 선로 ' + id,
              rail[1] ? '가공전차선 기록' : '',
              '상판 고도와 교각 위치 추정',
            ]
              .filter(Boolean)
              .join(' · ')
          } else if (record) {
            const span = record.spanCount + '경간'
            const height =
              record.height > 0
                ? ' · 최대 교고 ' + record.height + ' m' + (record.heightModel ? ' (상판 추정에 사용)' : '')
                : ''
            const carriage = record.carriage ? ' · 차도 유효폭 ' + record.carriage + ' m' : ''
            const date = record.year ? ' · ' + record.year + '년 준공' : ''
            const split = record.split ? ' (분리 차로별 절반 적용)' : ''
            this.guide.textContent =
              record.title +
              ' · 국토교통부 2026 현황조서 ' +
              record.records.join(' / ') +
              ' · ' +
              record.area +
              ' · ' +
              record.type +
              ' · ' +
              span +
              ' · 총길이 ' +
              record.length +
              ' m · 총폭 ' +
              record.rawWidth +
              ' m' +
              split +
              carriage +
              height +
              date
          } else {
            this.guide.textContent =
              (info?.[1] ? info[1] + ' · ' : '') +
              '교량 · OSM 도로 ' +
              id +
              ' · 현황조서 미연결 · 상판 고도와 교각 위치 추정'
          }
          return
        }
      }
      const crown = this.trees.find((t) => Math.hypot(t.x - x, t.y - y) < 8)
      if (crown) {
        this.guide.textContent =
          '수관 높이 추정 ' + crown.height + ' m · Meta·WRI 위성 기반 모델 · 나무 꼭대기 후보'
        return
      }
      let winner = Infinity,
        target = 0
      for (const [px, py, m] of this.points) {
        const d = (x - px) ** 2 + (y - py) ** 2
        if (d < winner) {
          winner = d
          target = m
        }
      }
      const plot = this.plots.find((t) =>
        ctx.isPointInPath(t.path, x * this.scale, y * this.scale, 'evenodd'),
      )
      if (winner > 13 ** 2) {
        const covered = this.covers.find((t) => ctx.isPointInPath(t.path, x * this.scale, y * this.scale))
        if (covered) {
          this.guide.textContent =
            '팜맵 2025 · 시설 재배지 · 하우스 배치 추정 · 폭 ' +
            covered.width.toFixed(1) +
            ' m · 길이 ' +
            covered.length.toFixed(1) +
            ' m · 점선은 경작 구역 안에서 산정한 후보입니다.'
          return
        }
      }
      const parcel =
        winner > 13 ** 2
          ? this.farms.find((t) => ctx.isPointInPath(t.path, x * this.scale, y * this.scale, 'evenodd'))
          : undefined
      if (parcel && (!plot || isFarm(plot.area[1]))) {
        const { kind, source, area } = parcel
        this.guide.textContent = [
          '팜맵 2025',
          fieldNames[kind],
          regionNames[source] + ' 자료',
          '도형 약 ' + Math.round(area).toLocaleString('ko-KR') + ' ㎡',
          '경작 구역 기준',
          '작물과 이랑 방향은 추정',
        ].join(' · ')
        return
      }
      if (plot && winner > 13 ** 2) {
        const [id, kind, sport, surface, name, , rect] = plot.area
        const layout =
          kind === 'pitch'
            ? courtLayout(
                plot.area,
                this.plots.map((p) => p.area),
              )
            : undefined
        const marking = layout?.parent
          ? '개별 코트 우선'
          : layout && layout.nx * layout.nz > 1
            ? '내부 코트 ' + layout.nx * layout.nz + '면 추정'
            : layout
              ? '구획선 추정'
              : ''
        this.guide.textContent = [
          name,
          sports[sport] ?? plotNames[kind] ?? kind,
          'OSM ' + (id < 0 ? '관계 ' : '도형 ') + Math.abs(id),
          '약 ' + rect[9].toLocaleString('ko-KR') + ' ㎡',
          surface ? '바닥 재질 ' + surface : '바닥 재질 추정',
          marking,
        ]
          .filter(Boolean)
          .join(' · ')
        return
      }
      if (winner > 13 ** 2) {
        const origin = this.point(this.focus)
        const tx = origin.x + (x - this.canvas.clientWidth * 0.5) / this.pixelsPerMetre
        const tz = origin.z + (y - this.canvas.clientHeight * 0.5) / this.pixelsPerMetre
        const source = this.route.atlas.waterSource(tx, tz)
        if (source) {
          const height = this.route.atlas.sample(tx, tz).level
          this.guide.textContent =
            (source === 'osm'
              ? 'OSM 수면·해안선'
              : source === 'channel'
                ? 'OSM 하천 중심선 · 양옆 수면을 잇는 폭 추정'
                : 'ESA WorldCover · Sentinel-2 수면 추정') +
            ' · 지형 기반 수면 고도 약 ' +
            height.toFixed(1) +
            ' m · 실제 수위와 다를 수 있습니다'
          return
        }
      }
      if (winner < 51 ** 2) jump(target)
      else
        this.guide.textContent =
          '선 위를 눌러 그 지점으로 이동하세요. 건물 윤곽을 누르면 높이 정보를 볼 수 있습니다.'
    }
  }
  draw(m: number) {
    this.complete = false
    if (m !== this.focus) this.deferredPick = undefined
    if (this.focus !== m || this.prevRevision !== this.route.atlas.online.revision)
      this.guide.textContent = this.initial
    this.prevRevision = this.route.atlas.online.revision
    this.focus = m
    const { w, h, c, scale } = canvasSpace(this.canvas)
    if (!w || !h) return
    this.scale = scale
    const { x: ox, z: oz } = this.point(m)
    const range = [1792, 905, 430, 206, 102, 54][this.zoom]
    const ratio = Math.max(w, h) / (range * 2)
    this.pixelsPerMetre = ratio
    const x = (v: number) => w / 2 + (v - ox) * ratio,
      z = (v: number) => h / 2 + (v - oz) * ratio
    const outside = (px: number, pz: number, gap: number) =>
      px < -gap || pz < -gap || px > w + gap || pz > h + gap
    const all = Array.from(this.route.atlas.local).filter(
      (t) => x(t.x) < w && x(t.x + 4096) > 0 && z(t.z) < h && z(t.z + 4096) > 0,
    )
    const tiles = this.relief ? [] : all
    if (this.relief) {
      const interval = this.elevations.draw(c, all, w, h, ratio, x, z, ox, oz, this.zoom)
      const city = this.route.context.terrainSurvey?.confidenceRuns.some(([a, b]) => m >= a - 5 && m <= b + 5)
      const origin = city
        ? '서울시 고도 보정 구간'
        : this.route.link(m).structure === 1
          ? '교량 상판 높이 추정'
          : this.route.link(m).structure === 2
            ? '터널 노면 높이 추정'
            : '지형 기반 고도 추정'
      if (this.guide.textContent === this.initial || this.guide.textContent?.startsWith('등고선 간격'))
        this.guide.textContent =
          '등고선 간격 ' +
          interval +
          ' m · ' +
          origin +
          ' · 점을 누르면 서울시 표고점의 원본 수치와 사용 여부가 보입니다. 주황색은 주행 고도에 쓴 점입니다. 빈 곳을 누르면 지면 높이를 확인할 수 있습니다.'
    }
    for (const tile of tiles) {
      if (!this.cache.has(tile)) this.cache.set(tile, terrain(tile))
      const aerial = this.satellite && tile.image
      c.drawImage(
        aerial || this.cache.get(tile)!,
        x(tile.x) - 0.5,
        z(tile.z) - 0.5,
        4096 * ratio + 1,
        4096 * ratio + 1,
      )
    }
    if (this.satellite) {
      c.fillStyle = '#16362329'
      c.fillRect(0, 0, w, h)
    }
    c.lineCap = c.lineJoin = 'round'
    this.farms = []
    if (!this.relief && this.zoom >= 1)
      for (const t of this.route.atlas.local) {
        if (!t.farms) continue
        const left = ox - (w * 0.5) / ratio,
          top = oz - (h * 0.5) / ratio
        for (const f of t.farms.inBox(left, top, 2 * ox - left, 2 * oz - top)) {
          const path = new Path2D()
          for (const p of f.rings) {
            path.moveTo(x(p[0]), z(p[1]))
            for (let i = 2; i < p.length; i += 2) path.lineTo(x(p[i]), z(p[i + 1]))
            path.closePath()
          }
          this.farms.push({ path, kind: f.kind, source: f.source, area: f.area })
          const ink = ['', '#9fb66d', '#d59f62', '#619366', '#9dbbc3'][f.kind]
          c.fillStyle = ink + (this.satellite ? '3b' : '92')
          c.fill(path, 'evenodd')
          c.lineWidth = this.zoom === 1 ? 0.6 : 0.96
          c.strokeStyle = this.satellite ? '#ebdfaf89' : '#68643f99'
          c.stroke(path)
        }
      }
    this.plots = []
    const visited = new Set<number>()
    if (this.zoom >= 1)
      for (const t of tiles)
        for (const area of t.plots) {
          const [id, , , , , rings, box] = area
          if (x(box[0]) > w || z(box[1]) > h || x(box[2]) < 0 || z(box[3]) < 0 || visited.has(id)) continue
          visited.add(id)
          const path = new Path2D()
          for (const p of rings) {
            path.moveTo(x(p[0] * 0.5), z(p[1] * 0.5))
            for (let i = 2; i < p.length; i += 2) path.lineTo(x(p[i] * 0.5), z(p[i + 1] * 0.5))
            path.closePath()
          }
          this.plots.push({ path, area })
        }
    this.plots.sort((a, b) => a.area[6][9] - b.area[6][9])
    for (let i = this.plots.length - 1; i >= 0; i--) {
      const {
        path,
        area: [, kind],
      } = this.plots[i]
      if (isFarm(kind) && this.farms.length) continue
      const ink =
        kind === 'parking'
          ? '#b2baca'
          : kind === 'pitch'
            ? '#81c29d'
            : isFarm(kind)
              ? '#cec585'
              : kind === 'track' || kind === 'playground'
                ? '#dbac8a'
                : kind === 'swimming_pool' || kind === 'pond'
                  ? '#6baabc'
                  : '#cdc9bf'
      c.fillStyle = ink + (this.satellite ? '43' : '92')
      c.fill(path, 'evenodd')
      c.strokeStyle = '#59634559'
      c.lineWidth = 1
      c.stroke(path)
    }
    this.covers = []
    if (!this.relief && this.zoom >= 2)
      for (const t of this.route.atlas.local) {
        if (!t.covers) continue
        const left = ox - (w * 0.5) / ratio,
          top = oz - (h * 0.5) / ratio
        for (const [u, v, angle, dm, run] of t.covers.inBox(left, top, 2 * ox - left, 2 * oz - top)) {
          const a = (angle * Math.PI) / 32767,
            s = Math.sin(a),
            co = Math.cos(a)
          const path = new Path2D()
          for (const [i, j] of [
            [-1, -1],
            [-1, 1],
            [1, 1],
            [1, -1],
          ]) {
            path.lineTo(
              x(u * 0.125 + 0.05 * (dm * i * s + run * j * co)),
              z(v * 0.125 + 0.05 * (-dm * i * co + run * j * s)),
            )
          }
          path.closePath()
          this.covers.push({ path, width: dm * 0.1, length: run * 0.1 })
          c.strokeStyle = this.satellite ? '#fafef9c0' : '#456770a8'
          c.fillStyle = '#fcfffb61'
          c.fill(path)
          c.setLineDash([3, 3])
          c.lineWidth = 0.86
          c.stroke(path)
          c.setLineDash([])
        }
      }
    this.sites = []
    for (const t of tiles) {
      for (const b of this.route.atlas.online.buildings(t)) {
        const p = b[0]
        if (outside(x(p[0] * 0.5), z(p[1] * 0.5), 200 * ratio)) continue
        const path = new Path2D()
        for (let i = 0; i < p.length; i += 2) path.lineTo(x(p[i] * 0.5), z(p[i + 1] * 0.5))
        path.closePath()
        for (const hole of b[8] ?? []) {
          path.moveTo(x(hole[0] * 0.5), z(hole[1] * 0.5))
          for (let i = 2; i < hole.length; i += 2) path.lineTo(x(hole[i] * 0.5), z(hole[i + 1] * 0.5))
          path.closePath()
        }
        const deck = deckFor(p)
        c.fillStyle = deck
          ? '#c8a177'
          : b[6] === 3
            ? this.satellite
              ? '#a5d0ffb0'
              : '#a8c8dc'
            : this.satellite
              ? '#cad4da58'
              : b[3] === 8
                ? '#77a5a0'
                : b[3] === 9
                  ? '#a8beb3'
                  : b[3] === 4
                    ? '#97a7ab'
                    : b[3] === 1
                      ? '#acb3af'
                      : '#c7c8c0'
        c.fill(path)
        if (ratio > 0.56) {
          c.lineWidth = 0.7
          c.strokeStyle = this.satellite ? '#fff9' : '#818d898a'
          c.stroke(path)
        }
        this.sites.push({ path, building: b, deck })
      }
    }
    this.bridges = []
    this.streets = []
    const roads = (list: (Road | Bridge)[], bridge: boolean) => {
      for (const link of list) {
        const [line, width] = link
        if (!bridge && width > 0 && width <= 3 && !link[2] && !link[3] && !link[4] && !(link as Road)[6])
          continue
        const wide = width < 0 ? 1 : Math.max(0.8, width * ratio)
        const path = new Path2D()
        let visible = false
        for (let i = 2; i < line.length; i += 2) {
          const a = x(line[i - 2]),
            b = z(line[i - 1]),
            d = x(line[i]),
            e = z(line[i + 1])
          if (
            Math.max(a, d) < -wide ||
            Math.min(a, d) > w + wide ||
            Math.max(b, e) < -wide ||
            Math.min(b, e) > h + wide
          )
            continue
          path.moveTo(a, b)
          path.lineTo(d, e)
          visible = true
        }
        if (!visible) continue
        if (bridge) this.bridges.push({ path, road: link as Bridge, width: wide })
        if (!bridge && ((link as Road)[6] || (link as Road)[7]) && this.zoom >= 2)
          this.streets.push({ path, road: link as Road, width: wide })
        const verified = bridge && (link as Bridge)[7]
        c.lineWidth = wide + (bridge ? 2 : 1.3)
        c.strokeStyle = bridge ? '#354e584f' : '#7c8d8542'
        c.stroke(path)
        c.lineWidth = wide
        c.strokeStyle = verified
          ? this.satellite
            ? '#cdbcecdd'
            : '#d3c9e1'
          : this.satellite
            ? '#f9fffa77'
            : width < 0
              ? '#6e7c7b'
              : width < 3
                ? '#ffffffbf'
                : '#faf9f4'
        c.stroke(path)
      }
    }
    for (const t of tiles) {
      roads(t.streets, false)
      roads(t.crossings, true)
    }
    this.trails = []
    if (this.zoom >= 2)
      for (const t of tiles)
        for (const trail of t.trails) {
          const [, , kind, , dm, line] = trail
          const path = new Path2D(),
            width = Math.max(0.82, dm * 0.1 * ratio)
          let visible = false
          for (let i = 2; i < line.length; i += 2) {
            const a = x(line[i - 2] * 0.1),
              b = z(line[i - 1] * 0.1),
              u = x(line[i] * 0.1),
              v = z(line[i + 1] * 0.1)
            if (
              Math.max(a, u) < -width ||
              Math.min(a, u) > w + width ||
              Math.max(b, v) < -width ||
              Math.min(b, v) > h + width
            )
              continue
            path.moveTo(a, b)
            path.lineTo(u, v)
            visible = true
          }
          if (!visible) continue
          c.strokeStyle = kind === 'cycleway' ? '#7e516b9c' : '#6b656a77'
          c.lineWidth = width + 1.1
          c.stroke(path)
          c.lineWidth = width
          c.strokeStyle = kind === 'cycleway' ? '#f0b7ad' : '#fffaf2cf'
          c.stroke(path)
          this.trails.push({ path, trail, width })
        }
    this.branches = []
    if (this.zoom >= 2)
      for (const tile of tiles)
        for (const arm of tile.arms) {
          const [, , , dm, coords] = arm
          const a = x(coords[0] * 0.1),
            b = z(coords[1] * 0.1)
          if (outside(a, b, ratio * 53)) continue
          const path = new Path2D()
          path.moveTo(a, b)
          for (let i = 2; i < coords.length; i += 2) path.lineTo(x(coords[i] * 0.1), z(coords[i + 1] * 0.1))
          const width = Math.max(2, dm * 0.1 * ratio)
          c.lineWidth = width + 1.4
          c.strokeStyle = this.satellite ? '#d7edffb6' : '#f8ffffe8'
          c.stroke(path)
          c.lineWidth = width
          c.strokeStyle = this.satellite ? '#224c7fac' : '#a8bfd5'
          c.stroke(path)
          c.lineWidth = clamp(ratio, 1.45, 2.45)
          c.strokeStyle = this.satellite ? '#86cbff' : '#4d729b'
          c.stroke(path)
          this.branches.push({ path, arm, width })
        }
    this.trees = []
    if (this.zoom >= 3)
      for (const tile of tiles) {
        if (!tile.crowns) continue
        c.fillStyle = this.satellite ? '#9bdf7869' : '#4b916a66'
        for (const packed of tile.crowns) {
          const px = x(tile.x + (packed & 4095)),
            pz = z(tile.z + ((packed >>> 12) & 4095))
          if (outside(px, pz, 8)) continue
          const height = (packed >>> 24) & 31
          c.beginPath()
          c.arc(px, pz, clamp((1.2 + (packed >>> 29) * 0.27) * ratio, 1.6, 10), 0, Math.PI * 2)
          c.fill()
          this.trees.push({ x: px, y: pz, height })
        }
      }
    this.inventoryTrees = []
    if (this.zoom >= 3)
      for (const tile of tiles) {
        if (!tile.treeSurvey) continue
        c.fillStyle = this.satellite ? '#7cefd6' : '#007867'
        c.strokeStyle = this.satellite ? '#093227' : '#e6fff0'
        c.lineWidth = 1.1
        const radius = clamp(ratio * 1.18, 2.6, 5.4)
        for (const tree of tile.treeSurvey.near(ox, oz, 1.45 * range)) {
          const px = x(tree.x),
            pz = z(tree.z)
          if (outside(px, pz, 8)) continue
          c.beginPath()
          c.arc(px, pz, radius, 0, Math.PI * 2)
          c.fill()
          c.stroke()
          this.inventoryTrees.push({ x: px, y: pz, tree })
        }
      }
    this.inventoryLamps = []
    if (this.zoom >= 3)
      for (const tile of tiles) {
        if (!tile.lampSurvey) continue
        c.fillStyle = '#ffc65a'
        c.strokeStyle = '#79501d'
        c.lineWidth = 1.2
        const radius = clamp(0.98 * ratio, 2.35, 4.25)
        for (const lamp of tile.lampSurvey.near(ox, oz, 1.45 * range)) {
          const px = x(lamp.x),
            pz = z(lamp.z)
          if (outside(px, pz, 8)) continue
          c.beginPath()
          c.moveTo(px - radius, pz)
          c.lineTo(px, pz - radius)
          c.lineTo(px + radius, pz)
          c.lineTo(px, pz + radius)
          c.closePath()
          c.fill()
          c.stroke()
          this.inventoryLamps.push({ x: px, y: pz, lamp })
        }
      }
    const path = new Path2D(),
      a = this.route.index(m)
    // Use the adjacent vertices of the actual polyline to draw the centreline,
    // and a second line for the sampled, rounded steering path.
    const extent = range * 3.6 + 100
    let start = a
    while (start > 0 && this.route.at[start] > m - extent) start--
    for (let i = start; i < this.route.points.length && this.route.at[i] < m + extent + 250; i++) {
      const [px, pz] = this.route.points[i]
      path.lineTo(x(px), z(pz))
    }
    c.lineWidth = Math.max(7, 3.4 * ratio)
    c.strokeStyle = '#ffffffec'
    c.stroke(path)
    this.points = []
    let old = '',
      active = new Path2D()
    const stroke = () => {
      if (!old) return
      c.lineWidth = clamp(2.45 * ratio, 5, 14)
      c.strokeStyle = old
      c.stroke(active)
    }
    for (
      let k = Math.max(0, Math.floor((m - extent) / 5));
      k <= Math.min(Math.ceil(this.route.total / 5), Math.ceil((m + extent) / 5));
      k++
    ) {
      const s = Math.min(k * 5, this.route.total),
        p = this.point(s),
        px = x(p.x),
        pz = z(p.z)
      const next = this.colour(s)
      active.lineTo(px, pz)
      if (next !== old) {
        stroke()
        old = next
        active = new Path2D()
        active.moveTo(px, pz)
      }
      this.points.push([px, pz, s])
    }
    stroke()
    c.strokeStyle = '#142d37a1'
    c.setLineDash([4, 5])
    c.lineWidth = 1.25
    c.stroke(path)
    c.setLineDash([])
    this.supports = []
    if (this.zoom >= 2) {
      const seen = new Set<string>()
      for (const t of tiles)
        for (const [line, kind, info] of t.boundaries) {
          if (kind !== 'wire' || !info) continue
          const key = info[0] + '-' + line[0] + '-' + line[1]
          if (seen.has(key)) continue
          seen.add(key)
          c.beginPath()
          for (let i = 0; i < line.length; i += 2) {
            const px = x(line[i] * 0.5),
              py = z(line[i + 1] * 0.5)
            c.lineTo(px, py)
            if (!outside(px, py, 7)) this.supports.push({ x: px, y: py, index: i / 2, info })
          }
          c.lineWidth = 1.25
          c.strokeStyle = this.satellite ? '#ffeebbbf' : '#725b4e9c'
          c.setLineDash([6, 4])
          c.stroke()
          c.setLineDash([])
        }
      for (const point of this.supports) {
        const kind = point.info[3][point.index]
        const cx = point.x,
          cy = point.y
        c.beginPath()
        c.moveTo(cx, cy - 5)
        c.lineTo(cx + 5, cy)
        c.lineTo(cx, cy + 5)
        c.lineTo(cx - 5, cy)
        c.closePath()
        c.fillStyle = kind === 3 ? '#fff' : kind ? '#195767' : '#82562f'
        c.strokeStyle = kind === 3 ? '#82562f' : '#fff'
        c.lineWidth = 1.6
        c.fill()
        c.stroke()
      }
    }
    this.pedestrianPoints = []
    if (this.zoom >= 3)
      for (const tile of tiles)
        for (const record of tile.crosswalks) {
          const px = x(record[0]),
            pz = z(record[1])
          if (outside(px, pz, 10)) continue
          c.fillStyle = '#fff'
          c.fillRect(px - 7.5, pz - 6, 15, 12)
          c.fillStyle = record[5] ? '#3f4b81' : '#626673'
          c.fillRect(px - 6.5, pz - 5, 13, 10)
          c.fillStyle = '#fff'
          for (const k of [-4, -1, 2]) c.fillRect(px + k, pz - 3, 2, 6)
          this.pedestrianPoints.push({ x: px, y: pz, record })
        }
    this.facilities = []
    if (this.zoom >= 2)
      for (const tile of tiles)
        for (const feature of tile.features) {
          const [kind, a, b] = feature
          if (!amenities[kind] || (kind === 'bus' && feature[3] !== 'tago')) continue
          const px = x(a),
            pz = z(b)
          if (outside(px, pz, 12)) continue
          drawMarker(c, px, pz, kind)
          this.facilities.unshift({ x: px, y: pz, feature })
        }
    for (const st of this.route.stations) {
      if (Math.abs(st.at - m) > extent) continue
      const px = x(st.pos[0]),
        pz = z(st.pos[1])
      const q = this.point(st.at)
      if (st.access) {
        c.beginPath()
        for (const [a, b] of st.access.line) c.lineTo(x(a), z(b))
        c.lineWidth = 5.3
        c.strokeStyle = '#fff'
        c.stroke()
        c.lineWidth = 3
        c.strokeStyle = '#ce6913'
        c.stroke()
        const end = st.access.line.at(-1)!
        c.beginPath()
        c.moveTo(x(end[0]), z(end[1]))
      } else {
        c.strokeStyle = '#415151'
        c.beginPath()
        c.moveTo(x(q.x), z(q.z))
      }
      c.lineWidth = 1.8
      c.setLineDash([3, 4])
      c.lineTo(px, pz)
      c.stroke()
      c.setLineDash([])
      c.strokeStyle = '#fff'
      c.fillStyle = st.stamp ? '#173f34' : '#735523'
      c.lineWidth = 2
      c.beginPath()
      c.arc(px, pz, 5, 0, 2 * Math.PI)
      c.fill()
      c.stroke()
      c.font = '700 13px Pretendard,sans-serif'
      c.textAlign = 'center'
      c.lineWidth = 4
      const lx = clamp(px, 62, w - 62)
      if (px > -12 && px < w + 12) {
        const label = st.stamp ? st.stamp + '. ' + st.name : st.name + ' · 경유'
        c.strokeText(label, lx, pz - 18)
        c.fillText(label, lx, pz - 18)
      }
    }
    if (this.relief) this.elevations.annotate(c, this.zoom)
    c.fillStyle = '#183f36'
    c.strokeStyle = 'white'
    c.lineWidth = 3
    c.beginPath()
    c.arc(w / 2, h / 2, 8.75, 0, 2 * Math.PI)
    c.fill()
    c.stroke()
    c.fillStyle = '#c3ff68'
    c.beginPath()
    c.arc(w / 2, h / 2, 3.3, 0, 2 * Math.PI)
    c.fill()
    const size = document.querySelector<HTMLElement>('#scale')!
    const span = [500, 250, 100, 50, 25, 10][this.zoom]
    size.style.width = span * ratio + 'px'
    size.textContent = span + ' m'
    this.complete = this.route.atlas.ready(ox, oz)
    if (this.complete && this.deferredPick) {
      const inspect = this.deferredPick
      this.deferredPick = undefined
      inspect()
    }
  }
}
