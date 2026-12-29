import { saveTable } from './csv'
import { bakjinShift } from './bakjin-axis'

type Bridge = {
  name: string
  way: number
  at: number
  samples: number
  matched: number
  road: string
  outbound: number
  inbound: number
  ids: string[]
}
type Group = {
  start: number
  end: number
  n: number
  at: number
  way: number
  name: string
  metres: number
  official: number
}
type Offset = [number, number, number]
export type RoadCheck = {
  release: string
  total: number
  local: number
  samples: number
  forward: number
  both: number
  within10: number
  decks: Bridge[]
  gaps: Group[]
  bakjin: { samples: number; raw: Offset; rendered: Offset; peaks: number[] }
}
const get = (id: string) => document.getElementById(id)!
const count = (n: number) => n.toLocaleString('ko-KR')
const km = (n: number) => (n / 1000).toFixed(3)
const pct = (n: number, d: number) => ((n / d) * 100).toFixed(2) + '%'
type Pick = (at: number, gap: boolean) => void
function link(row: HTMLTableRowElement, label: string, at: number, action: Pick, gap = false) {
  const b = document.createElement('button')
  b.textContent = label
  b.dataset.m = String(at)
  b.setAttribute('aria-label', label + ' · 중심선 ' + km(at) + ' km 지도 보기')
  b.onclick = () => action(at, gap)
  row.insertCell().append(b)
}

export function showRoadCheck(r: RoadCheck, all: number, data: GapReview, go: Pick) {
  get('linkCounts').textContent =
    r.release +
    ' 기준 방향별 도로 ' +
    count(r.total) +
    '개 중 코스 주변 ' +
    count(r.local) +
    '개를 골랐습니다. 차량과 길을 공유하는 구간의 5 m 간격 표본 ' +
    count(r.samples) +
    '개를 대조했습니다.'
  const graph = get('linkSummary')
  for (const [title, n] of [
    ['같은 방향 10 m 이내', r.within10],
    ['같은 방향 15 m 이내', r.forward],
    ['양방향 모두 15 m 이내', r.both],
  ] as const) {
    const tr = (graph as HTMLTableSectionElement).insertRow()
    tr.insertCell().textContent = title
    tr.insertCell().textContent = count(n)
    const p = tr.insertCell(),
      bar = document.createElement('span')
    bar.textContent = pct(n, r.samples)
    bar.style.setProperty('--coverage', bar.textContent)
    p.append(bar)
  }
  const body = get('linkBridges') as HTMLTableSectionElement
  for (const d of r.decks) {
    const row = body.insertRow()
    link(row, d.name, d.at, go)
    row.insertCell().textContent = d.road || '미확인'
    row.insertCell().textContent = d.matched ? d.outbound + ' / ' + d.inbound : '—'
    row.insertCell().textContent = d.matched + ' / ' + d.samples
    const codes = row.insertCell()
    codes.textContent = d.ids.length ? d.ids.join(' · ') : '—'
  }
  const { bakjin: b } = r
  get('bakjinCheck').textContent =
    '박진교 양 끝을 이은 직선에서 진행 방향 오른쪽 ' +
    bakjinShift.toFixed(2) +
    ' m에 3D 교량 축을 배치했습니다. 강물 위에서 60 m씩 나눈 네 구간의 위성 영상에서 밝은 띠가 가장 뚜렷한 위치는 기준선 오른쪽 ' +
    b.peaks.join('·') +
    ' m 부근이었습니다. 영상 한 칸이 약 10 m이므로 보정 위치는 근삿값입니다.'
  const compare = get('bakjinOffsets') as HTMLTableSectionElement
  for (const [name, [mean, max, n]] of [
    ['지도 중심선', b.raw],
    ['보정한 3D 중심선', b.rendered],
  ] as const) {
    const row = compare.insertRow()
    link(row, name, 487410, go, true)
    row.insertCell().textContent = mean.toFixed(2)
    row.insertCell().textContent = max.toFixed(2)
    row.insertCell().textContent = n + ' / ' + b.samples
  }
  const sum = r.gaps.reduce((v, g) => v + g.n, 0)
  get('gapSummary').textContent =
    '3D 중심선 표본 ' +
    count(all) +
    '개 중 ' +
    count(sum) +
    '개(' +
    pct(sum, all) +
    ')가 네 GPX 모두에서 10 m를 넘습니다. 연속한 표본을 ' +
    r.gaps.length +
    '곳으로 묶었습니다. 위치를 누르면 그중 차이가 가장 큰 지점을 3D 중심선 기준으로 봅니다.'
  gapTable(r.gaps, data, go)
}

type GapReview = {
  fork?: { start: number; end: number }
  step: number
  distances: (m: number) => {
    official: number
    bikem: number
    platoon: number
    sprocketry: number
    gpsroute: number
  }
  position: (m: number) => { lon: number; lat: number; guide: number; way: number }
}

type GapRow = { gap: Group; index: number; branch: boolean }
function saveGaps(groups: GapRow[], data: GapReview) {
  const rows: (string | number)[][] = [
    [
      '구간 번호',
      '5m 표본 중심선(m)',
      '안내 거리(km)',
      '3D 중심선 경도 WGS84',
      '3D 중심선 위도 WGS84',
      'OSM way',
      '수산대교 분기',
      '공식 지도 이격(m)',
      '바이크매거진 이격(m)',
      'Platoon Cycles 이격(m)',
      'Sprocketry 이격(m)',
      'GPS Route Site 이격(m)',
    ],
  ]
  for (const { gap, index, branch } of groups) {
    for (let m = gap.start; m <= gap.end; m += data.step) {
      const p = data.position(m)
      const d = data.distances(m)
      rows.push([
        index + 1,
        m,
        p.guide.toFixed(3),
        p.lon.toFixed(7),
        p.lat.toFixed(7),
        p.way,
        branch ? 'Y' : 'N',
        ...[d.official, d.bikem, d.platoon, d.sprocketry, d.gpsroute].map((x) => x.toFixed(1)),
      ])
    }
  }
  saveTable('국토종주-중심선-이격-' + (rows.length - 1) + '.csv', rows)
}

function gapTable(gaps: Group[], data: GapReview, go: Pick) {
  const groups = get('linkGaps') as HTMLTableSectionElement
  const scope = get('gapScope') as HTMLSelectElement
  const save = get('gapSave') as HTMLButtonElement
  const fork = data.fork
  const rows = gaps.map((gap, index) => ({
    gap,
    index,
    branch: !!fork && gap.start >= fork.start && gap.end <= fork.end,
  }))
  const branches = rows.filter((g) => g.branch)
  let nearest = Infinity,
    same = 0,
    samples = 0
  for (const { gap } of branches) {
    for (let m = gap.start; m <= gap.end; m += data.step) {
      const d = data.distances(m)
      nearest = Math.min(nearest, d.bikem, d.sprocketry, d.gpsroute)
      if (d.platoon === d.official) same++
      samples++
    }
  }
  if (samples) {
    get('gapFork').textContent =
      '수산대교 이후 밀양·삼랑진 쪽 강변을 지나는 분기 안에 ' +
      branches.length +
      '곳(' +
      samples +
      '개 표본)이 있습니다. 이 중 ' +
      same +
      '개에서 Platoon Cycles와 공식 지도까지의 거리가 0.1 m 단위로 같습니다. 다른 세 GPX는 다른 길을 지나 이 표본들에서 최소 ' +
      nearest.toFixed(1) +
      ' m 떨어져 있습니다.'
  }
  scope.add(new Option('전체 ' + rows.length + '곳', 'all'))
  if (samples) {
    scope.add(new Option('수산대교 분기 ' + branches.length + '곳', 'branch'))
    scope.add(new Option('그 외 ' + (rows.length - branches.length) + '곳', 'other'))
  }
  function display() {
    const active = rows.filter((row) => scope.value === 'all' || row.branch === (scope.value === 'branch'))
    save.textContent = active.reduce((n, row) => n + row.gap.n, 0) + '개 표본 CSV 저장'
    save.onclick = () => saveGaps(active, data)
    groups.replaceChildren()
    for (const { gap: g } of active) {
      const row = groups.insertRow()
      link(row, km(g.at), g.at, go, true)
      row.insertCell().textContent = g.n + ''
      row.insertCell().textContent = g.metres.toFixed(2)
      row.insertCell().textContent = g.official.toFixed(2)
      const ref = document.createElement('a')
      ref.href = 'https://www.openstreetmap.org/way/' + g.way
      ref.target = '_blank'
      ref.rel = 'noopener'
      ref.textContent = g.name || String(g.way)
      row.insertCell().append(ref)
    }
  }
  scope.onchange = display
  display()
}
