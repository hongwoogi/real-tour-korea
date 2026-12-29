import { showRoadCheck, type RoadCheck } from './road-check'
import { compareWidths, widthLabel } from './widths'
import { compareLegs, diagramTotal, type Diagrams } from './leg-comparison'
import { attachTrackFiles } from './track-file'
import { compareForks, courseEvidence, type CourseEvidence } from './course-evidence'
import { useOnlineBuildings } from './addresses'
import './accuracy.css'
import {
  createElement,
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Bike,
  Layers,
  Plus,
  Minus,
  MapPin,
  Eye,
  Download,
} from 'lucide'
import proj4 from 'proj4'
import { clamp, Route, regions } from './route'
import { elevationChart } from './chart'
import { AuditMap, status, lineColours } from './audit-map'

const icons = {
  ArrowRight,
  ArrowUpRight,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Bike,
  Layers,
  Plus,
  Minus,
  MapPin,
  Eye,
  Download,
}
document
  .querySelectorAll<HTMLElement>('[data-symbol]')
  .forEach((i) => i.replaceWith(createElement(icons[i.dataset.symbol as keyof typeof icons])))
const get = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const set = (id: string, content: string) => {
  get(id).textContent = content
}
const select = (id: string) => get<HTMLSelectElement>(id)
const button = (id: string) => get<HTMLButtonElement>(id)
type Road = [
  number,
  number,
  string,
  string,
  number | null,
  string,
  string | null,
  number,
  number[],
  [number, number, number, number, number, string, number],
]
const tracks = ['bikem', 'platoon', 'sprocketry', 'gpsroute'] as const
type Metric =
  | 'oneOfFour'
  | 'twoOfFour'
  | 'threeOfFour'
  | 'fourOfFour'
  | 'osm'
  | (typeof tracks)[number]
  | 'official'
  | 'any'
  | 'majority'
  | 'all'
type Stats = { within: number[]; max: number }
type Reference = 'mois' | 'bike' | 'osm'
type StationCheck = {
  gpx: number[]
  reference: Reference
  offsets: Record<Reference, number>
  node?: number
  osmName?: string
  shift: number
}
const references = { mois: '공공데이터', bike: '공식 지도', osm: 'OSM' }
type Report = CourseEvidence & {
  roadCheck: RoadCheck
  diagrams: Diagrams
  registry: {
    total: number
    matched: number
    entries: ({ name: string; id: number; course: string; address: string; kind: string } | null)[]
  }
  fourth: {
    markers: number
    north: number
    south: number
    spaced: number
    intervals: { station: number; n: number; min: number; max: number; within10: number }[]
    unresolved: number[][]
  }
  rider: {
    oneOfFour: Stats
    twoOfFour: Stats
    any: Stats
    majority: Stats
    lane: number
    track: number
    noFoot: number
  }
  safety: {
    lines: number
    vertices: number
    matched: number
    matchedVertices: number
    maxMatchedMm: number
    portalLines: number
  }
  geometry: { geodesic: number; projected3D: number; geodesic3D: number }
  length: number
  smoothed: number
  samples: number
  step: number
  projectionOrigin: number[]
  height: { n: number; mean: number; p95: number }
  summary: Record<Metric, Stats>
  profiles?: {
    pairs: number
    close: number
    records: {
      n: number
      mean: number
      p95: number
      over15: number
      ranked: { at: number; offset: number; gpx: number; model: number; delta: number }[]
    }[]
  }
  sections: {
    start: number
    end: number
    guide: number
    metres: number
    continuous: { metres: number; startOffset: number; endOffset: number } | null
    within10: Record<Metric, number>
  }[]
  columns: string[]
  checks: {
    metres: number
    reverse: Stats
    parts: (number | null)[]
    portalWithin10cm: number
    markerOffsets: number[]
  }[]
  stationOffsets: number[]
  stationChecks: StationCheck[]
  coverage: Record<string, number>
  spots: number[][]
}
const kinds: Record<string, string> = {
  sidepath: '추정 연결로',
  trunk: '간선도로',
  trunk_link: '간선 연결로',
  cycleway: '자전거길',
  residential: '생활도로',
  tertiary: '일반도로',
  tertiary_link: '연결로',
  primary: '간선도로',
  secondary: '일반도로',
  unclassified: '일반도로',
  track: '농로',
  service: '진입로',
  footway: '보행로',
  path: '통행로',
  pedestrian: '보행로',
  plaza: '출발 광장',
  living_street: '생활도로',
}
const surfaces: Record<string, string> = {
  asphalt: '아스팔트',
  concrete: '콘크리트',
  wood: '목재',
  paving_stones: '보도블록',
  paved: '포장',
  gravel: '자갈',
  dirt: '흙',
  fine_gravel: '잔자갈',
}
const alternatives: [number, string, string][] = [
  [
    358,
    '정서진 횡단부',
    '아라 자전거길에서 정서진남로를 가로지릅니다. 교차점에는 지도 좌표를 사용했고 차선과 표시, 조명은 추정했습니다.',
  ],
  [
    1750,
    '경인항대로',
    '경인항대로와 정서진7로가 만나는 곳에서 신호가 표시된 OSM 자전거 횡단로를 따라갑니다. 네 GPX 모두와 차이가 있어 실제 신호와 통행은 현장에서 확인해야 합니다.',
  ],
  [
    6680,
    '백석대교',
    '아라뱃길을 지나는 백석대교의 양방향 선형입니다. 교량 아래의 선박 통항 높이를 참고했습니다. 상판 높이와 주탑 부재는 추정했습니다.',
  ],
  [
    10123,
    '아라마루 전망대',
    '수로 평상 수위는 EL 2.70 m입니다. 반대편 전망대는 OSM 원형 보행로 중심에 지름 46 m, 보행 폭 3 m, 수면 위 높이 45 m로 배치했습니다.',
  ],
  [
    10432,
    '아라폭포',
    '북쪽 산책로와 인공폭포의 경계는 OSM을 따르고, 인천투어에서 상단 폭 40 m와 하단 폭 150 m, 높이 45 m를 확인했습니다. 두 단의 높이 배분은 추정했습니다.',
  ],
  [
    28140,
    '한강 전망쉼터',
    '두 쉼터의 굴곡은 OSM 쉼터 윤곽을 따릅니다. 두 곳의 벤치 16개는 OSM 위치를 따릅니다. 바닥, 난간과 거치대는 추정 배치입니다.',
  ],
  [
    29552,
    '안양천교',
    '2025년 개통 자료를 반영했습니다. 전체 폭 9.5 m에 자전거도로 4 m, 중앙분리대 1 m, 보행로 3 m, 난간부 1.5 m입니다. OSM 두 구간의 폭 기록은 3 m입니다.',
  ],
  [
    33718.93,
    '여의도',
    '공식 지도와 OSM의 여의도 표지는 서로 약 9 m 거리입니다. 두 표지와 3 km 이상 떨어진 2024년 파일의 좌표를 공식 지도 좌표로 갱신했습니다.',
  ],
  [
    36500,
    '한강 남단',
    '여의도와 광나루를 지나는 한강 남단이 본선입니다. 뚝섬은 북단에서 별도로 방문할 수 있습니다. 충주댐은 종주 요건에서 제외됩니다.',
  ],
  [
    42844,
    '잠수교 남단',
    '잠수교를 건너지 않고 한강 남단을 따릅니다. 2026년 8월 신호등 위치 2건을 대조했으며 10월 이후 보행전용교 공사 현장과 다를 수 있습니다. 지도를 확대해 남색 횡단보도를 누르면 관리번호와 주행선까지의 거리를 볼 수 있습니다.',
  ],
  [
    51015,
    '탄천 합류부',
    '공사 중으로 표시된 길을 제외하고 연결된 자전거길로 우회했습니다. 이 지점은 바이크매거진과 Platoon의 선에서 330 m 이상 떨어져 있지만, 2025년 10월 수정된 Sprocketry 경로와는 2 m 이내입니다. 공사 상태는 바뀔 수 있습니다.',
  ],
  [
    54274,
    '서울시 가로수',
    '서울시 가로수 좌표와 수종을 반영했습니다. 지도를 확대해 청록색 점을 누르면 수종과 추정 높이의 출처를 볼 수 있습니다.',
  ],
  [
    60778,
    '암사고개',
    '서울시 표고점과 등고선을 적용한 한강 남측 암사고개입니다. 지형 높이를 켜고 주황색 점을 누르면 주행면 고도에 반영한 표고점을 볼 수 있습니다.',
  ],
  [
    84719,
    '북한강철교',
    '목재 노면이 표시된 옛 철교를 건넙니다. 자전거길 폭 기록과 별개로 난간과 트러스를 포함한 교량 상판을 넓혔습니다.',
  ],
  [
    200355,
    '탄금대 연결로',
    '공식 지도에서 남한강과 새재 사이가 끊기는 구간입니다. 게임에서는 목행교 남단에서 탄금대로 이어진 도로를 채택하고 바이크매거진과 Platoon의 GPX로 대조했습니다.',
  ],
  [
    198705,
    '충주 목행교',
    '공식 남한강 안내에 나오는 목행교를 지나 탄금대로 이어집니다. 공식 지도 선에서 누락된 연결부는 OSM 도로망을 따릅니다.',
  ],
  [
    219040,
    '충주 팔봉로',
    '다리를 건너는 네 GPX의 위치가 현재 축 양쪽으로 갈립니다. 위성 영상에서 물 위의 밝은 띠와 가까운 OSM 다리의 축을 유지했습니다.',
  ],
  [
    225830,
    '원통교',
    '중원대로 서쪽 포장면을 따라 새재 자전거길을 잇습니다. 공식 선과 네 GPX에 가까운 추정 구간입니다. 도로 원본은 연결부 주변의 지도입니다. 현장 통행 여부는 확인되지 않았습니다.',
  ],
  [
    225942.02,
    '원통마을',
    '국토교통부 자료와 충주시 버스정보시스템의 원통마을 정류장입니다. 지도를 확대해 파란 버스 표시를 누르면 원본 번호와 경로까지의 거리를 볼 수 있습니다.',
  ],
  [
    243106.99,
    '행촌교차로',
    '오천자전거길 인증센터로 가는 향교로의 분기점입니다. 직선거리로 가장 가까운 지점은 본선을 따라 약 1.35 km 더 올라간 뒤입니다. 이 분기점에서는 국토종주 스탬프를 받지 않습니다.',
  ],
  [
    248274.33,
    '이화령',
    '공식 새재길에 소개된 해발 548 m를 고갯마루의 기준으로 삼고 앞뒤 경사를 조정했습니다.',
  ],
  [
    269535,
    '문경대로',
    '진남1길에서 문경대로로 합류합니다. 도로 원본의 진행 방향을 확인해, 오른쪽 분리 자전거길에 자전거를 놓았습니다. 차도와 자전거길의 폭은 추정했습니다.',
  ],
  [
    271510,
    '문경 불정교',
    '2024년 9월 촬영된 새재자전거길 우회전 표지와 두 GPX를 따라 불정교 끝에서 오른쪽으로 꺾습니다. 문경대로 옆 별도 자전거길을 지납니다.',
  ],
  [
    273570.843,
    '문경 가열1길',
    '2024년 9월 사진의 임시 새재자전거길 직진 표지와 바이크매거진·Sprocketry의 GPX를 따라 강변을 직진합니다. 현재 통행 여부는 확인되지 않았습니다.',
  ],
  [
    274760,
    '문경 별암교',
    '교량 조서의 별암교 구교·신교는 길이가 각각 150 m, 151 m인 6경간 교량입니다. 하나의 지도 중심선을 기준으로 양쪽의 폭을 합해 그렸습니다.',
  ],
  [
    275525.454,
    '문경 영강',
    '위성 기반 수면 분류와 근적외선 자료로 보완한 하천입니다. 지도에서 물을 누르면 경계의 출처를 볼 수 있습니다. 하천의 실제 폭과 수위는 계절에 따라 달라집니다.',
  ],
  [
    409258.014,
    '사문진교',
    '낙동강 자전거길의 강변 굽이를 지나는 경로입니다. 공식 지도와 세 GPX를 확인해 사문진교로 이어지는 짧은 연결로에서 강변 길로 고쳤습니다.',
  ],
  [
    487410,
    '박진교',
    '기존 도로 좌표는 두고 강을 건너는 3D 도로를 보정했습니다. 두 끝을 이은 직선에서 오른쪽 5.25 m에 상판 중심을 놓았습니다. 자세한 근거는 국가 도로망과 교량 검증 표에서 볼 수 있습니다.',
  ],
  [
    425835.031,
    '달성보',
    '달성보를 가로지르는 길과 강변을 따르는 길이 갈립니다. 게임은 동쪽 강변에서 보를 바라보며 지나갑니다.',
  ],
  [
    456451.129,
    '합천창녕보 북쪽',
    '바이크매거진과 OSM의 낙동강자전거길이 지나는 무심사·제방 쪽을 택했습니다. Platoon과 Sprocketry는 동쪽 장천우회길을 경유합니다.',
  ],
  [
    458854.08,
    '합천창녕보',
    '세 GPX 중 두 개가 인증센터 표지에서 15 m 이내로 접근합니다. 게임에서는 보를 건너는 본선에서 진입로가 갈라지는 곳에 스탬프를 배치했습니다.',
  ],
  [
    533404.129,
    '수산대교',
    '진산대로 오른쪽 방호울타리 밖 통로로 이동합니다. 총폭과 차도 폭은 교량 조서에서 확인했습니다. 통로의 너비와 포장, 가로등 위치는 추정입니다.',
  ],
  [
    543582.031,
    '밀양 방향',
    '수산대교 이후 밀양·삼랑진 방면의 북쪽 강변을 따릅니다. 반대편 강변을 지나는 GPX와 차이가 납니다.',
  ],
  [
    590805.031,
    '부산 구포역',
    '부산 도시철도 3호선의 고가 선로와 구포역이 지나가는 구간입니다. 역사의 외곽선과 두 선로의 좌표를 맞추고 하부 통로를 열었습니다.',
  ],
  [
    603204.031,
    '낙동강 하굿둑',
    '낙동강 하굿둑을 건너 을숙도에 도착합니다. 끝 지점은 완주 광장과 게임용 스탬프가 있는 곳입니다.',
  ],
]

async function file(name: string) {
  const r = await fetch('./' + name, name === 'route.json' ? { cache: 'no-cache' } : undefined)
  if (!r.ok) throw Error(name + ' missing')
  return r
}
async function deviations(path = 'deviations.bin') {
  const r = await file(path)
  const stream = r.body!.pipeThrough(new DecompressionStream('gzip'))
  return new Uint16Array(await new Response(stream).arrayBuffer())
}
const km = (m: number, digits = 2) => (m / 1000).toFixed(digits)
const format = (d: number) => (d >= 1000 ? km(d) + ' km' : d.toFixed(1) + ' m')
const pct = (d: number) => d.toFixed(2) + '%'
const data = (key: string) => file(key + '.json').then((r) => r.json())
async function main() {
  const [geo, context, ways, raw, report, centre] = await Promise.all([
    data('route'),
    data('context'),
    data('ways'),
    data('roads') as Promise<Road[]>,
    data('audit') as Promise<Report>,
    deviations(),
  ])
  const route = new Route(geo, context, ways)
  if (
    Math.abs(report.length - route.total) > 0.01 ||
    report.columns.join(',') !== 'osm,bikem,platoon,official,sprocketry,gpsroute' ||
    centre.length !== report.samples * report.columns.length
  )
    throw Error('inconsistent audit')
  const toGPS = proj4(
    '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs',
    'EPSG:4326',
  )
  const graph = get<HTMLCanvasElement>('graph')
  const seek = get<HTMLInputElement>('seek')
  const jump = get<HTMLInputElement>('jump')
  const marks = select('stations')
  const query = new URLSearchParams(location.search)
  const roadPanel = get<HTMLDetailsElement>('roads')
  let checkRoads = query.has('roads')
  let comparison = query.has('compare')
  let directory = query.has('directory')
  let legView = query.get('legs')
  let widthView = query.get('widths')
  const files = get<HTMLDetailsElement>('exports')
  const basis = select('basis')
  basis.value = query.has('guide') || query.get('basis') === 'guide' ? 'guide' : 'line'
  const guided = () => basis.value === 'guide'
  const value = (s: number) => (guided() ? route.guide(s) : s / 1000)
  const metres = (km: number) => (guided() ? route.fromGuide(km) : km * 1000)
  const names = [
    '채택한 OSM 도로',
    '바이크매거진 GPX',
    'Platoon Cycles GPX',
    'Sprocketry GPX',
    'GPS Route Site',
    '공식 지도 선',
  ]
  const distances = (s: number, samples = delta) => {
    const i =
      report.columns.length *
      Math.min(report.samples - 1, s >= route.total - 0.01 ? report.samples - 1 : Math.round(s / report.step))
    const a = samples[i + 1] * 0.1,
      b = samples[i + 2] * 0.1,
      c = samples[i + 4] * 0.1
    const lo = Math.min(a, b, c),
      hi = Math.max(a, b, c)
    const middle = Math.max(Math.min(a, b), Math.min(c, Math.max(a, b))),
      d = samples[i + 5] * 0.1
    return {
      osm: samples[i] * 0.1,
      bikem: a,
      platoon: b,
      official: samples[i + 3] * 0.1,
      sprocketry: c,
      gpsroute: d,
      any: lo,
      majority: middle,
      all: hi,
      oneOfFour: Math.min(lo, d),
      twoOfFour: clamp(d, lo, middle),
      threeOfFour: clamp(d, middle, hi),
      fourOfFour: Math.max(hi, d),
    }
  }
  const initial = query.get('layer')
  let layer: Metric = Array.from(select('layer').options).some((o) => o.value === initial)
    ? (initial as Metric)
    : 'twoOfFour'
  select('layer').value = layer
  const colour = (s: number) => lineColours[status(distances(s)[layer])]
  let m = 0,
    revision = 0,
    pending = 0,
    frame = 0
  const updateDownload = attachTrackFiles(route, report.projectionOrigin, toGPS, () => m)
  const map = new AuditMap(get('inspectMap'), route, colour, update)
  const ride = button('rider')
  let alternate: typeof centre | undefined
  let delta = centre
  ride.onclick = async () => {
    ride.disabled = true
    try {
      if (!alternate) {
        ride.textContent = '읽는 중…'
        const positions = await deviations('rider.bin')
        if (positions.length !== centre.length) throw Error('Bad rider samples')
        alternate = positions
      }
      map.rider = !map.rider
      delta = map.rider ? alternate : centre
      ride.setAttribute('aria-pressed', String(map.rider))
      ride.textContent = '자전거 위치'
      update(m)
    } catch {
      ride.textContent = '위치 다시 읽기'
    } finally {
      ride.disabled = false
    }
  }
  const online = button('online')
  const showLayer = () => {
    const overlay = route.atlas.online
    online.setAttribute('aria-pressed', String(overlay.enabled))
    const text =
      overlay.state === 'online'
        ? '행안부 · 주변 ' + overlay.count.toLocaleString() + '개'
        : overlay.state === 'unavailable'
          ? '연결 실패 · 내장 지도 표시'
          : overlay.enabled
            ? '주변 건물 조회 중'
            : '내장 지도 표시'
    set('buildingStatus', text)
  }
  route.atlas.setOnline(useOnlineBuildings())
  route.atlas.onBuildings = () => {
    showLayer()
    map.draw(m)
  }
  online.onclick = () => {
    route.atlas.setOnline(!route.atlas.online.enabled)
    showLayer()
    update(m)
  }
  showLayer()
  function position() {
    const p = map.point(m)
    const [lon, lat] = toGPS.forward([report.projectionOrigin[0] + p.x, report.projectionOrigin[1] - p.z])
    const link = route.link(m)
    const [
      ,
      id,
      name,
      kind,
      width,
      material,
      segregated,
      lanes,
      ,
      [side, both, oneway, explicit, noFoot, bike],
    ] = last(m)
    const region = route.section(m),
      type = kinds[kind] || kind
    set('region', regions[region] + ' · 안내 ' + route.guide(m).toFixed(2) + ' km')
    set('way', link.deck?.name || link.name || name || type)
    set('metres', km(m, 3) + ' km')
    set('alt', route.elevation(m).toFixed(1) + ' m')
    const incline = route.grade(m)
    set('grade', (incline >= 0.05 ? '+' : '') + (Math.abs(incline) < 0.05 ? '0.0' : incline.toFixed(1)) + '%')
    const road = link.structure === 2 ? '터널' : link.structure === 1 ? '교량' : type
    const pavement = surfaces[material] || '재질 추정'
    const estimated = (route.half(m) * 2).toFixed(1)
    const susan = link.name === '수산대교' ? route.susan?.record : undefined
    const sectionData = link.deck
    const method = {
      red: '양쪽 붉은 갓길',
      edge: '가장자리 흰 선',
      plain: '좁은 갓길',
      posts: '양쪽 분리봉',
      oneway: '우측 분리봉',
      double: '양쪽 흰 겹선',
      divided: '중앙분리대와 왕복 4차로',
    }
    const label = sectionData
      ? '교량대장 ' +
        (sectionData.paint === 'divided' ? '128665·716742' : sectionData.id) +
        ' · 총폭 ' +
        sectionData.width +
        ' m · 유효 폭 ' +
        sectionData.effective +
        ' m · ' +
        sectionData.spans +
        '경간 · ' +
        method[sectionData.paint] +
        ' 추정'
      : link.name === '팔당대교'
        ? '교량대장 115727 · 총폭 24 m · 유효 폭 18 m · 18경간 · OSM 자전거길 3 m'
        : susan
          ? '수산대교 총폭 ' + susan.width + ' m · 차도 ' + susan.road + ' m · 오른쪽 분리 통로 폭 추정'
          : link.name === '안양천교'
            ? 'OSM ' + width + ' m · 개통 자료 4 m · 전체 9.5 m'
            : width
              ? '기록 폭 ' + width + ' m'
              : '폭 추정'
    const trackType = ['', '자전거 차로', '분리 자전거길', '자전거 겸용'][Math.abs(side)]
    const placement = both ? '양쪽' : side === 0 ? '' : side > 0 ? '오른쪽' : '왼쪽'
    const lane =
      side && kind !== 'cycleway'
        ? (sectionData ? 'OSM ' : '') + (explicit ? placement + ' ' : '') + trackType
        : ''
    const walk = noFoot ? '보행 금지 표시' : kind === 'footway' && !bike ? '자전거 허용 정보 없음' : ''
    get('roadInfo').dataset.restricted = String(!!walk)
    set(
      'lineMode',
      map.rider
        ? '자전거 위치 기준 · 중심선에서 ' +
            (route.rideOffset(m) < 0 ? '왼쪽 ' : '오른쪽 ') +
            Math.abs(route.rideOffset(m)).toFixed(2) +
            ' m'
        : '게임 중심선 기준',
    )
    const record = route.context.dodong
    const tube =
      record && record.cycle === id
        ? '터널 현황조서 ' +
          record.length +
          ' m · 지도 자전거길 ' +
          (record.end - record.start).toFixed(1) +
          ' m · 차도 유효폭 ' +
          record.carriageway +
          ' m'
        : ''
    const walks = route.context.crosswalks
    const along = walks?.along.find((t) => t.start <= m && t.end >= m)
    const crossing = along
      ? [
          (along.mode === 'cycle' ? '자전거 횡단 구간' : '횡단보도') +
            (along.control === 'traffic_signals' ? ' (신호등)' : ''),
          along.city.length ? '서울시 위치 ' + along.city.length + '건 대조 (2026. 8.)' : '',
        ]
          .filter(Boolean)
          .join(' · ')
      : walks?.across.some((t) => Math.abs(t.at - m) < 2)
        ? '서울시 횡단보도 · 보행로 연결 (2026. 8.)'
        : ''
    const sidewalk =
      id === 579439111
        ? '보행로는 2015년 사진 참고 · 고도는 Copernicus로 보정'
        : segregated === 'yes' || link.segregated
          ? '보행 분리'
          : ''
    const bank =
      m >= 3050 && m <= 14500
        ? '수로 평상 수위 2.70 m와 물가 지형을 이용한 추정 고도'
        : (m >= 132960 && m <= 133740) ||
            (m >= 164520 && m <= 165470) ||
            (m >= 212860 && m <= 213640) ||
            (m >= 543790 && m <= 544930)
          ? 'Copernicus 강변 지형으로 보정한 추정 고도'
          : m >= 484584 && m <= 484856
            ? '박진고개 절개면 · 노면 높이와 방호시설 크기는 추정'
            : ''
    set(
      'roadInfo',
      [
        road,
        crossing,
        pavement,
        widthLabel(route, m),
        oneway ? (susan ? '차도 기준 일방통행' : '일방통행') : '',
        lane,
        walk,
        lanes ? lanes + '차로' : '',
        sidewalk,
        label,
        '주행면 ' + estimated + ' m',
        tube,
        bank,
      ]
        .filter(Boolean)
        .join(' · '),
    )
    const d = distances(m)
    get('distances').replaceChildren()
    ;[d.osm, d.bikem, d.platoon, d.sprocketry, d.gpsroute, d.official].forEach((v, i) => {
      const dt = document.createElement('dt'),
        dd = document.createElement('dd')
      dt.textContent = names[i]
      dd.textContent = format(v)
      dd.className = status(v)
      get('distances').append(dt, dd)
    })
    const osm = get<HTMLAnchorElement>('osm')
    osm.firstChild!.textContent = id < 0 ? '주변 원본 지도 ' : '도로 원본 '
    osm.href =
      id > 0
        ? 'https://www.openstreetmap.org/way/' + id
        : 'https://www.openstreetmap.org/#map=19/' + lat + '/' + lon
    const ll = lat.toFixed(6) + ',' + lon.toFixed(6)
    get<HTMLAnchorElement>('street').href = 'https://map.kakao.com/link/roadview/' + ll
    set('coords', lat.toFixed(6) + '° N   ·   ' + lon.toFixed(6) + '° E')
    get<HTMLAnchorElement>('preview').href =
      './?tour=' + m.toFixed(2) + (route.atlas.online.enabled ? '' : '&offline')
    const nearby = route.stations.findIndex((s) => Math.abs(s.at - m) < 0.55)
    const near = nearby !== -1
    const st = near ? route.stations[nearby] : (route.stamps.find((s) => s.at >= m) ?? route.stamps.at(-1)!)
    const index = near ? nearby : route.stations.indexOf(st)
    const stampLabel = st.stamp ? st.name : '경유지 · ' + st.name
    marks.value = directory && !northDetails.hidden ? 'north' : near ? String(index) : ''
    set(
      'stamp',
      (near ? '' : '다음 스탬프 · ') +
        stampLabel +
        (near
          ? ' · ' +
            references[report.stationChecks[index].reference] +
            ' 표지까지 ' +
            format(report.stationOffsets[index])
          : '까지 ' + format(Math.max(0, st.at - m))),
    )
    if (near && st.access)
      set(
        'stamp',
        stampLabel +
          ' · 진입로 ' +
          format(st.access.metres) +
          ' · 표지까지 남은 간격 ' +
          format(st.access.gap),
      )
    const entry = report.registry.entries[index]
    get('centreAddress').hidden = !near
    if (near)
      set(
        'centreAddress',
        entry
          ? entry.course +
              ' · ' +
              entry.kind +
              ' · ' +
              entry.address +
              ' (수자원공사 2026. 9.)' +
              (st.stamp ? '' : ' · 본선 스탬프 제외')
          : '팔당대교는 구간 구분을 위한 게임 경유지입니다.',
      )
    seek.value = String(m)
    seek.setAttribute('aria-valuetext', km(m, 3) + ' km')
    if (document.activeElement !== jump) jump.value = value(m).toFixed(3)
    jump.max = value(route.total).toFixed(3)
    jump.setAttribute('aria-label', (guided() ? '공식 안내' : '경로 중심선') + ' 거리, 킬로미터')
    button('prev').disabled = m === 0
    button('next').disabled = m === route.total
    const pair = route.overpasses.find(([a, b]) => Math.min(Math.abs(m - a), Math.abs(m - b)) <= 25)
    const deck = button('changeDeck')
    deck.hidden = !pair
    if (pair) {
      const [a, b] = pair,
        onTop = Math.abs(a - m) < Math.abs(b - m)
      const height = route.elevation(a) - route.elevation(b)
      deck.textContent =
        (onTop ? '아래쪽 길' : '교량 상판') + ' 보기 · 높이 차 약 ' + height.toFixed(1) + ' m'
      deck.onclick = () => update(onTop ? b : a)
    }
    const closest = alternatives.findIndex(([s]) => Math.abs(s - m) < 125)
    Array.from(get('choices').children).forEach((node, i) => node.classList.toggle('active', i === closest))
    set(
      'reason',
      closest < 0
        ? '위 지점 중 하나를 선택하면 그곳의 경로 선택 이유를 볼 수 있습니다.'
        : alternatives[closest][2],
    )
    selectFork(m)
    map.draw(m)
    elevationChart(graph, route, m, false, colour)
    return p
  }
  function last(s: number) {
    let a = 0,
      b = raw.length
    while (b - a > 1) {
      const mid = (a + b) >> 1
      if (raw[mid][0] <= s) a = mid
      else b = mid
    }
    return raw[a]
  }
  function update(s: number, scroll = false) {
    m = clamp(Number.isFinite(s) ? s : 0, 0, route.total)
    if (scroll || marks.value !== 'north') northDetails.hidden = true
    if (scroll) {
      checkRoads = false
      comparison = false
      directory = false
      legView = null
      widthView = null
      get('inspectMap').scrollIntoView({ block: 'center' })
    }
    cancelAnimationFrame(frame)
    clearTimeout(pending)
    const seq = ++revision
    frame = requestAnimationFrame(() => {
      const p = position()
      updateDownload()
      get('loading').hidden = route.atlas.ready(p.x, p.z)
      pending = window.setTimeout(async () => {
        history.replaceState(
          null,
          '',
          '?m=' +
            m.toFixed(2) +
            (checkRoads
              ? '&roads'
              : directory
                ? '&directory' + (northDetails.hidden ? '' : '&ttukseom')
                : widthView !== null
                  ? '&widths=' + encodeURIComponent(widthView)
                  : legView !== null
                    ? '&legs=' + encodeURIComponent(legView)
                    : comparison
                      ? '&compare'
                      : files.open
                        ? '&export'
                        : '') +
            (layer === 'twoOfFour' ? '' : '&layer=' + layer) +
            (guided() ? '&basis=guide' : '') +
            (map.rider ? '&rider' : '') +
            (map.relief ? '&terrain' : '') +
            (route.atlas.online.enabled ? '' : '&offline'),
        )
        try {
          const pendingMap = route.atlas.neighbourhood(p.x, p.z)
          showLayer()
          await pendingMap
          if (seq === revision) {
            map.draw(m)
            get('loading').hidden = true
          }
        } catch {
          if (seq === revision) {
            set('loading', '지도를 불러오지 못했습니다. 다시 이동해 주세요.')
            get('loading').hidden = false
          }
        }
      }, 70)
    })
  }
  const make = (where: HTMLElement, text: string, s: number) => {
    const btn = document.createElement('button')
    btn.textContent = text
    btn.dataset.m = String(s)
    btn.onclick = () => update(s, true)
    where.append(btn)
  }
  if (report.roadCheck)
    showRoadCheck(
      report.roadCheck,
      report.samples,
      {
        step: report.step,
        fork: report.forks.pairs.find((f) => f.key === 'susan'),
        distances: (at) => distances(at, centre),
        position: (at) => {
          const p = route.pos(at)
          const [lon, lat] = toGPS.forward([
            report.projectionOrigin[0] + p.x,
            report.projectionOrigin[1] - p.z,
          ])
          return { lon, lat, guide: route.guide(at), way: last(at)[1] }
        },
      },
      (s, gap) => {
        if (map.rider) ride.click()
        layer = gap ? 'oneOfFour' : 'twoOfFour'
        select('layer').value = layer
        update(s, true)
      },
    )
  else roadPanel.hidden = true
  roadPanel.addEventListener('toggle', () => {
    checkRoads = roadPanel.open
    const u = new URL(location.href)
    if (checkRoads) {
      comparison = false
      directory = false
      legView = null
      widthView = null
      for (const k of ['compare', 'directory', 'export', 'legs', 'widths', 'heights'])
        u.searchParams.delete(k)
      u.searchParams.set('roads', '')
    } else u.searchParams.delete('roads')
    history.replaceState(null, '', u)
  })
  for (const [s, name] of alternatives) make(get('choices'), name, s)
  for (const [i, [over, under]] of route.overpasses.entries()) {
    const name =
      ['팔당대교', '강천보', '섬강교', '별암교', '남구미대교', '사문진교', '본포교', '수산대교'][i] ??
      route.link(over).name
    const r = get<HTMLTableSectionElement>('deckRows').insertRow()
    r.insertCell().textContent = name
    for (const station of [over, under]) make(r.insertCell(), km(station, 3) + ' km', station)
    r.insertCell().textContent = (route.elevation(over) - route.elevation(under)).toFixed(1) + ' m'
  }
  const { fourth } = report
  const unresolved = fourth.unresolved[0]
  const support = report.forks.access
  set(
    'revision',
    unresolved
      ? '추가 확인이 필요한 구간은 ' + km(unresolved[0], 3) + '~' + km(unresolved[1], 3) + ' km입니다.'
      : '네 GPX 중 가장 가까운 선까지의 거리는 최대 ' +
          report.summary.oneOfFour.max.toFixed(1) +
          ' m입니다. 네 개 모두와 30 m 넘게 떨어진 표본은 없습니다.',
  )
  set(
    'marginReview',
    '원통교 진입 직전의 ' +
      (support.margin[1] - support.margin[0]).toFixed(2) +
      ' m는 추정 선형입니다. ' +
      support.samples +
      '개 표본을 공식 지도와 네 GPX에 각각 대조했습니다. 이 중 가장 큰 차이는 ' +
      Math.max(...Object.values(support.maximum)).toFixed(2) +
      ' m입니다.',
  )
  make(get('marginFocus'), '원통교 연결부 확인', 225830)
  set(
    'fourthNote',
    '추가 GPX는 인증센터 ' +
      fourth.markers +
      '곳을 담고 있습니다. 본선에서 광나루 지점까지 ' +
      fourth.south.toFixed(1) +
      ' m, 뚝섬까지 ' +
      fourth.north.toFixed(1) +
      ' m입니다. 가장 긴 좌표 간격은 ' +
      km(fourth.spaced) +
      ' km입니다. 고도와 시각 기록은 검증에 쓰지 않았습니다.',
  )
  for (const [a, b, d, s] of report.spots) {
    const table = get<HTMLTableSectionElement>('disputed')
    const tr = table.insertRow(),
      label = tr.insertCell()
    const result = fourth.intervals.find((item) => item.station === s)!
    make(
      label,
      Math.abs(s - 456451) < 3900
        ? '합천창녕보 북쪽'
        : Math.abs(s - 273070) < 1950
          ? '문경 호계면'
          : km(s, 3) + ' km',
      s,
    )
    const inspect = label.querySelector('button')!
    inspect.title = km(a, 3) + '~' + km(b, 3) + ' km'
    inspect.onclick = () => {
      select('layer').value = layer = 'gpsroute'
      update(s, true)
    }
    tr.insertCell().textContent = d + ' m'
    tr.insertCell().textContent = result.max.toFixed(1) + ' m'
    tr.insertCell().textContent = pct(result.within10)
  }
  marks.append(new Option('인증센터·경유지로 이동', ''))
  const centers = document.createElement('optgroup')
  centers.label = '국토종주 인증센터 ' + route.catalog.length + '곳'
  const waypoints = document.createElement('optgroup')
  waypoints.label = '경유지 · 스탬프 없음'
  for (const st of route.catalog)
    centers.append(
      new Option(
        String(st.stamp).padStart(2, '0') + '. ' + st.name + (st.north ? ' · 북단' : ''),
        st.north ? 'north' : String(route.stations.indexOf(st)),
      ),
    )
  for (const st of route.waypoints)
    waypoints.append(new Option('경유 · ' + st.name, String(route.stations.indexOf(st))))
  marks.append(centers, waypoints)
  marks.onchange = () => {
    if (marks.value === 'north') return showNorth()
    if (marks.value !== '') update(route.stations[Number(marks.value)].at)
  }
  select('layer').onchange = () => {
    layer = select('layer').value as Metric
    update(m)
  }
  seek.max = String(Math.ceil(route.total))
  seek.oninput = () => update(seek.valueAsNumber)
  basis.onchange = () => update(m)
  jump.onchange = () => {
    if (Number.isFinite(jump.valueAsNumber)) update(metres(jump.valueAsNumber))
    jump.value = value(m).toFixed(3)
  }
  jump.onkeydown = (e) => {
    if (e.key === 'Enter') jump.blur()
  }
  button('next').onclick = () => update(metres(value(m) + 0.1))
  button('prev').onclick = () => update(metres(value(m) - 0.1))
  get('total').innerHTML = km(route.total, 3) + ' <small>km</small>'
  set('gain', '누적 상승 약 ' + Math.round(route.ascent).toLocaleString('ko-KR') + ' m')
  // Published segment distances in tenths of a kilometre, kept out of the game clock.
  const ridy = report.ridy.parts.map((part) => part.advertised)
  const sum = report.summary
  for (let i = 0; i <= report.sections.length; i++) {
    const r = report.sections[i]
    const row = document.createElement('tr')
    const td = () => {
      const el = document.createElement('td')
      row.append(el)
      return el
    }
    if (r) make(td(), regions[i], r.start)
    else td().textContent = '전 구간'
    td().textContent = (r?.guide ?? 633) + ' km'
    diagramTotal(td(), report.diagrams, i)
    td().textContent = km(r?.metres ?? route.total) + ' km'
    td().textContent = ((r ? ridy[i] : ridy.reduce((s, n) => s + n, 0)) / 10).toFixed(1) + ' km'
    td().textContent = pct(r?.within10.twoOfFour ?? sum.twoOfFour.within[2])
    get('sections').append(row)
  }
  const widths = compareWidths(
    route.bikeRoads,
    widthView,
    (m) => last(m)[4],
    make,
    (i) => {
      widthView = i === null ? null : String(i)
      const u = new URL(location.href)
      if (widthView !== null) {
        checkRoads = false
        u.searchParams.delete('roads')
        comparison = false
        directory = false
        legView = null
        for (const k of ['compare', 'directory', 'export', 'legs']) u.searchParams.delete(k)
        u.searchParams.set('widths', widthView)
      } else u.searchParams.delete('widths')
      history.replaceState(null, '', u)
    },
  )
  const legs = compareLegs(report.diagrams, route, legView, make, (i) => {
    legView = i === null ? null : String(i)
    const u = new URL(location.href)
    if (legView !== null) {
      checkRoads = false
      u.searchParams.delete('roads')
      comparison = false
      directory = false
      widthView = null
      for (const k of ['compare', 'directory', 'export', 'widths']) u.searchParams.delete(k)
      u.searchParams.set('legs', legView)
    } else u.searchParams.delete('legs')
    history.replaceState(null, '', u)
  })
  get('showLegs').onclick = (e) => {
    e.preventDefault()
    legs.open = true
    get('legChoice').focus({ preventScroll: true })
    legs.scrollIntoView({ block: 'start' })
  }
  const difference = 633000 - route.total
  const nakdong = report.sections[4],
    gap = nakdong.guide * 1000 - nakdong.metres
  set(
    'difference',
    '안내 거리와 게임 중심선의 차이는 ' +
      km(difference) +
      ' km입니다. 그중 ' +
      km(gap) +
      ' km(약 ' +
      Math.round((100 * gap) / difference) +
      '%)가 낙동강 구간에서 생깁니다. GPX 자료에서도 상주상풍교에서 낙동강하굿둑까지의 거리는 선택한 강변에 따라 달라집니다.',
  )
  for (let i = 0; i < 8; i++) {
    const row = document.createElement('tr')
    const title = document.createElement('td')
    row.append(title)
    if (i < 5) make(title, regions[i], report.sections[i].start)
    else title.textContent = ['본선 전체', '게임 → GPX', 'GPX → 게임'][i - 5]
    report.checks.forEach(({ metres, parts, reverse }, j) => {
      const m = i === 5 ? metres : parts[i]
      const txt =
        i === 6
          ? pct(sum[tracks[j]].within[2])
          : i === 7
            ? pct(reverse.within[2])
            : m == null
              ? '—'
              : km(m) + ' km'
      const td = document.createElement('td')
      td.textContent = txt
      row.append(td)
    })
    get('tracks').append(row)
  }
  set(
    'trackNote',
    '각 구간의 두 경계 지점과 모두 35 m 이내인 GPX만 해당 지점에 가장 가까운 곳에서 잘라 쟀습니다. Sprocketry는 충주탄금대에서 약 ' +
      Math.round(report.checks[2].markerOffsets[3]) +
      ' m 떨어져 두 구간을 비웠습니다. GPS Route Site는 종점에서 약 ' +
      Math.round(report.checks[3].markerOffsets[5]) +
      ' m 떨어져 마지막 구간을 비웠습니다. 본선 전체는 양 끝을 자르기 전 길이입니다. 화살표는 출발 쪽 자료를 5 m 간격으로 나눴을 때 도착 쪽 자료와 10 m 이내인 비율입니다.',
  )
  const north = route.north!
  const northDetails = get('northDetails')
  function showNorth() {
    directory = true
    checkRoads = false
    get<HTMLDetailsElement>('directory').open = true
    northDetails.hidden = false
    marks.value = 'north'
    const u = new URL(location.href)
    for (const key of ['compare', 'export', 'legs', 'widths', 'heights', 'roads']) u.searchParams.delete(key)
    u.searchParams.set('directory', '')
    u.searchParams.set('ttukseom', '')
    history.replaceState(null, '', u)
    const s = north.station
    const coord = ([x, z]: number[]) => {
      const [lon, lat] = toGPS.forward([report.projectionOrigin[0] + x, report.projectionOrigin[1] - z])
      return lat.toFixed(7) + ', ' + lon.toFixed(7)
    }
    const gps = coord(s.pos)
    northDetails.innerHTML = `<div id="northPlot"></div><div>
      <h3>04 ${s.name} · ${s.center.kind}</h3>
      <p>${s.center.address} · 한국수자원공사 등록 주소</p>
      <p>한강북자전거길에서 ${north.distance} m를 이동해 도착합니다. 수집 지점은 부스 표지에서 ${format(north.offsets.mois)} 떨어진 길 위입니다.</p>
      <p id="northCoords">부스 표지　${gps}<br>수집 지점　${coord(north.pickup)}</p>
      <p><a href="./?passport=4${route.atlas.online.enabled ? '' : '&offline'}">수첩에서 방문하기</a> ·
      <a href="https://map.kakao.com/link/roadview/${gps.replace(' ', '')}" target="_blank" rel="noopener">로드뷰</a> ·
      <a href="https://www.openstreetmap.org/way/${north.way}" target="_blank" rel="noopener">도로 원본</a></p>
    </div>`
    northDetails.focus({ preventScroll: true })
    northDetails.scrollIntoView({ block: 'start' })
    // Local window, 5 SVG units per metre, north up. Both positions and
    // the road use the same EPSG:5179 projection as the game.
    const [cx, cz] = north.pickup
    const pt = ([x, z]: number[]) => [(160 + (x - cx) * 5).toFixed(2), (111 + (z - cz) * 5).toFixed(2)]
    const [x, y] = pt(s.pos)
    const diagram = get('northPlot')
    data('ttukseom')
      .then(({ points }: { points: number[][] }) => {
        const line = points.map(pt).join(' ')
        diagram.innerHTML = `<svg viewBox="0 0 320 190" role="img" aria-label="북쪽이 위입니다. 자전거길 수집 지점에서 북동쪽으로 ${format(north.offsets.mois)} 거리에 부스 표지가 있습니다.">
        <polyline points="${line}" stroke="#b6d0bf" stroke-width="15" fill="none"/>
        <polyline points="${line}" stroke="#095847" stroke-width="3" fill="none"/>
        <path d="M160 111 L${x} ${y}" stroke="#953e33" stroke-width="2" stroke-dasharray="4,3"/>
        <circle cx="160" cy="111" r="6" fill="#095847" stroke="white" stroke-width="2"/>
        <circle cx="${x}" cy="${y}" r="6" fill="#ae3e32" stroke="white" stroke-width="2"/>
        <text x="149" y="133" fill="#095847" text-anchor="end">수집 지점</text>
        <text x="${Number(x) + 10}" y="${Number(y) + 4}" fill="#ac3629">부스 표지</text>
        <text x="292" y="24">N</text>
        <path d="M297 30 L292 46 L297 43 L302 46Z"/>
        <path d="M19 162v5h50v-5" stroke="#24352d" stroke-width="2" fill="none"/>
        <text x="28" y="156">10 m</text>
      </svg>`
      })
      .catch(() => {
        diagram.textContent = '북단 도로를 불러오지 못했습니다.'
      })
  }
  get('seeNorth').onclick = showNorth
  const checks = report.stationChecks
  const stamps = route.catalog
  const staffed = stamps.filter((s) => s.center.kind === '유인').length
  set(
    'checked',
    '인증센터 중 ' +
      (checks.filter((c, i) => c.node && route.stations[i].stamp).length + Number(!!north.node)) +
      '곳은 OSM에서도 확인했습니다. 아래 숫자는 스탬프를 받는 도로 중심점과 각 자료의 표지 사이 직선거리입니다. 게임에서 채택한 표지 자료를 진하게 표시했습니다.',
  )
  set(
    'kwater',
    '에 등록된 ' +
      report.registry.total +
      '곳 중 이 노선의 인증센터는 ' +
      stamps.length +
      '곳(유인 ' +
      staffed +
      '곳, 무인 ' +
      (stamps.length - staffed) +
      '곳)입니다. 이름을 누르면 등록 주소와 표지 위치를 볼 수 있습니다. 유인·무인 구분과 등록 주소는 조사 당시 기준으로, 현장 운영 상황이나 실제 부스 위치와 다를 수 있습니다.',
  )
  for (const st of stamps) {
    const site = st.north
      ? { ...north, reference: st.center.reference, osmName: st.name }
      : checks[route.stations.indexOf(st)]
    const row = document.createElement('tr'),
      name = document.createElement('td')
    const title = String(st.stamp).padStart(2, '0') + '. ' + st.name
    if (st.north) {
      const btn = document.createElement('button')
      btn.textContent = title
      btn.onclick = showNorth
      btn.setAttribute('aria-controls', 'northDetails')
      name.append(btn)
    } else make(name, title, st.at)
    row.append(name)
    const origin = document.createElement('td')
    origin.textContent = st.center.kind
    origin.title = st.center.name + ' · ' + st.center.course + ' · ' + st.center.address
    row.append(origin)
    for (const ref of ['mois', 'bike', 'osm'] as const) {
      const cell = document.createElement('td')
      if (site.reference === ref) cell.className = 'chosen'
      const delta = site.offsets[ref]
      if (ref === 'osm' && site.node) {
        const link = document.createElement('a')
        link.href = 'https://www.openstreetmap.org/node/' + site.node
        link.title = site.osmName ?? ''
        link.target = '_blank'
        link.rel = 'noopener'
        link.textContent = format(delta)
        cell.append(link)
      } else cell.textContent = Number.isFinite(delta) ? format(delta) : '—'
      row.append(cell)
    }
    get('booths').append(row)
    const { at, name: label, access } = st
    if (access && 'gpx' in site) {
      const entry = get<HTMLTableSectionElement>('accessRoads').insertRow()
      make(entry.insertCell(), label, at)
      const link = document.createElement('a')
      link.href = 'https://www.openstreetmap.org/node/' + access.node
      link.title = 'OSM 진입로 ' + access.ways.map(Math.abs).join(' · ')
      link.textContent = format(access.metres)
      entry.insertCell().append(link)
      entry.insertCell().textContent = format(access.gap)
      entry.insertCell().textContent = site.gpx.map((d) => d.toFixed(1)).join(' · ') + ' m'
    }
  }
  const direct = report.sections.flatMap((item, i) =>
    item.continuous ? [regions[i].replace('자전거길', '') + ' ' + km(item.continuous.metres) + ' km'] : [],
  )
  set(
    'through',
    '공식 지도에서 두 경계 지점 모두에 35 m 이내로 접근하는 단일 선이 있는 구간을 따로 쟀습니다. ' +
      direct.join(', ') +
      '입니다.',
  )
  courseEvidence(report, make)
  const selectFork = compareForks(report.forks, make)
  const { geodesic, geodesic3D } = report.geometry
  const rider = report.rider
  set(
    'riderCheck',
    '‘자전거 위치’를 켜면 도로 가운데에서 실제 게임 속 자전거 위치로 비교 기준이 옮겨집니다. 이 위치에서 10 m 이내에 네 GPX 중 한 개 이상이 있는 표본은 ' +
      pct(rider.oneOfFour.within[2]) +
      ', 두 개 이상은 ' +
      pct(rider.twoOfFour.within[2]) +
      '입니다. 아래 표본 통계는 중심선 기준입니다.',
  )
  set(
    'corridor',
    '차로형 ' +
      km(rider.lane) +
      ' km와 분리형 ' +
      km(rider.track) +
      ' km에 자전거 통로를 그렸습니다. OSM의 도로 종류와 좌우 표시를 따르고, 폭과 분리턱은 추정했습니다. OSM에 보행 금지로 표시된 ' +
      km(rider.noFoot) +
      ' km도 게임에서는 걸을 수 있습니다. 도보용 길 안내로 사용할 수 없습니다.',
  )
  const sample = report.safety
  set(
    'safety',
    ' 공개 표본에서 이 코스에 해당하는 ' +
      sample.lines +
      '개 선 중 ' +
      sample.matched +
      '개가 공식 지도와 일치합니다. 좌표계를 맞춘 뒤 같은 순서로 대응한 ' +
      sample.matchedVertices.toLocaleString('ko-KR') +
      '개 꼭짓점의 최대 차이는 ' +
      sample.maxMatchedMm +
      ' mm입니다. 두 자료가 같은 형상을 쓴다는 의미입니다. 현장 위치의 정확도를 나타내는 수치는 아닙니다. 공식 지도 전체 ' +
      sample.portalLines +
      '개 선을 비교 대상으로 한 번만 반영했습니다.',
  )
  set(
    'geodesy',
    '같은 도로의 좌표를 지구 타원체(GRS80)에서 이으면 ' +
      km(geodesic) +
      ' km이고, 추정 고도를 10 m 간격으로 반영하면 ' +
      km(geodesic3D) +
      ' km입니다. 오르내림으로 늘어나는 길이는 약 ' +
      Math.round(geodesic3D - geodesic) +
      ' m입니다.',
  )
  set(
    'method',
    '급한 굽이를 다듬은 게임의 도로 중심선에서 ' +
      report.samples.toLocaleString('ko-KR') +
      '개 표본을 뽑아 각 자료에서 가장 가까운 선까지 수평 거리를 쟀습니다. 공식 지도 선과 10 m 이내인 표본은 ' +
      pct(sum.official.within[2]) +
      '입니다.',
  )
  set(
    'evidence',
    '게임 중심선에서 10 m 이내에 공개 GPX가 하나 이상 있는 표본은 ' +
      pct(sum.oneOfFour.within[2]) +
      ', 두 개 이상은 ' +
      pct(sum.twoOfFour.within[2]) +
      ', 세 개 이상은 ' +
      pct(sum.threeOfFour.within[2]) +
      ', 네 개 모두는 ' +
      pct(sum.fourOfFour.within[2]) +
      '입니다. 초기 세 자료만 대조하면 두 개 이상과 10 m 이내인 비율은 ' +
      pct(sum.majority.within[2]) +
      '입니다.',
  )
  set(
    'overlap',
    '이 비율은 경로가 얼마나 가까운지 보여 줍니다. Platoon 본선 표본의 ' +
      pct(report.checks[1].portalWithin10cm) +
      '가 공식 지도 선에서 10 cm 이내였습니다. Sprocketry는 OSM으로 계획한 경로를 주행 후 수정했습니다. 네 자료를 독립적인 현장 측량으로 해석할 수는 없습니다.',
  )
  set(
    'precision',
    '출발 광장 약 12 m와 원통교 방면 추정 연결부 약 125 m를 제외한 경로는 OSM 도로망을 따릅니다. 곡선을 부드럽게 처리한 뒤 5 m 표본을 이은 길이는 약 ' +
      km(report.smoothed) +
      ' km입니다. 위치별 거리 표시는 가장 가까운 표본을 기준으로 합니다. 폭이 기록된 구간은 ' +
      km(report.coverage.taggedWidth) +
      ' km입니다. 주행 고도는 지표면 모델에 서울시 표고점과 등고선, 교량·터널 정보를 반영한 추정치입니다. 주행선과 18 m 이내인 바이크매거진 GPX 고도 ' +
      report.height.n.toLocaleString('ko-KR') +
      '개와 비교했을 때 평균 절대 차이는 ' +
      report.height.mean +
      ' m입니다.',
  )
  const heights = get<HTMLDetailsElement>('heightAudit')
  if (report.profiles?.records) {
    heights.hidden = false
    const { records, pairs, close } = report.profiles
    const altitudeSummary = get<HTMLTableSectionElement>('heightSummary')
    const gaps = get<HTMLTableSectionElement>('heightGaps')
    const integer = (n: number) => n.toLocaleString('ko-KR')
    for (const [i, record] of records.entries()) {
      const name = ['바이크매거진', 'Sprocketry', '라이디'][i]
      const row = altitudeSummary.insertRow()
      for (const label of [
        name,
        integer(record.n),
        record.mean.toFixed(2),
        record.p95.toFixed(2),
        integer(record.over15),
      ])
        row.insertCell().textContent = label
      for (const q of record.ranked) {
        const r = gaps.insertRow()
        const a = document.createElement('a')
        a.textContent = (q.at / 1000).toFixed(3)
        a.href = './accuracy.html?m=' + q.at + '&terrain' + (route.atlas.online.enabled ? '' : '&offline')
        a.setAttribute('aria-label', name + ' ' + a.textContent + ' km 지형')
        r.insertCell().append(a)
        for (const label of [
          name,
          q.offset.toFixed(2),
          q.model.toFixed(2),
          q.gpx.toFixed(2),
          (q.delta > 0 ? '+' : '') + q.delta.toFixed(2),
        ])
          r.insertCell().textContent = label
      }
    }
    set(
      'verticalPairs',
      '바이크매거진과 Sprocketry에서 서로 가장 가까우며 수평 거리가 1 m 이내인 점 ' +
        integer(pairs) +
        '쌍 중 ' +
        integer(close) +
        '쌍(' +
        pct((100 * close) / pairs) +
        ')은 고도 차이도 30 cm 이내입니다. 두 GPX가 같은 원자료를 이용했을 가능성이 있어 독립적인 실측으로 간주하지 않습니다. 나머지 두 종주 GPX에는 고도 기록이 없습니다.',
    )
  }
  const evidence = route.context.terrainSurvey
  if (evidence?.gps) {
    const { validation: v, gps } = evidence
    set(
      'seoulAccuracy',
      '서울 한강변과 인접 구간의 같은 위치에서 계산한 평균 절대 차이입니다. 길에서 900 m 이내인 서울시 표고점 ' +
        v.count +
        '개를 빼고 지형을 예측해 평가했습니다. GPX는 중심선 18.5~68.5 km 범위에서 비교했습니다.',
    )
    const rows: [string, typeof v.road][] = [
      ['검증 표고점과 지형', v],
      ['길 10 m 안 표고점과 주행면', v.road],
      ['바이크매거진 GPX', gps.bikem],
      ['Sprocketry GPX', gps.sprocketry],
      ['라이디 서울 구간 GPX', gps['ridy-599']],
    ]
    const table = get<HTMLTableSectionElement>('heightChecks')
    for (const [name, q] of rows) {
      const row = table.insertRow()
      for (const label of [
        name,
        q.count.toLocaleString('ko-KR'),
        q.old[0].toFixed(2),
        q.updated[0].toFixed(2),
      ])
        row.insertCell().textContent = label
    }
  } else get('terrainBasis').hidden = true
  get('ready').hidden = false
  get('error').hidden = true
  window.addEventListener('resize', () => update(m))
  document.fonts.ready.then(() => {
    if (!get('ready').hidden) update(m)
  })
  if (query.has('heights') && !heights.hidden) {
    heights.open = true
    document.fonts.ready.then(() => heights.scrollIntoView({ block: 'start' }))
  } else if (checkRoads && !roadPanel.hidden) {
    roadPanel.open = true
    document.fonts.ready.then(() => roadPanel.scrollIntoView({ block: 'start' }))
  } else if (directory) {
    const list = get<HTMLDetailsElement>('directory')
    list.open = true
    document.fonts.ready.then(() =>
      query.has('ttukseom') ? showNorth() : list.scrollIntoView({ block: 'start' }),
    )
  } else if (widthView !== null) {
    widths.open = true
    document.fonts.ready.then(() => widths.scrollIntoView({ block: 'start' }))
  } else if (legView !== null) {
    legs.open = true
    document.fonts.ready.then(() => legs.scrollIntoView({ block: 'start' }))
  } else if (comparison) {
    const measure = get<HTMLDetailsElement>('measure')
    measure.open = true
    document.fonts.ready.then(() => measure.scrollIntoView({ block: 'start' }))
  } else if (query.has('export')) {
    files.open = true
    document.fonts.ready.then(() => files.scrollIntoView({ block: 'center' }))
  }
  files.addEventListener('toggle', () => {
    if (files.open) {
      checkRoads = false
      comparison = false
      legView = null
      widthView = null
      directory = false
    }
    const address = new URL(location.href)
    if (files.open) {
      address.searchParams.delete('roads')
      address.searchParams.delete('widths')
      address.searchParams.delete('compare')
      address.searchParams.delete('legs')
      address.searchParams.delete('directory')
      address.searchParams.delete('ttukseom')
      address.searchParams.set('export', '')
    } else address.searchParams.delete('export')
    history.replaceState(null, '', address)
  })
  if (query.has('rider')) ride.click()
  update(
    query.has('m')
      ? Number(query.get('m'))
      : query.has('guide')
        ? route.fromGuide(Number(query.get('guide')))
        : query.has('terrain')
          ? 60778
          : 358,
  )
}
main().catch((e) => {
  console.error(e)
  get('error').hidden = false
  set('error', '검증 자료를 읽지 못했습니다. 페이지를 새로 고쳐 주세요.')
})
