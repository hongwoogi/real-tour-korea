import { regions } from './route'

type Height = { n: number; mean: number; p95: number }
type ComparisonPart = {
  course: number
  advertised: number
  metres: number
  vertices: number
  samples: number
  gap: number | null
  portal10: number
  portalMax: number
  game10: number
  height: Height | null
}
export type CourseEvidence = {
  forks: Forks
  ridy: {
    parts: ComparisonPart[]
    metres: number
    height: Height
    ttukseom: number
    gwangnaru: number
    tangeum: number
    dam: number
  }
  continuity: {
    itineraries: MeasuredChoices
    han: { pieces: number; metres: number }[]
    chungju: { start: number; end: number; metres: number; samples: number; within10: Record<string, number> }
  }
}

const urls = [
  'https://ridy.kr/courses/17-아라자전거길-국토종주-코스-아라서해갑문아라한강갑문',
  'https://ridy.kr/courses/599-한강종주자전거길-서울구간-아라한강갑문팔당대교',
  'https://ridy.kr/courses/19-남한강자전거길-국토종주-gpx-팔당대교충주탄금대',
  'https://ridy.kr/courses/20-새재자전거길-국토종주-gpx-충주탄금대상주-상풍교',
  'https://ridy.kr/courses/22-국토종주-낙동강자전거길-gpx-상주-상풍교낙동강하구둑',
]
const km = (m: number) => (m / 1000).toFixed(3) + ' km'
const count = (n: number) => n.toLocaleString('ko-KR')
const node = (id: string) => document.getElementById(id)!
const set = (id: string, text: string) => (node(id).textContent = text)

export function courseEvidence(
  { ridy, continuity }: CourseEvidence,
  go: (el: HTMLElement, text: string, m: number) => void,
) {
  const { parts, height } = ridy
  const { han, chungju, itineraries } = continuity
  showChoices(itineraries, go)
  const prev = parts[3].gap!
  set(
    'ridyCheck',
    '라이디의 표시 거리 합은 ' +
      (parts.reduce((a, p) => a + p.advertised, 0) / 10).toFixed(1) +
      ' km입니다. 원본 GPX 다섯 개의 길이를 각각 재면 합계가 ' +
      km(ridy.metres) +
      '입니다. 남한강 끝점과 새재 시작점이 직선으로 ' +
      km(prev) +
      ' 떨어져 있어 한 번에 이어지는 주행 거리로 쓰지 않았습니다.',
  )
  for (const [i, p] of parts.entries()) {
    const row = document.createElement('tr')
    const source = document.createElement('a')
    source.href = urls[i]
    source.textContent = regions[i].replace('자전거길', '')
    source.target = '_blank'
    source.rel = 'noopener noreferrer'
    row.insertCell().append(source)
    row.insertCell().textContent = km(p.metres)
    row.insertCell().textContent =
      p.gap === null ? '출발' : p.gap.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + ' m'
    row.insertCell().textContent = p.game10.toFixed(2) + '%'
    row.insertCell().textContent = p.height ? p.height.mean.toFixed(2) + ' m' : '—'
    node('ridyParts').append(row)
  }
  set(
    'ridyAlignment',
    '서울 GPX는 공식 뚝섬 표지에서 ' +
      ridy.ttukseom.toFixed(1) +
      ' m 이내를 지나며 게임이 채택한 광나루 표지와는 가장 가까운 곳도 ' +
      Math.round(ridy.gwangnaru) +
      ' m 떨어집니다. 남한강 파일의 제목은 탄금대까지로 되어 있으나, 선의 끝은 공식 충주댐 표지에서 약 ' +
      Math.round(ridy.dam) +
      ' m 거리입니다. 선 전체에서 게임의 탄금대 표지까지 최단거리는 ' +
      km(ridy.tangeum) +
      '입니다.',
  )
  const samples = parts.reduce((s, p) => s + p.samples, 0)
  const max = Math.max(...parts.map((p) => p.portalMax))
  set(
    'ridyMethod',
    '각 GPX에서 5 m 간격으로 뽑은 표본이 게임 중심선과 10 m 이내인 비율을 표시했습니다. 총 ' +
      count(samples) +
      '개 표본은 모두 공식 지도 선과 ' +
      max.toFixed(2) +
      ' m 이내여서 아래 세 본선 GPX의 일치 개수에 더하지 않았습니다. 고도 열은 게임 중심선 18 m 안에 있는 원본 꼭짓점의 평균 절대 차이입니다. 전체 ' +
      count(height.n) +
      '개에서 평균 ' +
      height.mean.toFixed(2) +
      ' m, 95백분위 ' +
      height.p95.toFixed(2) +
      ' m입니다.',
  )
  set(
    'hanJoined',
    '한강 서울 구간은 끝 좌표가 같은 선끼리만 이어 여의도와 광나루를 차례로 지나는 경로를 찾았습니다. 두 경계 지점에서 잘라 잰 길이는 ' +
      han.map((p) => km(p.metres)).join('와 ') +
      '입니다. 같은 지점으로 돌아오는 진입로와 반대편 강변은 더하지 않았습니다.',
  )
  set(
    'chungjuJoined',
    '남한강의 공식 지도 선은 목행교를 지나 탄금대까지 연결되지 않습니다. 마지막으로 도로에 맞닿은 선 끝부터 탄금대까지 게임에서 따르는 도로는 ' +
      km(chungju.metres) +
      '입니다. 이곳의 ' +
      count(chungju.samples) +
      '개 표본 중 바이크매거진 GPX와 10 m 이내인 비율은 ' +
      chungju.within10.bikem +
      '%, Platoon은 ' +
      chungju.within10.platoon +
      '%입니다.',
  )
  go(node('gapLocation'), '탄금대 연결 구간 보기', chungju.start + 1100)
}

type ForkKey = 'wontong' | 'hogye' | 'nakdan' | 'dalseong' | 'musim' | 'sinjeon' | 'susan'
type Fork = {
  key: ForkKey
  focus: number
  start: number
  end: number
  error: number
  metres: Record<'official' | 'bikem' | 'platoon' | 'sprocketry', number>
}
type Comparison = { metres: number; samples: number; checks: Record<string, { within: number[] }> }
type Forks = {
  pairs: Fork[]
  hogye: { start: number; end: number; former: Comparison; current: Comparison }
  access: {
    way: number
    start: number
    end: number
    metres: number
    margin: number[]
    former: number
    replacement: number
    separation: number
    samples: number
    maximum: Record<string, number>
  }
}
const forkLabels: Record<ForkKey, string> = {
  wontong: '충주 원통교',
  hogye: '문경 호계면',
  nakdan: '낙단보 남쪽',
  dalseong: '달성보 남쪽',
  musim: '무심사와 장천우회길',
  sinjeon: '신전길 부근',
  susan: '수산대교와 삼랑진',
}

// Endpoints are samples close to all four comparison lines. Both endpoints
// must project onto the same source line before subtracting their measures.
export function compareForks(forks: Forks, go: (el: HTMLElement, text: string, m: number) => void) {
  const menu = node('fork') as HTMLSelectElement
  const {
    pairs,
    access,
    hogye: { former, current },
  } = forks
  set(
    'forkMeasure',
    '불정교 끝에서 두 경로가 다시 만나는 곳까지 견탄길 경유 ' +
      km(former.metres) +
      '와 별암교 경유 ' +
      km(current.metres) +
      '를 대조했습니다. 각각 5 m 간격으로 ' +
      former.samples +
      '개와 ' +
      current.samples +
      '개 지점을 뽑아 비교한 선에서 10 m 이내인 비율을 계산했습니다.',
  )
  const evidence = node('forkEvidence') as HTMLTableSectionElement
  for (const [name, label] of Object.entries({
    official: '공식 지도',
    bikem: '바이크매거진',
    platoon: 'Platoon',
    sprocketry: 'Sprocketry',
    gpsroute: 'GPS Route Site',
  })) {
    const row = evidence.insertRow()
    row.insertCell().textContent = label
    for (const path of [former, current])
      row.insertCell().textContent = path.checks[name].within[2].toFixed(1) + '%'
  }
  for (const item of pairs) menu.append(new Option(forkLabels[item.key], item.key))
  const render = (key: string) => {
    const item = pairs.find((p) => p.key === key)!
    const { start, end, focus, metres: v, error } = item
    const rows: [string, number][] = [
      ['게임 중심선', end - start],
      ['공식 지도', v.official],
      ['바이크매거진', v.bikem],
      ['Platoon', v.platoon],
      ['Sprocketry', v.sprocketry],
    ]
    const max = Math.max(...rows.map(([, m]) => m))
    const chart = node('forkLines')
    chart.replaceChildren()
    for (const [label, n] of rows) {
      const line = document.createElement('div')
      const span = document.createElement('span')
      span.textContent = label
      const bar = document.createElement('i')
      bar.style.setProperty('--share', (100 * n) / max + '%')
      const value = document.createElement('b')
      value.textContent = km(n)
      line.append(span, bar, value)
      chart.append(line)
    }
    const jumps = node('forkGo')
    jumps.replaceChildren()
    go(jumps, '시작 ' + km(start), start)
    go(jumps, '갈림 구간 보기', focus)
    go(jumps, '끝 ' + km(end), end)
    const explanation: Record<ForkKey, string> = {
      wontong:
        'OSM의 새재 자전거길은 중원대로에서 ' +
        access.metres.toFixed(2) +
        ' m 떨어진 두 점에 연결됩니다. 본차로는 자전거 통행 금지로 표시됩니다. 게임은 남서쪽 진행 방향의 오른쪽 포장면을 따라 약 ' +
        Math.round(access.margin[1] - access.margin[0]) +
        ' m 구간을 추정했습니다. 기존 ' +
        access.former.toFixed(1) +
        ' m 우회로를 ' +
        access.replacement.toFixed(1) +
        ' m로 교체했습니다. 이 구간의 도로 폭과 현재 통행 가능 여부는 현장 확인이 필요합니다.',
      hogye:
        '불정교 끝에서 우회전해 문경대로 옆 자전거길과 별암교를 잇습니다. 2024년 9월 방향 표지와 바이크매거진·Sprocketry가 이쪽으로 이어집니다. 공식 지도와 Platoon은 불정교 전에 갈라지고, GPS Route Site는 견탄길 쪽을 지납니다.',
      nakdan:
        '낙단보에서 구미보 사이입니다. 게임은 공식 지도와 Sprocketry의 거리에 가까운 강변 길을 지납니다. 이 구간에서는 바이크매거진의 경로가 짧습니다.',
      dalseong:
        '게임은 보를 건너기 전에 강변을 따라갑니다. 바이크매거진과 Sprocketry도 이쪽에서 달성보를 지납니다.',
      musim: '게임은 무심사 쪽 제방을 택했습니다. 동쪽 장천우회길로 가는 두 파일의 길이가 더 짧습니다.',
      sinjeon:
        '박진교와 창녕함안보 사이입니다. 이 구간은 바이크매거진이 짧고 게임과 Sprocketry의 길이가 비슷합니다.',
      susan:
        '게임은 수산대교 이후 밀양·삼랑진 쪽 강변을 지납니다. 바이크매거진과 Sprocketry는 반대편 강변으로 가면서 이 구간이 각각 약 ' +
        ((end - start - v.bikem) / 1000).toFixed(1) +
        ' km와 ' +
        ((end - start - v.sprocketry) / 1000).toFixed(1) +
        ' km 짧습니다.',
    }
    set('forkNote', explanation[item.key])
    node('forkAccess').hidden = key !== 'wontong'
    node('forkWork').hidden = key !== 'hogye'
    set(
      'forkPrecision',
      '두 기준점에서 비교한 네 선까지 가장 먼 거리는 ' +
        error.toFixed(2) +
        ' m입니다. 시작과 끝은 게임 중심선의 누적 거리입니다.',
    )
  }
  menu.value = 'susan'
  menu.onchange = () => render(menu.value)
  render(menu.value)
  return (m: number) => {
    const nearby = pairs.find((p) => m >= p.start && m <= p.end)
    if (!nearby || menu.value === nearby.key) return
    menu.value = nearby.key
    render(nearby.key)
  }
}

type BranchLengths = { count: number; lower: number; upper: number; minTotal: number; maxTotal: number }
type MeasuredChoices = {
  options: Record<'south' | 'north', BranchLengths>
  links: Record<'bikem' | 'platoon', { metres: number; gaps: number[] }> & {
    sprocketry: { metres: null; gaps: number[] }
  }
  after: number
  split: number
  join: number
  miryang: { metres: number; at: number; junction: number; main: number; gpx: number[] }
}

function showChoices(
  { options, links, after, split, join, miryang }: MeasuredChoices,
  go: (el: HTMLElement, text: string, m: number) => void,
) {
  const bank = node('bankChoice') as HTMLSelectElement
  const connection = node('linkChoice') as HTMLSelectElement
  const span = (from: number, to: number) => (from / 1000).toFixed(3) + '~' + km(to)
  const render = () => {
    const start = options[bank.value as keyof typeof options]
    const link = links[connection.value as 'bikem' | 'platoon']
    const lower = start.lower + link.metres + after,
      upper = start.upper + link.metres + after
    set('portion1', span(start.lower, start.upper))
    set('portion2', km(link.metres))
    set('portion3', km(after))
    set('portionTotal', span(lower, upper))
    set(
      'choiceMargin',
      '서울·팔당과 남한강의 갈림길을 조합하면 ' +
        start.count +
        '가지 선형이 나옵니다. 안내 거리 633 km와의 차이는 ' +
        span(633000 - upper, 633000 - lower) +
        '입니다.',
    )
    set(
      'joinGaps',
      '목행교 부근에서 새재 출발점까지 공식 지도 선이 직선으로 ' +
        km(split) +
        ' 끊겨 있습니다. 이 구간만 선택한 GPX를 따라 쟀습니다. 연결부 두 곳의 간격(' +
        link.gaps.map((n) => n.toFixed(2) + ' m').join(', ') +
        ')과 상주상풍교의 간격(' +
        join.toFixed(2) +
        ' m)은 더하지 않았습니다. Sprocketry는 연결 지점과 각각 ' +
        links.sprocketry.gaps.map(km).join(', ') +
        ' 떨어져 제외했습니다.',
    )
  }
  bank.onchange = connection.onchange = render
  render()
  set(
    'choiceRule',
    '정서진부터 비내섬까지는 끝점이 같은 선끼리 이었습니다. 여의도·한강 경유지·팔당대교와 남한강 표지를 순서대로 35 m 이내로 지나는 조합만 셌습니다. 상주상풍교에서는 같은 표지를 기준으로 잘라 겹치는 부분을 뺐습니다. 통행 방향과 현장 통제 여부는 별도 확인이 필요합니다.',
  )
  set(
    'spurLength',
    '같은 지도에 있는 영남루 방향 선은 편도 ' +
      km(miryang.metres) +
      '인 별도 지선입니다. 영남루 표지가 본선에서 ' +
      km(miryang.main) +
      ', 세 GPX에서 최소 ' +
      km(Math.min(...miryang.gpx)) +
      ' 떨어져 있어 더하지 않았습니다.',
  )
  go(node('mathLocations'), '영남루 지선 분기점 부근', miryang.at)
}
