import { saveTable } from './csv'
import { regions, type Route } from './route'

type Match = { offsets: number[]; gap: number; metres: number | null }
type Leg = { a: number; b: number; labels: number[]; metres: number; portal: Match | null; files: Match[] }
type Group = { diagramKm: number; source: string; legs: Leg[] }
export type Diagrams = { limit: number; groups: Group[] }
const names = ['바이크매거진', 'Platoon Cycles', 'Sprocketry', 'GPS Route Site']
const get = <E extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as E
const number = (m: number) => (m / 1000).toFixed(3)
const byLeg = (q: Leg) => q.labels.reduce((a, b) => a + b, 0)
const start = (route: Route, i: number) => (i ? route.stations[i].at : 0)

export function diagramTotal(cell: HTMLElement, data: Diagrams, i: number) {
  const g = data.groups[i]
  if (!g) {
    cell.textContent = data.groups.reduce((n, t) => n + t.diagramKm, 0) + ' km'
    return
  }
  const link = document.createElement('a')
  link.href = g.source
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.textContent = g.diagramKm + ' km'
  link.title = regions[i] + ' 구간도 원본'
  cell.append(link)
}

function download(diagrams: Diagrams, route: Route) {
  const rows = [
    [
      '구간',
      '시작',
      '도착',
      '통과 시작(m)',
      '통과 끝(m)',
      '공식 구간도 합계(km)',
      '게임 중심선(m)',
      ...['공식 지도', ...names].flatMap((n) => [n + '(m)', n + ' 시작점 이격(m)', n + ' 도착점 이격(m)']),
      '공식 구간도 원본',
    ],
  ]
  for (const [k, g] of diagrams.groups.entries()) {
    for (const leg of g.legs) {
      rows.push([
        regions[k],
        route.stations[leg.a].name,
        route.stations[leg.b].name,
        start(route, leg.a).toFixed(2),
        route.stations[leg.b].at.toFixed(2),
        String(byLeg(leg)),
        leg.metres.toFixed(2),
        ...[leg.portal, ...leg.files].flatMap((p) => [
          p?.metres?.toFixed(2) ?? '',
          p?.offsets[0].toFixed(2) ?? '',
          p?.offsets[1].toFixed(2) ?? '',
        ]),
        g.source,
      ])
    }
  }
  saveTable('국토종주-25구간-거리비교.csv', rows)
}

export function compareLegs(
  data: Diagrams,
  route: Route,
  initial: string | null,
  make: (cell: HTMLElement, text: string, s: number) => void,
  onChange: (i: number | null) => void,
) {
  const root = get<HTMLDetailsElement>('legs')
  const course = get<HTMLSelectElement>('legRegion'),
    pair = get<HTMLSelectElement>('legChoice')
  const label = (k: number) => route.stations[k].name
  for (const [i] of data.groups.entries()) course.add(new Option(regions[i], String(i)))
  const choice = Number(initial) || 21
  const first = data.groups.findIndex((g) => g.legs.some((l) => l.b === choice))
  course.value = String(first < 0 ? 4 : first)
  const current = () => data.groups[Number(course.value)]
  const draw = () => {
    const g = current(),
      leg = g.legs.find((l) => l.b === Number(pair.value)) ?? g.legs[0]
    const source = get<HTMLAnchorElement>('legSource')
    source.href = g.source
    const top = byLeg(leg)
    source.textContent = '구간도 원본 · 약 ' + leg.labels.join(' + ') + ' km'
    const direction = leg.metres / 1000 < top ? '짧습니다.' : '깁니다.'
    const delta = Math.abs(top * 1000 - leg.metres)
    const valid = leg.files.flatMap((v) => (v.metres == null ? [] : [v.metres]))
    const range = number(Math.min(...valid)) + '~' + number(Math.max(...valid)) + ' km'
    get('legLead').textContent =
      '게임 중심선은 구간도보다 ' +
      number(delta) +
      ' km ' +
      direction +
      (valid.length ? ' 비교 가능한 GPX ' + valid.length + '개의 거리는 ' + range + '입니다.' : '')
    const rows = get('legBars')
    rows.replaceChildren()
    const max = Math.max(top * 1000, leg.metres, leg.portal?.metres ?? 0, ...valid)
    const bar = (name: string, metres: number | null, ext: string, kind: string) => {
      const row = document.createElement('div'),
        n = document.createElement('span'),
        value = document.createElement('b')
      const shade = document.createElement('i'),
        note = document.createElement('small')
      row.className = kind
      n.textContent = name
      value.textContent =
        metres === null ? '제외' : kind === 'labelled' ? '약 ' + top + ' km' : number(metres) + ' km'
      shade.style.setProperty('--length', (((metres ?? 0) / max) * 100).toFixed(3) + '%')
      note.textContent = ext
      row.append(n, shade, value, note)
      rows.append(row)
    }
    const entry = (name: string, m: Match | null) =>
      bar(
        name,
        m?.metres ?? null,
        m ? m.offsets.map((n) => n.toFixed(1)).join(' / ') + ' m' : '연속선 미확인',
        'trace',
      )
    bar('공식 구간도', top * 1000, '표기 합계', 'labelled')
    bar('게임 중심선', leg.metres, '지도에서 측정', 'built')
    entry('공식 지도', leg.portal)
    leg.files.forEach((q, i) => entry(names[i], q))
    get('legHistory').hidden = leg.b !== 25 && leg.b !== 26
    const buttons = get('legLocations')
    buttons.replaceChildren()
    make(buttons, label(leg.a), start(route, leg.a))
    make(buttons, label(leg.b), route.stations[leg.b].at)
    if (root.open) onChange(leg.b)
  }
  const fill = (idx?: number) => {
    pair.replaceChildren()
    for (const l of current().legs) pair.add(new Option(label(l.a) + ' → ' + label(l.b), String(l.b)))
    if (current().legs.some((l) => l.b === idx)) pair.value = String(idx)
    draw()
  }
  fill(choice)
  course.onchange = () => fill()
  pair.onchange = draw
  root.ontoggle = () => onChange(root.open ? Number(pair.value) : null)
  get('legExport').onclick = () => download(data, route)
  return root
}
