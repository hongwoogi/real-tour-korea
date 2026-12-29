import { saveTable } from './csv'
import type { BikeRoads, Route, WidthEntry, WidthUse } from './route'

const km = (m: number) => (m * 0.001).toFixed(3)
const label = (n: number | null) => (n ? n + ' m' : '미기재')
const item = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const applied = (data: BikeRoads, i: number) => data.profiles.find((p) => p.sources.includes(i))
const point = (g: WidthEntry | WidthUse) => (g.start + g.end) * 0.5
const status = (g: WidthEntry, p?: WidthUse) =>
  p ? (p.mode === 'track' ? '전체 폭 반영' : '양쪽 차로 반영') : g.match ? '비교만' : '길이 불일치'

export function widthLabel(route: Route, m: number) {
  const data = route.bikeRoads
  if (!data) return ''
  const p = data.profiles.find((v) => m >= v.start && m < v.end)
  if (p)
    return (
      data.groups[p.sources[0]].city +
      ' 기록 ' +
      (p.mode === 'track' ? '전체 폭 ' : '양쪽 차로 각각 ') +
      p.width +
      ' m'
    )
  const group = data.groups.find((g) => g.match && g.start <= m && m < g.end)
  return group ? group.city + ' 자전거도로 폭 ' + label(group.width) + ' 별도 비교' : ''
}

function download(data: BikeRoads, widthAt: (m: number) => number | null) {
  const rows: (number | string)[][] = [
    [
      '관리기관',
      '도로명',
      '노선번호',
      '기준일',
      '건수',
      '유형',
      '자전거도로 고시',
      '시점 이격(m)',
      '종점 이격(m)',
      '방향',
      '중심선 시작(m)',
      '중심선 끝(m)',
      '기록 길이(m)',
      '중심선 길이(m)',
      '길이 차이율(%)',
      '일반도로 폭(m)',
      '자전거도로 폭(m)',
      '비교 지점(m)',
      '비교 지점 OSM 폭(m)',
      '판정',
      '적용 시작(m)',
      '적용 끝(m)',
    ],
  ]
  data.groups.forEach((g, i) => {
    const p = applied(data, i),
      m = point(p ?? g)
    rows.push([
      g.agency,
      g.name,
      g.code,
      g.asOf,
      g.records,
      g.type,
      g.official ? 'Y' : 'N',
      ...g.offsets,
      g.reverse ? '부산→인천' : '인천→부산',
      g.start,
      g.end,
      g.metres,
      (g.end - g.start).toFixed(3),
      g.gap,
      g.general ?? '',
      g.width,
      m.toFixed(3),
      widthAt(m) ?? '',
      status(g, p),
      p?.start ?? '',
      p?.end ?? '',
    ])
  })
  saveTable('bicycle-widths.csv', rows)
}

export function compareWidths(
  data: BikeRoads | undefined,
  initial: string | null,
  widthAt: (m: number) => number | null,
  make: (root: HTMLElement, title: string, m: number) => void,
  share: (index: number | null) => void,
) {
  const box = item<HTMLDetailsElement>('widths')
  if (!data) {
    box.hidden = true
    return box
  }
  const choice = item<HTMLSelectElement>('widthChoice')
  const summary = item('widthResult'),
    actions = item('widthGo')
  const count = (n: number) => n.toLocaleString('ko-KR')
  item('widthTotals').textContent =
    '전국 ' +
    count(data.rows) +
    '건 중 국내 범위의 양 끝 좌표를 갖춘 ' +
    count(data.located) +
    '건을 확인했습니다. 양 끝이 각각 중심선에서 ' +
    data.limit +
    ' m 이내이고 두 지점 사이가 80 m 이상인 ' +
    data.candidates +
    '건을 ' +
    data.groups.length +
    '개로 묶었습니다. 길이도 맞는 ' +
    data.accepted +
    '개는 겹치는 곳을 한 번만 세면 ' +
    km(data.compared) +
    ' km입니다. 이 중 ' +
    km(data.applied) +
    ' km에 폭을 적용했습니다.'
  data.groups.forEach((g, i) => {
    const opt = new Option(g.city + ' ' + g.name + ' · ' + status(g, applied(data, i)), String(i))
    choice.add(opt)
  })
  function draw() {
    const i = choice.selectedIndex,
      g = data!.groups[i],
      p = applied(data!, i),
      m = point(p ?? g)
    const basis =
      p?.mode === 'track'
        ? '일반도로와 자전거도로에 같은 폭이 기록돼 전체 폭으로 사용했습니다.'
        : p
          ? '왼쪽과 오른쪽 차로에 각각 적용했습니다. 다른 도로와 만나는 경계에서는 폭이 부드럽게 변합니다.'
          : g.match
            ? '차로·전체 폭의 기준이나 같은 도로인지 확인하기 어려워 기존 폭을 유지했습니다.'
            : '구간 길이가 허용 범위를 벗어나 적용하지 않았습니다.'
    summary.textContent = status(g, p) + ' · ' + basis
    item('widthCompare').textContent =
      '자전거도로 ' +
      label(g.width) +
      ' · 일반도로 ' +
      label(g.general) +
      ' · 비교 지점의 OSM 도로 폭 ' +
      label(widthAt(m))
    item('widthId').textContent = g.agency + ' · ' + g.asOf + ' · ' + g.type + ' · ' + g.records + '건'
    item('widthLengths').textContent =
      '기록 ' +
      count(g.metres) +
      ' m · 중심선 ' +
      count(Math.round(g.end - g.start)) +
      ' m · 차이 ' +
      g.gap.toFixed(2) +
      '% · 원자료 시점과 종점의 중심선 이격 ' +
      g.offsets.join(' m, ') +
      ' m'
    item('widthScope').textContent =
      '대조 ' +
      km(g.start) +
      '–' +
      km(g.end) +
      ' km' +
      (p ? ' · 반영 ' + km(p.start) + '–' + km(p.end) + ' km' : '')
    actions.replaceChildren()
    make(actions, '지도에서 ' + km(m) + ' km 보기', m)
    make(actions, '시작', g.start)
    make(actions, '끝', g.end)
  }
  const index = Number(initial)
  if (Number.isInteger(index) && index >= 0 && index < data.groups.length) choice.selectedIndex = index
  draw()
  choice.onchange = () => {
    draw()
    share(choice.selectedIndex)
  }
  box.ontoggle = () => share(box.open ? choice.selectedIndex : null)
  item('widthCSV').onclick = () => download(data, widthAt)
  return box
}
