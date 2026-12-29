import proj4 from 'proj4'
import { Route } from '../src/route'
import { courtLayout } from '../src/courts'
import { deckFor } from '../src/sites'
import { NearBuildings } from '../src/addresses'
import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { drape } from '../src/drape'
import { isFarm } from '../src/plots'
import type { StreetInfo, GroundArea, Trail } from '../src/atlas'

const read = async (name: string) => JSON.parse(await readFile('public/' + name + '.json', 'utf8'))
const online = 'https://portal.esrikr.com/**'

test.describe('인증센터 간편 명부', () => {
  test.use({ javaScriptEnabled: false })
  test('WebGL과 스크립트를 사용하지 않고 원본 도안 26개와 등록 주소를 보여 준다', async ({ page }) => {
    const resources: string[] = []
    page.on('request', (req) => resources.push(req.url()))
    await page.goto('/stamps.html')
    const cards = page.locator('article')
    await expect(cards).toHaveCount(26)
    const rows = (await readFile('public/stamps.csv', 'utf8'))
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((line) => line.split(','))
    for (const [i, [number, name, , kind, address]] of rows.entries()) {
      const card = cards.nth(i)
      await expect(card.locator('h3 a')).toHaveAttribute('href', './?passport=' + number)
      await expect(card.locator('h3 a')).toContainText(name)
      await expect(card.locator('.meta')).toContainText(kind)
      await expect(card.locator('p')).toHaveText(address)
      await expect(card.locator('.seal')).toHaveAttribute('data-design', number)
    }
    await expect(page.locator('#stop-07')).toContainText('양평군립미술관')
    await expect(page.locator('#stop-04 .options a')).toHaveAttribute(
      'href',
      './accuracy.html?directory&ttukseom',
    )
    expect(new Set(resources.filter((r) => r.includes('stamp_img'))).size).toBe(26)
    expect(resources.some((r) => /\.(wasm|json|glb|bin)$/.test(r))).toBe(false)
    for (const width of [320, 360, 390, 752, 1190]) {
      await page.setViewportSize({ width, height: 750 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
    }
  })
})

test('국토종주 26곳 명부와 스탬프 번호, 공개 CSV, 경유지 분류가 서로 일치한다', async () => {
  const [geo, report, context, ways] = await Promise.all(['route', 'audit', 'context', 'ways'].map(read))
  const { stations } = geo
  const route = new Route(geo, context, ways)
  const [x0, y0] = report.projectionOrigin
  const projection = proj4(
    'EPSG:4326',
    '+proj=tmerc +lat_0=38 +lon_0=127.5 +k=0.9996 +x_0=1000000 +y_0=2000000 +ellps=GRS80 +units=m +no_defs',
  )
  const northGeo = await read('ttukseom')
  const northern = new Route(northGeo, context, northGeo.ways)
  const stamps = route.catalog
  expect(route.stamps).toHaveLength(25)
  expect(northern.stamps).toEqual([stamps[3]])
  expect(route.north).toEqual({ ...northGeo.excursion, station: stamps[3] })
  expect(northGeo.excursion).toMatchObject({
    distance: 320,
    way: 596546874,
    node: 5542663097,
    offsets: { mois: 8.7, osm: 6.6, bike: 10 },
  })
  expect(northGeo.spotHeights).toHaveLength(14)
  for (const m of [0, 10, 159, 290, 320]) {
    const pos = northern.stamps[0].at - 320 + m
    expect(northern.fromGuide(northern.guide(pos))).toBeCloseTo(pos, 5)
  }
  const names = [
    '아라서해갑문',
    '아라한강갑문',
    '여의도',
    '뚝섬전망콤플렉스',
    '광나루자전거공원',
    '능내역',
    '양평자전거쉼터',
    '이포보',
    '여주보',
    '강천보',
    '비내섬',
    '충주탄금대',
    '수안보온천',
    '이화령휴게소',
    '문경불정역',
    '상주상풍교',
    '상주보',
    '낙단보',
    '구미보',
    '칠곡보',
    '강정고령보',
    '달성보',
    '합천창녕보',
    '창녕함안보',
    '양산물문화관',
    '낙동강하굿둑',
  ]
  expect(stamps.map((s: any) => s.name)).toEqual(names)
  expect(new Set(stamps.map((s: any) => s.center.id)).size).toBe(26)
  expect(stamps.filter((s: any) => s.center.kind === '유인').map((s: any) => s.name)).toEqual([
    '아라서해갑문',
    '강천보',
    '상주보',
    '낙단보',
    '강정고령보',
    '낙동강하굿둑',
  ])
  expect(
    ['아라', '한강', '새재', '낙동강'].map(
      (course) => stamps.filter((s: any) => s.center.course.startsWith(course)).length,
    ),
  ).toEqual([2, 9, 5, 10])
  expect(stations.filter((s: any) => s.stamp === null).map((s: any) => [s.name, s.center?.course])).toEqual([
    ['팔당대교', undefined],
    ['행촌교차로', '오천자전거길'],
  ])
  const csv = (await readFile('public/stamps.csv', 'utf8')).trim().split(/\r?\n/).slice(1)
  expect(csv).toHaveLength(26)
  for (const [i, s] of stamps.entries()) {
    const k = stations.indexOf(s)
    expect(s.stamp).toBe(i + 1)
    if (s.north) {
      expect(k).toBe(-1)
      expect(s.center).toMatchObject({
        id: 81,
        kind: '무인',
        address: '서울특별시 광진구 자양동 145-4',
        reference: 'mois',
        offset: 8.7,
      })
    } else {
      expect(s.center).toMatchObject(report.registry.entries[k])
      expect(s.center.reference).toBe(report.stationChecks[k].reference)
      expect(s.center.offset).toBe(report.stationOffsets[k])
    }
    const [
      number,
      name,
      course,
      kind,
      address,
      guide,
      at,
      lat,
      lon,
      pickupLat,
      pickupLon,
      offset,
      access,
      condition,
      id,
      source,
      requirement,
    ] = csv[i].split(',')
    expect(requirement).toBe(
      s.north ? '서울 북단 · 광나루와 택1' : s.stamp === 5 ? '서울 남단 · 뚝섬과 택1' : '공통',
    )
    const p = (s.north ? northern : route).frame(s.at).p
    const [mx, my] = projection.forward([+lon, +lat])
    const [cx, cy] = projection.forward([+pickupLon, +pickupLat])
    assert(Math.hypot(mx - x0 - s.pos[0], y0 - my - s.pos[1]) < 0.009)
    assert(Math.hypot(cx - x0 - p.x, y0 - cy - p.z) < 0.009)
    assert(Math.abs(Math.hypot(s.pos[0] - p.x, s.pos[1] - p.z) - s.center.offset) <= 0.050001)
    if (s.north) expect([guide, at]).toEqual(['', ''])
    else assert(Math.abs(+guide - route.guide(s.at)) < 0.00051)
    expect(source).toBe(
      (
        { mois: '행정안전부 공공데이터', osm: 'OpenStreetMap', bike: '자전거행복나눔 지도' } as Record<
          string,
          string
        >
      )[s.center.reference],
    )
    expect([Number(number), name, course, kind, address, Number(at), Number(id)]).toEqual([
      s.stamp,
      s.name,
      s.center.course,
      s.center.kind,
      s.center.address,
      s.north ? 0 : s.at,
      Number(s.center.id),
    ])
    expect([Number(offset), Number(access)]).toEqual([s.center.offset, s.access?.metres ?? 0])
    expect(condition).toBe(
      s.north ? '한강 북단 별도 구간 320 m' : s.access ? '본선 진입로 분기점' : '본선 통과',
    )
    assert(+lat > 35 && +lat < 38 && +lon > 126 && +lon < 130 && (s.north || (+guide > 0 && +guide <= 633)))
  }
})

test('다섯 구간의 633 km, 지도 중심선, 비교 자료와 고도 단면이 일치한다', async () => {
  const [data, report, ways, roads] = await Promise.all(['route', 'audit', 'ways', 'roads'].map(read))
  const { points, stations, profile, step } = data
  expect(stations).toHaveLength(27)
  expect(report.sections.map((r: any) => r.guide)).toEqual([21, 56, 132, 100, 324])
  expect(report.sections.reduce((a: number, r: any) => a + r.guide, 0)).toBe(633)
  let measured = 0
  for (let i = 1; i < points.length; i++) {
    const edge = Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    assert(edge > 0)
    measured += edge
  }
  expect(measured).toBeCloseTo(report.length, 1)
  expect(report.length).toBeCloseTo(603670.42, 2)
  expect(stations.at(-1).at).toBe(report.length)
  expect(report.sections.map((r: any) => r.end)).toEqual([1, 4, 11, 16, 26].map((i) => stations[i].at))
  expect(report.sections.map((s: any) => s.continuous?.metres ?? null)).toEqual([
    20544.67,
    null,
    null,
    98949.19,
    301307.17,
  ])
  expect(report.safety).toMatchObject({
    lines: 25,
    portalLines: 26,
    matched: 25,
    matchedVertices: 13500,
    counts: [1, 10, 12, 1, 1],
  })
  report.sections.forEach((s: any, i: number) => {
    if (s.continuous) expect(Math.abs(report.safety.parts[i] - s.continuous.metres)).toBeLessThan(0.02)
    else expect(report.safety.parts[i]).toBeNull()
  })
  const { pairs, access, hogye } = report.forks
  expect(hogye).toMatchObject({
    start: 271500.845,
    end: 274936.196,
    former: { metres: 3204.223, samples: 641 },
    current: { metres: 3435.352, samples: 688 },
  })
  expect(
    ['bikem', 'sprocketry', 'gpsroute', 'official', 'platoon'].map((name) => [
      hogye.former.checks[name].within[2],
      hogye.current.checks[name].within[2],
    ]),
  ).toEqual([
    [2.652, 97.238],
    [2.964, 99.273],
    [99.376, 2.035],
    [0, 0],
    [0, 0],
  ])
  expect(pairs).toHaveLength(7)
  expect(access).toMatchObject({ way: 56023768, metres: 22.15 })
  for (const f of pairs) {
    assert(f.start < f.focus && f.focus < f.end && f.error <= 5)
    for (const metres of Object.values<number>(f.metres)) assert(metres > 0 && metres < 40000)
  }
  const { han, chungju } = report.continuity
  expect(han).toEqual([
    { pieces: 5, metres: 52435.22 },
    { pieces: 5, metres: 52621.26 },
  ])
  expect(chungju.end - chungju.start).toBeCloseTo(chungju.metres, 2)
  expect(chungju.samples).toBe(724)
  expect(chungju.within10).toMatchObject({ bikem: 100, platoon: 94.48, official: 0.97 })
  const choices = report.continuity.itineraries
  expect(choices.options.south).toMatchObject({ count: 16, minTotal: 600784.68, maxTotal: 601524.63 })
  expect(choices.options.north).toMatchObject({ count: 8, minTotal: 602519.85, maxTotal: 603073.76 })
  expect(choices.links.sprocketry.metres).toBeNull()
  expect(choices.links.bikem.gaps).toEqual([0.46, 3.66])
  expect(choices.join).toBeCloseTo(6.89)
  expect(choices.miryang).toMatchObject({ metres: 13635.23, main: 8865.98, junction: 4.51 })
  const { ridy } = report
  expect(ridy.parts.map((x: any) => x.course)).toEqual([17, 599, 19, 20, 22])
  expect(ridy.parts.map((x: any) => x.gap)).toEqual([null, 0, 0, 7213.45, 111.25])
  expect(ridy.parts.reduce((a: number, p: any) => a + p.advertised, 0)).toBe(6050)
  expect(ridy.metres).toBeCloseTo(604782.93, 2)
  expect(ridy.parts.every((x: any) => x.portal10 === 100 && x.portalMax < 6)).toBeTruthy()
  expect(ridy.dam).toBeLessThan(70)
  expect(ridy.tangeum).toBeGreaterThan(1000)
  expect(ridy.height).toMatchObject({ n: 3239, mean: 5.07 })
  expect(report.safety.maxMatchedMm).toBeLessThan(5)
  expect(report.geometry.geodesic3D - report.geometry.geodesic).toBeCloseTo(180.73, 1)
  expect(report.geometry.projected3D).toBeGreaterThan(report.length)
  expect(report.geometry.projected3D).toBeLessThan(report.length + 300)
  expect(step).toBe(10)
  expect(profile.length).toBeGreaterThan(report.length / step)
  expect(Math.max(...profile) / 100).toBeCloseTo(548, 0)
  expect(data.overpasses).toHaveLength(8)
  for (const [over, under] of data.overpasses) {
    const y = (s: number) => {
      const i = Math.floor(s / step)
      return 0.01 * (profile[i] + (profile[i + 1] - profile[i]) * (s / step - i))
    }
    assert(y(over) > y(under) + 5)
  }
  expect(ways.filter((w: any) => w[3] === 1).length).toBeGreaterThan(60)
  expect(roads.filter((r: any) => r[1] > 0)).toHaveLength(895)
  expect(roads.filter((r: any) => r[1] < 0)).toHaveLength(1)
  expect(roads.some((r: any) => r[1] === access.way)).toBe(false)
  expect(Math.max(...Object.values<number>(access.maximum))).toBeLessThan(10)
  expect(access.separation).toBeGreaterThan(5)
  expect(access.samples).toBe(25)
  expect(roads.some((s: any) => s[1] === 531385065)).toBe(false)
  expect(roads.find((s: any) => s[1] === 277953861)?.[0]).toBeCloseTo(409258.011, 2)
  expect(report.samples).toBe(1 + Math.ceil(report.length / report.step))
  expect(report.stationChecks.filter((c: any) => c.node)).toHaveLength(26)
  expect(report.stationOffsets).toHaveLength(27)
  expect(stations.filter((s: any) => s.access).map((s: any) => s.at)).toEqual([
    243106.99, 248192.51, 458854.08,
  ])
  for (const { access, pos } of stations) {
    if (!access) continue
    const line = access.line
    let length = 0
    for (let i = 1; i < line.length; i++)
      length += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])
    expect(length).toBeCloseTo(access.metres, 1)
    expect(Math.hypot(pos[0] - line.at(-1)[0], pos[1] - line.at(-1)[1])).toBeCloseTo(access.gap, 1)
    expect(access.gap).toBeLessThan(13)
  }
  expect(report.stationChecks[23].gpx).toEqual([139.3, 14.8, 13.9, 140.4])
  expect(report.summary.either.within[2]).toBeCloseTo(98.836, 2)
  expect(report.summary.both.within[2]).toBeCloseTo(81.114, 2)
  expect(report.summary.any.within[2]).toBeCloseTo(99.482, 2)
  expect(report.summary.majority.within[2]).toBeCloseTo(93.859, 2)
  expect(report.summary.all.within[2]).toBeCloseTo(77.5, 2)
  expect(report.rider.lane).toBeCloseTo(19939.75, 1)
  expect(report.rider.track).toBeCloseTo(11993.21, 1)
  expect(report.rider.noFoot).toBeCloseTo(3912.72, 1)
  expect(report.rider.minEdge).toBeGreaterThan(0.4)
  const rider = gunzipSync(await readFile('public/rider.bin'))
  expect(rider.length).toBe(report.samples * 12)
  const sample = (269535 / 5) * 12
  expect(rider.readUInt16LE(sample)).toBeGreaterThan(20)
  expect(roads.filter((r: any) => r[9][4] === 1)).toHaveLength(4)
  expect(report.checks.map((c: any) => c.parts[4])).toEqual([288747.36, 301563.31, 294475.12, null])
  expect(report.checks[2].parts.slice(2, 4)).toEqual([null, null])
  expect(report.checks[1].portalWithin10cm).toBeGreaterThan(96)
  const bytes = gunzipSync(await readFile('public/deviations.bin'))
  expect(bytes.length).toBe(report.samples * 12)
  expect(report.columns).toEqual(['osm', 'bikem', 'platoon', 'official', 'sprocketry', 'gpsroute'])
  expect(report.fourth.unresolved).toEqual([])
  expect(report.fourth.intervals.map((s: { within10: number }) => s.within10)).toEqual([100])
  expect(report.fourth).toMatchObject({ markers: 26, north: 702.5, south: 1.73 })
  const counts = Array(13).fill(0)
  for (let i = 0; i < bytes.length; i += 12) {
    let n = 0
    for (let col = 0; col < 5; col++)
      if (bytes.readUInt16LE(i + col * 2) <= 100) {
        counts[col]++
        if (col !== 0 && col !== 3) n++
      }
    for (let j = 0; j < n; j++) counts[5 + j]++
    if (bytes.readUInt16LE(i + 10) <= 100) {
      counts[8]++
      n++
    }
    for (let j = 0; j < n; j++) counts[9 + j]++
  }
  for (const [i, label] of [
    'osm',
    'bikem',
    'platoon',
    'official',
    'sprocketry',
    'any',
    'majority',
    'all',
    'gpsroute',
    'oneOfFour',
    'twoOfFour',
    'threeOfFour',
    'fourOfFour',
  ].entries()) {
    // 0.1 m quantization preserves which side of 10 m a point falls on.
    expect(Math.abs((counts[i] * 100) / report.samples - report.summary[label].within[2])).toBeLessThan(
      0.00051,
    )
  }
})

test('지형 타일과 교량의 고도, 접속 도로, 건축물 출처를 전체 검사한다', async () => {
  const { tiles, counts, deckInterval, rideWays } = await read('context')
  const { roadDecks } = await read('route')
  const sections = new Map<number, import('../src/route').RoadDeck>(
    roadDecks.map((d: import('../src/route').RoadDeck) => [d.way, d]),
  )
  expect(sections.size).toBe(14)
  const linkedDecks = new Set<number>()
  const paldangWays = new Set<number>()
  const bridges = new Map<number, number[]>(),
    ends = new Map<string, number>()
  const joins = new Map<string, number>()
  const rails = new Map<number, import('../src/atlas').RailTrack>()
  const railTies = new Set<string>()
  let wiredDecks = 0
  const borders = new Map<string, Uint8Array[]>()
  let mapped = 0,
    optical = 0,
    interpolated = 0
  const stops = new Map<string, any[]>()
  let yearTags = 0,
    carriageTags = 0
  let inventory = 0,
    profiles = 0,
    adjusted = 0,
    sideDecks = 0
  const facilities = new Set<string>()
  const sources = Array(11).fill(0)
  const lights = new Set<string>()
  let buildings = 0,
    features = 0,
    canopy = 0,
    treeCount = 0,
    localHeight = 0,
    rail = 0,
    branches = 0,
    marked = 0,
    tagged = 0,
    joined = 0
  const { points: centre } = await read('route')
  const vertices = new Map<string, number[]>()
  const nodes = new Set<number>()
  const widths = new Map<number, number>(),
    localWidths = new Map<number, number>()
  let station = 0
  for (const [i, p] of centre.entries()) {
    if (i) station += Math.hypot(p[0] - centre[i - 1][0], p[1] - centre[i - 1][1])
    vertices.set(station.toFixed(2), p)
  }
  const extras = new Map<string, number>()
  const titles = [0, 0, 0, 0, 0],
    localTitles = [0, 0]
  const plots = new Map<number, GroundArea>()
  const trails = new Map<string, Trail>()
  let copies = 0
  const streets = new Map<number, StreetInfo>()
  const routes = new Map<
    number,
    { start: number; length: number; total: number; direction: number; a: string; b: string }[]
  >()
  function street(line: number[], info?: StreetInfo) {
    if (!info) return
    const [id, name, kind, lanes, sign, width, drive] = info
    assert(
      id > 0 &&
        typeof name === 'string' &&
        kind.length &&
        lanes >= 0 &&
        lanes <= 12 &&
        Math.abs(sign) <= 1 &&
        width >= 0,
    )
    if (streets.has(id)) {
      assert.deepEqual(streets.get(id), info)
      return
    }
    streets.set(id, info)
    if (!drive) return
    const [group, axis, at, total, pace] = drive
    assert(
      group > 0 &&
        Math.abs(axis) === 1 &&
        at >= 0 &&
        at <= total &&
        total >= 1580 &&
        pace >= 32 &&
        pace <= 61,
    )
    let length = 0
    for (let i = 2; i < line.length; i += 2)
      length += Math.hypot(line[i] - line[i - 2], line[i + 1] - line[i - 1]) * 10
    assert(length >= 100)
    const ends = [line.slice(0, 2).join(','), line.slice(-2).join(',')]
    if (axis < 0) ends.reverse()
    if (!routes.has(group)) routes.set(group, [])
    routes.get(group)!.push({
      start: axis > 0 ? at : at - length,
      length,
      total,
      direction: sign * axis,
      a: ends[0],
      b: ends[1],
    })
  }
  const offset = 129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2
  for (const [x, z] of tiles) {
    const prefix = 'public/land/' + x + '_' + z
    const [bin, chm] = await Promise.all([readFile(prefix + '.bin'), readFile(prefix + '.chm')])
    const canopyFile = gunzipSync(chm)
    assert(canopyFile.byteLength >= 65536 && (canopyFile.byteLength - 65536) % 4 === 0)
    canopy += (canopyFile.byteLength - 65536) / 4
    const payload = gunzipSync(bin)
    const grid = payload.subarray(129 ** 2 * 4, 129 ** 2 * 4 + 513 ** 2)
    const bank = payload.subarray(129 ** 2 * 4 + 513 ** 2, 129 ** 2 * 4 + 2 * 513 ** 2)
    for (let j = 0; j < 512; j++) {
      for (let i = 0; i < 512; i++) {
        const k = j * 513 + i,
          kind = grid[k]
        if ((kind & 63) === 1) {
          if (bank[k] < 128) throw Error('positive bank on water')
          if (kind === 129) optical++
          else if (kind === 193) interpolated++
          else if (kind === 1) mapped++
          else throw Error('unexpected water tag')
        } else if (kind > 7 || bank[k] >= 128) throw Error('bad site or bank')
      }
    }
    const edge = (start: number, step: number) =>
      Uint8Array.from({ length: 513 }, (_, j) => (grid[start + step * j] > 128 ? grid[start + step * j] : 0))
    borders.set(x + '_' + z, [edge(0, 1), edge(512 * 513, 1), edge(0, 513), edge(512, 513)])
    const [sites, crossings, roads, points, , arms, marks, areas = [], paths = [], treeSurvey, lampSurvey] =
      JSON.parse(payload.toString('utf8', offset))
    if (lampSurvey) {
      const [names, records] = lampSurvey
      assert(records.length % 4 === 0 && names.length > 0)
      for (let k = 0; k < records.length; k += 4) {
        assert(records[k] >= 0 && records[k] < 40960 && records[k + 1] >= 0 && records[k + 1] < 40960)
        assert(names[records[k + 2]] && records[k + 3] < 65536 && records[k + 3] >= 0)
        const name = names[records[k + 2]] + records[k + 3]
        assert(!lights.has(name))
        lights.add(name)
      }
    }
    if (treeSurvey) {
      const [species, roads, records] = treeSurvey
      assert(records.length % 4 === 0 && species.length > 0 && roads.length > 0)
      for (let i = 0; i < records.length; i += 4) {
        const h = records[i + 2]
        assert(records[i] >= 0 && records[i] < 40960 && records[i + 1] >= 0 && records[i + 1] < 40960)
        assert(species[h >>> 6] && species[h >>> 6] !== '공분' && roads[records[i + 3]] != null)
        assert((h & 31) >= 3 && (h & 31) <= 29)
        if (!(h & 32)) localHeight++
        treeCount++
      }
    }
    for (const item of areas) {
      const [id, kind, , , , rings, [a, b, c, d, x, z, l, r, theta, size]] = item
      if (plots.has(id)) assert.deepEqual(item, plots.get(id))
      else plots.set(id, item)
      assert(
        id !== 0 && kind && a <= x && c >= x && b <= z && d >= z && l >= r && r > 0 && theta >= 0 && size > 0,
      )
      for (const ring of rings) {
        assert(ring.length % 2 === 0 && ring.length >= 6)
        for (let i = 0; i < ring.length; i += 2)
          assert(ring[i] >= 2 * a && ring[i] <= 2 * c && ring[i + 1] >= 2 * b && ring[i + 1] <= 2 * d)
      }
    }
    for (const path of paths) {
      const [id, part, kind, code, dm, line, label, surface, tag, subtype] = path
      assert(
        Number.isInteger(id) && id > 0 && part >= 0 && kind && dm >= 8 && dm <= 100 && code >= 0 && code <= 6,
      )
      assert(
        typeof label === 'string' &&
          typeof surface === 'string' &&
          typeof subtype === 'string' &&
          (tag === 0 || tag === 1),
      )
      assert(line.length >= 4 && line.length % 2 === 0 && line.every(Number.isInteger))
      const key = id + '-' + part
      if (trails.has(key)) assert.deepEqual(path, trails.get(key))
      trails.set(key, path)
      copies++
    }
    features += points.length
    for (const entry of points) {
      if (entry[3] !== 'tago') continue
      const [kind, x, z, , name, , , , , ref] = entry
      const [id, bis, chainage, distance, d] = ref
      assert(kind === 'bus' && name && id && bis && Number.isFinite(x + z + chainage + distance))
      assert(distance >= 0 && distance <= 220 && chainage >= 0 && chainage <= 603670.42)
      assert(d === null || (d >= 0 && d <= 12))
      assert(!stops.has(id))
      stops.set(id, entry)
    }
    for (const [kind, x, z, source, , , , , survey] of points) {
      if (!survey) continue
      const [title, px, pz, serial, mode, n] = survey
      assert(title && serial > 0 && Number.isFinite(x + z + px + pz))
      assert(Math.hypot(x - px, z - pz) <= 24.15)
      const key = source === 'city' ? 'cityAdded' : 'cityMatched'
      extras.set(key, (extras.get(key) ?? 0) + 1)
      if (kind === 'rental') {
        assert(Number.isInteger(n) && n > 0 && ['LCD', 'QR'].includes(mode))
        extras.set('cityRentals', (extras.get('cityRentals') ?? 0) + 1)
        extras.set('citySlots', (extras.get('citySlots') ?? 0) + n)
      } else {
        assert(kind === 'toilet' && n === 0 && ['공공개방', '민간개방'].includes(mode))
        extras.set('cityRestrooms', (extras.get('cityRestrooms') ?? 0) + 1)
      }
    }
    for (const [kind, x, z, source, label, id, plate, tunnel] of points)
      if (source === 'seoul') {
        assert(
          kind === 'access' && id > 0 && label.length && Number.isFinite(x + z) && [0, 1].includes(plate),
        )
        extras.set('seoul', (extras.get('seoul') ?? 0) + 1)
        if (tunnel) {
          const [way, px, pz, dx, dz, width, distance, trail] = tunnel
          assert(way > 0 && trail > 0 && width >= 0 && width <= 10 && distance <= 21)
          assert(Math.abs(Math.hypot(dx, dz) - 1) < 0.00001)
          assert(Math.abs(Math.hypot(px - x, pz - z) - distance) < 0.01)
          extras.set('entranceTunnels', (extras.get('entranceTunnels') ?? 0) + 1)
        }
        if (plate) extras.set('entrancePlates', (extras.get('entrancePlates') ?? 0) + 1)
      }
    for (const [kind, x, z, source, , id] of points)
      if (['water_tap', 'picnic_table', 'guidepost'].includes(kind)) {
        assert(id > 0 && source === 'osm' && Number.isFinite(x + z))
        extras.set(kind, (extras.get(kind) ?? 0) + 1)
      }
    for (const [at, id, kind, dm, path, , tag, oneway] of arms) {
      const p = vertices.get(at.toFixed(2))
      assert(p && Math.hypot(p[0] - 0.1 * path[0], p[1] - 0.1 * path[1]) <= 0.072)
      assert(
        id > 0 &&
          kind >= 0 &&
          kind <= 5 &&
          dm >= 11 &&
          dm <= 180 &&
          path.length >= 4 &&
          path.length % 2 === 0,
      )
      assert((tag === 0 || tag === 1) && (oneway === 1 || oneway === 0))
      let length = 0
      for (let i = 2; i < path.length; i += 2)
        length += 0.1 * Math.hypot(path[i] - path[i - 2], path[i + 1] - path[i - 1])
      assert(length > 0 && length < 44.6)
      nodes.add(at)
      branches++
      tagged += tag
      widths.set(id, dm)
    }
    for (const [at, id] of marks) {
      assert(vertices.has(at.toFixed(2)) && id > 0)
      marked++
    }
    buildings += sites.length
    for (const [ring, dm, , source, , , , levels, holes, title, parts, match] of sites) {
      if (title) {
        assert(source === 4 || source === 5)
        assert(!holes || Array.isArray(holes))
        const [use, frame, roof, approved, classified, local] = title
        if (local) {
          const [pct, inside] = local
          assert(pct >= 75 && pct <= 100 && inside >= 10 && Number.isInteger(pct) && Number.isInteger(inside))
          localTitles[source - 4]++
        }
        assert(typeof use === 'string' && typeof frame === 'string' && typeof roof === 'string')
        assert(!approved || (approved >= 1850 && approved <= 2026))
        titles[0] += Number(!!use)
        titles[1] += Number(!!frame)
        titles[2] += Number(!!roof && roof !== '기타지붕')
        titles[3] += Number(!!approved)
        titles[4] += classified
      } else assert(source !== 4 && source !== 5)
      assert(ring.length >= 6 && ring.length % 2 === 0)
      assert(source >= 0 && source < 11 && source !== 7)
      if (source === 10) assert(dm === 170 && ring[0] * 0.5 >= 28375 && ring[0] * 0.5 < 28454)
      if (source === 8 || source === 9) {
        assert(!parts && !title && match && match[0] >= 55 && match[0] <= 100 && match[1] >= 0)
        if (source === 9) assert(Number.isInteger(levels) && levels * 30 === dm)
        else if (levels) assert(dm >= 23 * levels && dm <= 55 * levels)
      } else assert(!match)
      sources[source]++
    }
    for (const [line, width, deck, mode, , id, , record, beside, info, track] of crossings) {
      assert(id > 0 && width > 0)
      if (info) {
        assert(info[0] === id && mode === 0)
        street(line, info)
      }
      if (bridges.has(id)) {
        assert.deepEqual(bridges.get(id), deck)
        continue
      }
      bridges.set(id, deck)
      if (record) {
        inventory++
        if (record.records.includes('115727')) {
          assert(
            record.title === '팔당대교' && record.rawWidth === 24 && record.spanCount === 18 && record.split,
          )
          paldangWays.add(id)
        }
        const section = sections.get(id)
        if (section) {
          linkedDecks.add(id)
          assert(mode === 2 && record.records.includes(section.id))
          assert(section.name === record.title && record.spanCount === section.spans)
          assert(section.effective === record.carriage && section.width === record.rawWidth)
          assert(Math.abs(section.end - section.start - record.length) < record.length * 0.1)
        }
        if (record.year) {
          assert(record.year >= 1900 && record.year <= 2025)
          yearTags++
        }
        if (record.carriage) {
          assert(record.carriage > 0 && record.carriage <= record.rawWidth)
          carriageTags++
        }
        assert(
          record.spanCount > 0 && record.rawWidth > 0 && record.title && record.area && record.records.length,
        )
        if (record.heightModel) {
          assert(record.height >= 3.5)
          profiles++
        }
        if (record.widthModel) {
          assert(width === record.width)
          adjusted++
        }
        for (const facility of record.records) facilities.add(facility)
        assert(Math.abs(record.total - record.length) <= Math.max(5.6, 0.146 * record.length))
      }
      if (beside) {
        sideDecks++
        assert(beside[0] > 0 && beside[0] <= width && Math.abs(beside[1]) <= width * 0.25)
      }
      if (mode === 1) {
        rail++
        assert(typeof track[0] === 'string' && [0, 1].includes(track[1]))
        wiredDecks += track[1]
      } else assert(!track)
      let k = 0
      for (let j = 2; j < line.length; j += 2) {
        const meters = Math.hypot(line[j] - line[j - 2], line[j + 1] - line[j - 1])
        const n = Math.max(1, Math.ceil(meters / deckInterval))
        for (let i = 0; i < n; i++, k++)
          assert(Math.abs(deck[k + 1] - deck[k]) * 0.1 <= 0.06001 * Math.max(0.4, meters / n) + 0.10001)
      }
      assert(k === deck.length - 1)
      for (const first of [true, false]) {
        const pos = (first ? line.slice(0, 2) : line.slice(-2)).join(',')
        const height = first ? deck[0] : deck.at(-1)
        if (ends.has(pos)) assert(ends.get(pos) === height)
        ends.set(pos, height)
      }
    }
    for (const [line, width, a, b, way, , info, track] of roads) {
      street(line, info)
      if (width < 0) {
        const [id, name, wire, main, layer, gauge, heights] = track
        assert(id > 0 && !info && typeof name === 'string' && [0, 1].includes(wire) && [0, 1].includes(main))
        assert(Number.isInteger(layer) && [0, 1435].includes(gauge))
        if (rails.has(id)) assert.deepEqual(rails.get(id), track)
        rails.set(id, track)
        let k = 0
        for (let j = 2; j < line.length; j += 2) {
          const d = Math.hypot(line[j] - line[j - 2], line[j + 1] - line[j - 1])
          const n = Math.max(1, Math.ceil(d / 18 - 1e-9))
          for (let i = 0; i < n; i++, k++)
            assert(Math.abs(heights[k] - heights[k + 1]) * 0.01 < (0.06 * d) / n + 0.01001)
        }
        assert(k === heights.length - 1)
        if (a != null) {
          assert(a * 10 === heights[0])
          railTies.add(line.slice(0, 2).join(','))
        }
        if (b != null) {
          assert(b * 10 === heights.at(-1))
          railTies.add(line.slice(-2).join(','))
        }
      } else assert(!track)
      if (way) {
        localWidths.set(way, Math.round(width * 10))
        joined++
      }
      if (a != null) joins.set(line.slice(0, 2).join(','), a)
      if (b != null) joins.set(line.slice(-2).join(','), b)
    }
  }
  expect(tiles).toHaveLength(314)
  const tracks = [...rails.values()]
  const railCounts = [
    tracks.length,
    tracks.filter((t) => t[2]).length,
    tracks.filter((t) => t[5]).length,
    tracks.reduce((a, t) => a + t[6].length, 0),
    railTies.size,
    wiredDecks,
  ]
  expect(railCounts).toEqual([
    counts.surfaceRails,
    counts.railWires,
    counts.railGauge,
    counts.railLevels,
    counts.railLinks,
    counts.railDeckWires,
  ])
  expect(railCounts).toEqual([454, 361, 387, 16508, 194, 211])
  const one = bridges.get(399014827)!,
    two = bridges.get(399014829)!.slice().reverse()
  expect(Math.max(...one.map((h, i) => Math.abs(h - two[i])))).toBeLessThanOrEqual(3)
  expect(mapped).toBe(counts.mappedWaterCells)
  expect(optical).toBe(counts.waterCells)
  expect(interpolated).toBe(counts.waterJoinCells)
  expect(interpolated).toBeGreaterThan(8000)
  expect(optical).toBeGreaterThan(250000)
  for (const [x, z] of tiles) {
    const [, s, , e] = borders.get(x + '_' + z)!
    const below = borders.get(x + '_' + (z + 1)),
      right = borders.get(x + 1 + '_' + z)
    if (below) assert.deepEqual(s, below[0])
    if (right) assert.deepEqual(e, right[2])
  }
  const excluded = new Set<number>((await read('roads')).map((r: any[]) => r[1]))
  for (const [id, , , , , , drive] of streets.values())
    if (drive) assert(!widths.has(id) && !excluded.has(id))
  expect(new Set(rideWays)).toEqual(new Set((await read('roads')).map((r: any) => r[1]).filter(Boolean)))
  expect(copies).toBe(counts.trailCopies)
  expect(trails.size).toBe(counts.trailPieces)
  expect(new Set([...trails.values()].map((path) => path[0])).size).toBe(counts.trailWays)
  expect([...trails.values()].filter((path) => path[8])).toHaveLength(counts.trailWidth)
  expect([...trails.values()].filter((path) => path[7])).toHaveLength(counts.trailFinish)
  expect(titles).toEqual([
    counts.titleUse,
    counts.titleFrame,
    counts.titleRoof,
    counts.titleIssued,
    counts.titleRoofNote,
  ])
  expect(plots.size).toBe(counts.plots)
  expect(plots.size).toBe(1319)
  const ponds = [...plots.values()].filter((p) => p[1] === 'pond')
  expect(ponds).toHaveLength(counts.ponds)
  expect(ponds).toHaveLength(34)
  expect(ponds.find((p) => p[0] === 554852766)?.[6][9]).toBe(188)
  expect(counts.matchReviewed).toBe(2)
  expect(localTitles).toEqual([counts.busanHeight, counts.busanLevels])
  expect([
    counts.matchBusan,
    ...localTitles,
    counts.busanQualifiedChecks,
    counts.busanQualifiedEqual,
  ]).toEqual([588, 499, 89, 700, 700])
  expect(counts.registryHeight).toBe(4880 + counts.busanHeight)
  expect(counts.registryLevels).toBe(1032 + counts.busanLevels)
  const grounds = [...plots.values()]
  for (const id of [614205742, 1150662655]) expect(courtLayout(plots.get(id)!, grounds).parent).toBe(true)
  const many = courtLayout(plots.get(864687020)!, grounds)
  expect(many.nx * many.nz).toBeGreaterThan(1)
  for (const p of grounds) {
    const layout = courtLayout(p, grounds)
    assert(layout.nx * layout.nz <= 28)
    if (p[1] !== 'pitch') assert(!layout.parent && layout.nx * layout.nz === 1)
  }
  for (const [type, total] of Object.entries(counts.plotTypes))
    expect([...plots.values()].filter((p) => p[1] === type)).toHaveLength(Number(total))
  expect([...plots.values()].filter((p) => p[3])).toHaveLength(counts.taggedSurfaces)
  // The 4 m / 8 m rings must retain the mapped area including holes.
  let covered = 0
  for (const area of plots.values()) {
    const [a, b, c, d, x, z, , , , size] = area[6]
    const ox = Math.round(x / 64) * 64,
      oz = Math.round(z / 64) * 64
    if (isFarm(area[1]) || Math.max(c - ox, d - oz, ox - a, oz - b) > 336 || size >= 115000) continue
    let total = 0
    for (const _ of drape(area, ox, oz, 336, (ring, rev) => {
      for (let i = 4; i < ring.length; i += 2) {
        const twice =
          (ring[i - 2] - ring[0]) * (ring[i + 1] - ring[1]) - (ring[i] - ring[0]) * (ring[i - 1] - ring[1])
        assert((rev ? twice : -twice) > -1e-6)
        total += Math.abs(twice) * 0.5
      }
    })) {
    }
    assert(Math.abs(total - size) < 0.501, 'Drape ' + area[0] + ' expected ' + size + ' got ' + total)
    covered++
  }
  expect(covered).toBeGreaterThan(1000)
  expect(streets.size).toBe(counts.streetWays)
  for (const [i, key] of [
    'streetNames',
    '',
    'streetLanes',
    'streetOneWay',
    'streetWidths',
    'driveWays',
  ].entries()) {
    if (key) expect([...streets.values()].filter((r) => r[i + 1]).length).toBe(counts[key])
  }
  expect(routes.size).toBe(counts.driveRoutes)
  for (const segments of routes.values()) {
    segments.sort((a, b) => a.start - b.start)
    const first = segments[0],
      last = segments.at(-1)!
    assert(Math.abs(first.start) <= 0.501 && Math.abs(last.total - last.start - last.length) <= 1.001)
    for (let i = 1; i < segments.length; i++) {
      const a = segments[i - 1],
        b = segments[i]
      assert(a.b === b.a && a.total === b.total && a.direction === b.direction)
      assert(Math.abs(a.start + a.length - b.start) <= 1.001)
    }
  }
  expect(nodes.size).toBe(counts.junctions)
  expect(branches).toBe(counts.roadArms)
  expect(tagged).toBe(counts.taggedArms)
  expect(marked).toBe(counts.markedCrossings)
  expect(joined).toBe(counts.joinedRoads)
  for (const [id, w] of localWidths) assert(widths.get(id) === w)
  for (const name of [
    'water_tap',
    'guidepost',
    'picnic_table',
    'seoul',
    'entrancePlates',
    'entranceTunnels',
    'cityAdded',
    'cityMatched',
    'cityRentals',
    'citySlots',
    'cityRestrooms',
  ])
    expect(extras.get(name)).toBe(counts[name])
  expect(inventory).toBe(counts.inventoryWays)
  expect(profiles).toBe(counts.inventoryProfiles)
  expect(adjusted).toBe(counts.inventoryWidths)
  expect(facilities.size).toBe(counts.inventoryRecords)
  expect(sideDecks).toBe(counts.sideDecks)
  expect(bridges.size).toBe(counts.bridgeWays)
  expect(rail).toBe(counts.railBridges)
  expect(joins.size).toBe(counts.bridgeJoins)
  for (const [xy, h] of joins) assert(ends.get(xy) === h)
  expect(sources).toEqual([
    counts.noHeight,
    counts.tagHeight,
    counts.storeys,
    counts.localPrior,
    counts.registryHeight,
    counts.registryLevels,
    counts.globalModel,
    0,
    counts.seoulHeight,
    counts.seoulLevels,
    counts.facilityHeight,
  ])
  expect(counts).toMatchObject({
    facilityHeight: 2,
    seoulHeight: 1482,
    seoulLevels: 736,
    seoulPairs: 4992,
    seoulHeightChecks: 1164,
    seoulHeightWithin: 1130,
    seoulHeightMAE: 0.34,
  })
  expect(features).toBe(counts.features)
  expect(counts).toMatchObject({
    tagoRows: 227102,
    tagoNear: 1115,
    tagoDistinct: 962,
    tagoClose: 294,
    tagoOSM: 242,
  })
  expect(stops.size).toBe(counts.tagoNear)
  expect(stops.get('CHB272032032')![9]).toEqual([
    'CHB272032032',
    '충주BIS',
    225942.02,
    4.95,
    null,
    'CHB272032032',
  ])
  expect(stops.get('JCB272032031')![9][5]).toBe('CHB272032031')
  for (const entry of stops.values()) {
    const primary = stops.get(entry[9][5])!
    assert(primary && primary[9][0] === primary[9][5])
    assert(Math.hypot(entry[1] - primary[1], entry[2] - primary[2]) <= 7.52)
  }
  expect(yearTags).toBe(300)
  expect(carriageTags).toBe(299)
  expect(linkedDecks.size).toBe(14)
  expect(paldangWays.size).toBe(6)
  expect(buildings).toBe(counts.buildings)
  expect(canopy).toBe(counts.crowns)
  expect(lights.size).toBe(5335)
  expect(lights.size).toBe(counts.streetLights)
  expect(counts.streetLightNear).toBe(854)
  expect(treeCount).toBe(counts.streetTrees)
  expect(treeCount).toBe(9156)
  expect(localHeight).toBe(counts.streetTreeCanopy)
  expect(counts.streetTreeClose).toBe(501)
})

async function view(page: Page, url: string) {
  await page.goto(url)
  await expect(page.locator('#ready')).toBeVisible()
  await expect(page.locator('#total')).toContainText('603.67')
  await expect(page.locator('#loading')).toBeHidden()
}
test('차도와 자전거 위치를 바꾸면 거리와 로드뷰 좌표가 함께 바뀐다', async ({ page }) => {
  await view(page, '/accuracy.html?m=269535&rider&offline')
  await expect(page.locator('#rider')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#safety')).toContainText('13,500개')
  await expect(page.locator('#roadInfo')).toContainText('오른쪽 분리 자전거길')
  await expect(page.locator('#lineMode')).toContainText('오른쪽 3.12 m')
  const link = await page.locator('#street').getAttribute('href')
  const first = await page.locator('#distances dd').first().innerText()
  await page.click('#rider')
  await expect(page.locator('#lineMode')).toContainText('중심선')
  await expect(page.locator('#street')).not.toHaveAttribute('href', link!)
  await expect(page.locator('#distances dd').first()).not.toHaveText(first)
  await view(page, '/accuracy.html?m=275800.46&rider&offline')
  await expect(page.locator('#lineMode')).toContainText('왼쪽')
  await view(page, '/accuracy.html?m=29692&offline')
  await expect(page.locator('#roadInfo')).toContainText('보행 금지')
  await expect(page.locator('#roadInfo')).toHaveAttribute('data-restricted', 'true')
})
test('경로 거리, 탄천 우회, 지도 레이어와 정확도 출처를 살펴본다', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('https://portal.esrikr.com')) errors.push('offline made a network request')
  })
  await view(page, '/accuracy.html?m=51015&offline')
  await expect(page.locator('#metres')).toHaveText('51.015 km')
  await expect(page.locator('#reason')).toContainText('공사')
  await expect(page.locator('#sections tr')).toHaveCount(6)
  await expect(page.locator('#sections tr').last()).toContainText('633 km')
  await expect(page.locator('#sections tr').last()).toContainText('605.0 km')
  await expect(page.locator('#geodesy')).toContainText('604.05 km')
  await expect(page.locator('#through')).toContainText('301.31 km')
  await expect(page.locator('#ridyCheck')).toContainText('7.213 km')
  await expect(page.locator('#ridyParts tr')).toHaveCount(5)
  await expect(page.locator('#chungjuJoined')).toContainText('94.48%')
  await expect(page.locator('#hanJoined')).toContainText('52.621 km')
  await expect(page.locator('#disputed button')).toHaveCount(1)
  await expect(page.locator('#tracks tr')).toHaveCount(8)
  await expect(page.locator('#difference')).toContainText('21.45 km')
  await expect(page.locator('#overlap')).toContainText('96.81%')
  await expect(page.locator('#evidence')).toContainText('93.86%')
  await expect(page.locator('#tracks tr').nth(4)).toContainText('294.48 km')
  await expect(page.locator('#layer')).toHaveValue('twoOfFour')
  await expect(page.locator('#evidence')).toContainText('95.05%')
  await expect(page.locator('#disputed tr').first()).toContainText('100.00%')
  await page.selectOption('#layer', 'sprocketry')
  await expect(page.locator('#distances dd').nth(3)).toHaveText('1.7 m')
  await expect(page.locator('#distances dd')).toHaveCount(6)
  await expect(page.locator('#street')).toHaveAttribute(
    'href',
    /^https:\/\/map\.kakao\.com\/link\/roadview\/37/,
  )
  await expect(page.locator('#osm')).toHaveAttribute('href', /^https:\/\/www\.openstreetmap\.org\/way\//)
  await page.selectOption('#layer', 'official')
  await page.click('#base')
  await expect(page.locator('#base')).toHaveAttribute('aria-pressed', 'true')
  await page.click('#plus')
  await expect(page.locator('#scale')).toHaveText('50 m')
  await page.selectOption('#stations', '2')
  await expect(page.locator('#metres')).toHaveText('33.719 km')
  await expect(page.locator('#stamp')).toContainText('여의도 · 공식 지도')
  await page.selectOption('#stations', '6')
  await expect(page.locator('#metres')).toHaveText('103.629 km')
  await page.locator('#choices button').filter({ hasText: '이화령' }).click()
  await expect(page.locator('#alt')).toHaveText('548.0 m')
  await expect(page.locator('#preview')).toHaveAttribute('href', './?tour=248274.33&offline')
  await page.locator('#jump').fill('900')
  await page.locator('#jump').press('Enter')
  await expect(page.locator('#next')).toBeDisabled()
  await expect(page.locator('#region')).toContainText('633.00 km')
  await expect(page.locator('#stamp')).toContainText('낙동강하굿둑')
  await expect(page).toHaveURL(/m=603670/)
  await page.reload()
  await expect(page.locator('#metres')).toHaveText('603.670 km')
  expect(errors).toEqual([])
})

test('안내 거리를 입력하고 같은 위치에서 중심선 기준으로 전환한다', async ({ page }) => {
  await view(page, '/accuracy.html?guide=21&offline')
  await expect(page.locator('#basis')).toHaveValue('guide')
  await expect(page.locator('#metres')).toHaveText('20.546 km')
  await expect(page.locator('#jump')).toHaveValue('21.000')
  const jump = async (km: number) => {
    await page.fill('#jump', String(km))
    await page.press('#jump', 'Enter')
  }
  await jump(77)
  await expect(page.locator('#metres')).toHaveText('74.165 km')
  await jump(100)
  const hundred = (74165.4 + (128709.66 * 23) / 132) / 1000
  await expect(page.locator('#metres')).toHaveText(hundred.toFixed(3) + ' km')
  await page.click('#next')
  await expect(page.locator('#jump')).toHaveValue('100.100')
  await page.click('#prev')
  await expect(page.locator('#jump')).toHaveValue('100.000')
  await page.selectOption('#basis', 'line')
  await expect(page.locator('#jump')).toHaveValue(hundred.toFixed(3))
  await jump(100)
  await expect(page.locator('#metres')).toHaveText('100.000 km')
  await page.selectOption('#basis', 'guide')
  await jump(633)
  await expect(page.locator('#metres')).toHaveText('603.670 km')
  await expect(page.locator('#next')).toBeDisabled()
  await expect(page).toHaveURL(/m=603670.42&basis=guide&offline/)
  await page.reload()
  await expect(page.locator('#jump')).toHaveValue('633.000')
})

test('검증 지도에서 지선 도로 폭과 실제 이정표의 문구를 조회한다', async ({ page }) => {
  const canvas = page.locator('#inspectMap')
  const guide = page.locator('#building')
  await view(page, '/accuracy.html?m=271520.86&offline')
  await page.click('#plus')
  await page.click('#plus')
  const b = (await canvas.boundingBox())!
  const factor = Math.max(b.width, b.height) / 204
  await canvas.click({ position: { x: b.width / 2 - 13.53 * factor, y: b.height / 2 - 42.83 * factor } })
  await expect(guide).toContainText('문경대로')
  await expect(guide).toContainText('126333954')
  await expect(guide).toContainText('추정 폭 8 m')
  await expect(guide).toContainText('추정')
  await view(page, '/accuracy.html?m=28140.9&offline')
  await page.click('#plus')
  await canvas.click()
  await expect(guide).toContainText('이정표')
  await expect(guide).toContainText('가양대교남단 900m')
  await view(page, '/accuracy.html?m=30820.83&offline')
  await page.click('#plus')
  const step = Math.max(b.width, b.height) / 412
  await canvas.click({ position: { x: b.width / 2 + 36.6 * step, y: b.height / 2 - 73.8 * step } })
  await expect(guide).toContainText('성산대교')
  await expect(guide).toContainText('마포구')
  await expect(guide).toContainText('트러스교')
  await expect(guide).toContainText('총폭 27 m')
  await expect(guide).toContainText('최대 교고 12 m')
  await page.click('#decks summary')
  await expect(page.locator('#deckRows tr')).toHaveCount(8)
  const deck = page.locator('#deckRows tr').nth(4)
  await deck.locator('button').last().click()
  await expect(page.locator('#metres')).toHaveText('369.106 km')
  await expect(page.locator('#changeDeck')).toContainText('상판 보기')
  await page.click('#changeDeck')
  await expect(page.locator('#metres')).toHaveText('368.304 km')
  await expect(page.locator('#changeDeck')).toContainText('아래쪽 길')
})

test('안양천교의 OSM 기록과 개통 폭을 구분한다', async ({ page }) => {
  const [ways, catalogue] = await Promise.all([read('ways'), read('roads')])
  const id = ways.findIndex((r: any[]) => r[4] === '안양천교')
  expect(id).toBeGreaterThan(0)
  expect(ways[id].slice(1, 6)).toEqual([0, 40, 1, '안양천교', 1])
  expect(ways[id + 1][0] - ways[id][0]).toBeCloseTo(178.732, 3)
  const originals = catalogue.filter((r: any[]) => [1590396179, 298993752].includes(r[1]))
  expect(originals.map((r: any[]) => r[4])).toEqual([3, 3])
  await view(page, '/accuracy.html?m=29552&offline')
  await expect(page.locator('#way')).toHaveText('안양천교')
  await expect(page.locator('#roadInfo')).toContainText('OSM 3 m · 개통 자료 4 m · 전체 9.5 m')
  await expect(page.locator('#roadInfo')).toContainText('주행면 4.0 m')
})

test('서울의 추가 높이와 연결 기준을 내장 윤곽에서 조회한다', async ({ page }) => {
  await view(page, '/accuracy.html?m=40159.38&offline')
  const canvas = page.locator('#inspectMap')
  const b = (await canvas.boundingBox())!
  const scale = Math.max(b.width, b.height) / 860
  await canvas.click({ position: { x: b.width / 2 - 16.3 * scale, y: b.height / 2 + 25.5 * scale } })
  const guide = page.locator('#building')
  await expect(guide).toContainText('지상 15층')
  await expect(guide).toContainText('55.0 m')
  await expect(guide).toContainText('서울 GIS · 대장 또는 OSM 높이')
  await expect(guide).toContainText('72%')
})

test('온라인 건물의 원본 층수와 중단 시 내장 지도 복귀를 확인한다', async ({ page }) => {
  let calls = 0
  await page.route(online, async (route) => {
    calls++
    const request = route.request()
    const args = new URL(request.url()).searchParams
    expect(args.get('outFields')).toBe('gro_flo_co,bdtyp_cd')
    expect(args.get('outSR')).toBe('5179')
    expect(request.headers().referer).toBeUndefined()
    if (calls > 1) {
      await route.fulfill({ json: { error: { code: 503 } } })
      return
    }
    const [west, south, east, north] = args.get('geometry')!.split(',').map(Number)
    const x = (west + east) / 2 + 120,
      y = (south + north) / 2 + 39
    const rings = [
      [
        [x - 24, y + 18],
        [x + 24, y + 18],
        [x + 24, y - 18],
        [x - 24, y - 18],
        [x - 24, y + 18],
      ],
    ]
    await route.fulfill({
      json: { features: [{ attributes: { gro_flo_co: 8, bdtyp_cd: '02000' }, geometry: { rings } }] },
    })
  })
  await view(page, '/accuracy.html?m=0')
  await expect(page.locator('#buildingStatus')).toContainText('주변 1개')
  const canvas = page.locator('#inspectMap')
  const b = (await canvas.boundingBox())!
  const scale = Math.max(b.width, b.height) / 860
  await canvas.click({ position: { x: b.width / 2 + 120 * scale, y: b.height / 2 - 39 * scale } })
  await expect(page.locator('#building')).toContainText('행정안전부 · Esri Korea')
  await expect(page.locator('#building')).toContainText('지상 8층')
  await expect(page.locator('#building')).toContainText('24.6 m')
  await page.click('#online')
  await expect(page.locator('#online')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#buildingStatus')).toContainText('내장 지도')
  await expect(page.locator('#building')).not.toContainText('지상 8층')
  await page.click('#online')
  await expect(page.locator('#buildingStatus')).toContainText('연결 실패')
  await expect(page.locator('#metres')).toHaveText('0.000 km')
  expect(calls).toBe(2)
})

test('휴대폰에서 검증 지도와 출처의 폭 및 타일 다운로드를 확인한다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 777 })
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)
  await view(page, '/accuracy.html?m=603670.42&offline')
  await expect(page.locator('#stations option')).toHaveCount(29)
  await expect(page.locator('#stamp')).toContainText('낙동강하굿둑')
  expect(await fits()).toBe(true)
  await page.goto('/sources.html')
  await expect(page.locator('#square option')).toHaveCount(314)
  await expect(page.locator('#counts')).toContainText('47,996')
  await expect(page.locator('#counts')).toContainText('6,500')
  await expect(page.locator('#busanMatches')).toContainText('588개')
  await expect(page.locator('#gisHeights')).toContainText('1,130')
  await expect(page.locator('#traffic')).toContainText('13,060')
  await expect(page.locator('#bridges')).toContainText('2,404')
  await page.selectOption('#square', { index: 2 })
  await expect(page.locator('#bin')).toHaveAttribute('href', /land\/-?\d+_-?\d+\.bin$/)
  expect(await fits()).toBe(true)
})
test('건물 외곽·중정과 나무의 여유 폭, 한강 쉼터 윤곽을 구별한다', () => {
  const near = new NearBuildings()
  near.add([[0, 0, 48, 0, 48, 48, 0, 48], 104, 1, 1, 0, 0, 0, 3, [[10, 10, 38, 10, 38, 38, 10, 38]]], true)
  expect(near.near(2, 6)).toBe(true)
  expect(near.near(27, 5, 2.8)).toBe(false)
  expect(near.near(27, 5, 3.1)).toBe(true)
  expect(near.near(12, 12, 3)).toBe(false)
  expect(near.near(12, 6, 1.2)).toBe(true)
  expect(near.near(-0.75, -0.75, 0.95)).toBe(false)
  expect(near.near(-0.75, -0.75, 1.24)).toBe(true)
  expect(deckFor([46190, -740, 46270, -720])).toBe('염강')
  expect(deckFor([47476, 418, 47556, 438])).toBe('염창')
  expect(deckFor([59442, 8788, 59445, 8792])).toBeUndefined()
})

test('아라뱃길 수위가 타일 경계와 절개면을 지나도 일정하며 잘못된 강변 봉우리가 재발하지 않는다', async ({
  page,
}) => {
  const { points, profile } = await read('route')
  const grids = new Map<string, Buffer>()
  const station = [0]
  for (let i = 1; i < points.length; i++) {
    station.push(
      station[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]),
    )
  }
  let j = 0
  function at(m: number) {
    while (station[j + 1] < m) j++
    const t = (m - station[j]) / (station[j + 1] - station[j])
    return points[j].map((v: number, i: number) => v + (points[j + 1][i] - v) * t)
  }
  const values = new Set()
  for (let m = 3300; m < 17900; m += 30) {
    const a = at(m - 8),
      p = at(m),
      b = at(m + 8)
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    const x = p[0] + (60 * dz) / Math.hypot(dx, dz),
      z = p[1] - (60 * dx) / Math.hypot(dx, dz)
    const u = Math.floor(x / 4096),
      v = Math.floor(z / 4096)
    const name = 'public/land/' + u + '_' + v + '.bin'
    if (!grids.has(name)) grids.set(name, gunzipSync(await readFile(name)))
    const grid = grids.get(name)!
    const off = 2 * 129 * (129 + Math.round((z - 4096 * v) / 32))
    let value = 0
    for (let i = 0; i <= Math.round((x - 4096 * u) / 32); i++) value += grid.readInt16LE(off + i * 2)
    values.add(value)
  }
  expect(grids.size).toBeGreaterThan(3)
  expect([...values]).toEqual([27])
  const bank = profile.slice(350, 1410)
  expect(Math.min(...bank)).toBeGreaterThanOrEqual(520)
  expect(Math.max(...bank)).toBeLessThanOrEqual(635)
  for (const [at, e] of [
    [10000, 5.54],
    [133330, 34.6],
    [165050, 64.71],
    [213250, 80.06],
    [544350, 10.44],
  ]) {
    expect(profile[at / 10] / 100).toBeCloseTo(e, 1)
  }
  await view(page, '/accuracy.html?m=10000&offline')
  await expect(page.locator('#roadInfo')).toContainText('수로 평상 수위 2.70 m')
  await page.goto('/sources.html#canal-level')
  await expect(page.locator('#canal-level')).toContainText('EL 2.70 m')
})
test('선동 운동장 옆의 분리된 보행로와 낮은 둑은 원본 자전거길 폭을 유지한다', async ({ page }) => {
  const [r, w, roads] = await Promise.all(
    ['route', 'ways', 'roads'].map(async (n) => JSON.parse(await readFile('public/' + n + '.json', 'utf8'))),
  )
  const entry = roads.find((r: any[]) => r[1] === 579439111)
  expect(entry.slice(4, 7)).toEqual([3, 'concrete', null])
  const lane = w.find((r: any[]) => r[0] === entry[0])
  expect(lane.slice(1, 6)).toEqual([2, 30, 0, '선동~미사동', 1])
  const grade = r.profile.slice(6505, 6675)
  expect(Math.min(...grade)).toBeGreaterThan(1440)
  expect(Math.max(...grade)).toBeLessThan(1790)
  expect(r.seondong.end - r.seondong.start).toBeCloseTo(1906.566, 2)
  await view(page, '/accuracy.html?m=65225&offline')
  await expect(page.locator('#roadInfo')).toContainText('고도는 Copernicus로 보정')
})

test('전 구간 고도 비교표와 원본에서 중복되는 높이, 지도 이동이 일치한다', async ({ page }) => {
  const audit = JSON.parse(await readFile('public/audit.json', 'utf8'))
  const { records, pairs, close } = audit.profiles
  expect([pairs, close]).toEqual([7844, 7346])
  expect(records.map((q: { n: number }) => q.n)).toEqual([11656, 13761, 3239])
  expect(records[0]).toMatchObject(audit.height)
  expect(records[2]).toMatchObject(audit.ridy.height)
  for (const row of records) {
    expect(row.over15).toBeGreaterThan(0)
    expect(row.ranked).toHaveLength(3)
    for (const [i, point] of row.ranked.entries()) {
      expect(point.offset).toBeLessThanOrEqual(18)
      expect(Math.abs(point.model - point.gpx - point.delta)).toBeLessThan(0.011)
      for (const other of row.ranked.slice(0, i))
        expect(Math.abs(point.at - other.at)).toBeGreaterThanOrEqual(500)
    }
  }
  await view(page, '/accuracy.html?heights&offline')
  await expect(page.locator('#heightSummary tr')).toHaveCount(3)
  await expect(page.locator('#heightGaps a')).toHaveCount(9)
  await expect(page.locator('#verticalPairs')).toContainText('7,346쌍(93.65%)')
  await page.locator('#heightGaps a').first().click()
  await expect(page.locator('#relief')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#loading')).toBeHidden()
  expect(Number(new URL(page.url()).searchParams.get('m'))).toBeCloseTo(records[0].ranked[0].at, 1)
})

test('서울시 가로수의 수종과 높이 추정 근거를 별도로 조회한다', async ({ page }) => {
  const canvas = page.locator('#inspectMap'),
    guide = page.locator('#building')
  await view(page, '/accuracy.html?m=54274&offline')
  await page.click('#plus')
  await page.click('#plus')
  const b = (await canvas.boundingBox())!,
    step = Math.max(b.width, b.height) / 204
  const select = (dx: number, dz: number) =>
    canvas.click({ position: { x: b.width / 2 + dx * step, y: b.height / 2 + dz * step } })
  await select(-5.17, 8.27)
  await expect(guide).toContainText('서울시 가로수 · 올림픽대로 · 양버즘나무')
  await expect(guide).toContainText('중앙값')
  await select(31.63, -7.53)
  await expect(guide).toContainText('벚나무류')
  await expect(guide).toContainText('주변 수관 높이 지도')
  await select(-19.42, 21.8)
  await expect(guide).toContainText('서울시 가로등 · 올_63-35')
  await expect(guide).toContainText('4.25 m')
})

test('분기와 합류 사이의 각 길이를 비교하고 영강 수면의 출처를 조회한다', async ({ page }) => {
  await view(page, '/accuracy.html?m=543307&offline')
  const fork = page.locator('#fork')
  const rows = page.locator('#forkLines b')
  await expect(fork).toHaveValue('susan')
  await expect(rows).toHaveText(['23.000 km', '22.782 km', '15.862 km', '22.782 km', '15.809 km'])
  await fork.selectOption('wontong')
  await expect(page.locator('#forkNote')).toContainText('22.15 m')
  await page.locator('#forkGo button').nth(1).click()
  await expect(page.locator('#metres')).toHaveText('225.830 km')
  await fork.selectOption('hogye')
  await expect(page.locator('#forkEvidence tr')).toHaveCount(5)
  await expect(page.locator('#forkEvidence tr').nth(1).locator('td')).toHaveText([
    '바이크매거진',
    '2.7%',
    '97.2%',
  ])
  await expect(rows.first()).toHaveText('8.060 km')
  await page.locator('#forkGo button').last().click()
  await expect(page.locator('#metres')).toHaveText('279.435 km')
  for (const [m, x, z, label] of [
    [275525.454, -23.84, -32.09, 'Sentinel-2'],
    [271439.325, -19.77, -28.93, '하천 중심선'],
  ] as const) {
    await view(page, '/accuracy.html?m=' + m + '&offline')
    await page.click('#plus')
    await page.click('#plus')
    const map = page.locator('#inspectMap')
    const b = (await map.boundingBox())!,
      step = Math.max(b.width, b.height) / 204
    await map.click({ position: { x: b.width / 2 + x * step, y: b.height / 2 + z * step } })
    await expect(page.locator('#building')).toContainText(label)
  }
})

test('공식 지도와 GPX로 계산한 거리 범위에서 지선과 연결 간격은 제외한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 })
  await view(page, '/accuracy.html?compare&offline')
  await expect(page.locator('#measure')).toHaveAttribute('open', '')
  const total = page.locator('#portionTotal')
  await expect(total).toHaveText('600.785~601.408 km')
  await expect(page.locator('#spurLength')).toContainText('13.635 km')
  const math = page.locator('#measure .routeMath')
  const fits = () =>
    math.evaluate((r) => {
      const b = r.getBoundingClientRect()
      return Array.from(r.querySelectorAll('dd,select')).every((n) => {
        const c = n.getBoundingClientRect()
        return c.left >= b.left && c.right <= b.right
      })
    })
  expect(await fits()).toBe(true)
  await page.selectOption('#bankChoice', 'north')
  await expect(total).toHaveText('602.520~602.957 km')
  await page.selectOption('#linkChoice', 'platoon')
  await expect(total).toHaveText('602.636~603.074 km')
  await expect(page.locator('#choiceMargin')).toContainText('8가지')
  expect(await fits()).toBe(true)
  await page.selectOption('#bankChoice', 'south')
  await expect(total).toHaveText('600.901~601.525 km')
  await page.locator('#mathLocations button').click()
  await expect(page.locator('#metres')).toHaveText('550.357 km')
  await expect(page).not.toHaveURL(/compare/)
})

test('대여소 운영 방식과 서울시 화장실 자료의 대조 거리를 조회한다', async ({ page }) => {
  for (const [m, x, z, label] of [
    [45320, 13.84, 11.33, '따릉이 4940번 · 한강버스 압구정 선착장 · QR 거치대 30대분'],
    [42105, -7.83, -5.71, '행정안전부 좌표와 서울시 좌표의 차이 11.7 m'],
  ] as const) {
    await view(page, '/accuracy.html?m=' + m + '&offline')
    await page.click('#plus')
    await page.click('#plus')
    const map = page.locator('#inspectMap')
    const b = (await map.boundingBox())!,
      step = Math.max(b.width, b.height) / 204
    await map.click({ position: { x: b.width / 2 + x * step, y: b.height / 2 + z * step } })
    await expect(page.locator('#building')).toContainText(label)
  }
})

test('모바일에서 경로와 고도를 GPX, GeoJSON, CSV로 내보내고 같은 좌표를 다시 읽는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 })
  await view(page, '/accuracy.html?m=543307&offline&export')
  await expect(page.locator('#saveTrack')).toBeVisible()
  const download = async (type: string, track: string) => {
    await page.selectOption('#fileTrack', track)
    await page.selectOption('#fileFormat', type)
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#saveTrack')])
    expect(file.suggestedFilename().endsWith('.' + type)).toBe(true)
    return await readFile(await file.path(), 'utf8')
  }
  const csv = (await download('csv', 'raw')).trim().split(/\r?\n/).slice(1)
  let length = 0,
    last: number[] | undefined
  for (const row of csv) {
    const p = row.split(',').map(Number)
    assert(p.length === 8 && p.every(Number.isFinite))
    if (last) {
      assert(p[0] > last[0] && p[0] - last[0] <= 10.0001)
      length += Math.hypot(p[5] - last[5], p[6] - last[6])
    }
    last = p
  }
  expect(last?.slice(0, 2)).toEqual([603670.42, 633])
  expect(length).toBeCloseTo(603670.42, 1)
  const distances = page.locator('#fileDistance')
  await expect(distances).toContainText('603.872 km · 추정 고도 포함 604.053 km')
  const line = JSON.parse(await download('geojson', 'centre')).features
  await expect(distances).toContainText('602.189 km · 추정 고도 포함 602.371 km')
  expect(line.length).toBe(26)
  expect(line.slice(1).map((f: any) => f.properties.stamp_no)).toEqual(
    Array.from({ length: 26 }, (_, i) => i + 1).filter((n) => n !== 4),
  )
  expect(line.filter((f: any) => f.properties.access_m).map((f: any) => f.properties.name)).toEqual([
    '이화령휴게소',
    '합천창녕보',
  ])
  expect(line[0].geometry.coordinates.length).toBe(120736)
  expect(line[0].properties.elevation_est_m.reduce((a: number, b: number) => Math.max(a, b), 0)).toBeCloseTo(
    548,
    1,
  )
  const wholeGpx = await download('gpx', 'rider')
  expect(wholeGpx.match(/<wpt /g)).toHaveLength(25)
  expect(wholeGpx).toContain('<name>낙동강하굿둑</name><desc>스탬프 26번')
  expect(wholeGpx).not.toMatch(/<name>(팔당대교|행촌교차로)<\/name>/)
  await expect(distances).toContainText('602.172 km · 추정 고도 포함 602.354 km')
  await page.selectOption('#fileArea', 'local')
  await expect(distances).toBeHidden()
  const gpx = await download('gpx', 'rider')
  const rows = (await download('csv', 'rider'))
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((s) => s.split(',').map(Number))
  const coords = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml')
    if (doc.querySelector('parsererror')) throw Error('Invalid GPX')
    return Array.from(doc.getElementsByTagNameNS('http://www.topografix.com/GPX/1/1', 'trkpt'), (p) => [
      Number(p.getAttribute('lon')),
      Number(p.getAttribute('lat')),
      Number(p.firstElementChild?.textContent),
    ])
  }, gpx)
  expect(coords.length).toBe(402)
  expect(coords).toEqual(rows.map((p) => p.slice(2, 5)))
  expect([rows[0][0], rows.at(-1)![0]]).toEqual([542307, 544307])
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('한강의 층별 윤곽과 도동서원터널의 차도·자전거길을 구분한다', async () => {
  const { seoul, dodong, counts, tiles } = await read('context')
  const { gold, assembly, lotte, offices, pavilions, annex } = seoul
  expect(pavilions.map((s: { height: number }) => s.height)).toEqual([17, 17])
  expect(annex.map((s: { height: number }) => s.height)).toEqual([15, 15, 15])
  expect(gold.body.height).toBe(249)
  expect(gold.sides.map((s: { height: number }) => s.height)).toEqual([120, 120])
  expect(gold.crown.height).toBeGreaterThan(gold.body.height)
  expect(assembly.columns).toHaveLength(24)
  const columns = new Set<number>()
  const { main, roof, dome } = assembly
  expect(dome.height).toBe(61)
  for (const q of assembly.columns) {
    columns.add(q.id)
    const dx = q.x - main.x,
      dz = q.z - main.z
    const u = Math.abs(dx * Math.cos(main.angle) - dz * Math.sin(main.angle))
    const w = Math.abs(dx * Math.sin(main.angle) + dz * Math.cos(main.angle))
    assert(u < roof.width * 0.5 + 1 && w < roof.depth * 0.5 + 1)
    assert(u > main.width * 0.5 || w > main.depth * 0.5)
  }
  expect(columns.size).toBe(24)
  expect(offices.map((q: { height: number }) => q.height)).toEqual([322, 256, 283])
  expect(lotte.height).toBe(555)
  expect(lotte.rings).toHaveLength(9)
  expect(lotte.crown).toHaveLength(2)
  let prev = -1
  for (const [id, floor, radii] of lotte.rings) {
    assert(id > 0 && floor > prev && radii.length === 48)
    for (const r of radii) assert(r > 900 && r < 4800)
    prev = floor
  }
  expect(dodong).toMatchObject({
    id: '801401',
    length: 370,
    width: 9.5,
    carriageway: 6.5,
    height: 4.8,
    road: 758567785,
    cycle: 942801991,
  })
  let length = 0
  const a = dodong.axis
  for (let i = 1; i < a.length; i++) length += Math.hypot(a[i][0] - a[i - 1][0], a[i][1] - a[i - 1][1])
  expect(dodong.end - dodong.start).toBeCloseTo(378.573, 2)
  expect(a).toHaveLength(14)
  expect(length).toBeCloseTo(379.3, 0)
  let buildings = 0,
    heights = 0,
    sections = 0
  const ids = new Set<number>()
  const offset = 129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2
  for (const [x, z] of tiles) {
    const payload = gunzipSync(await readFile('public/land/' + x + '_' + z + '.bin'))
    const [sites] = JSON.parse(payload.toString('utf8', offset))
    for (const row of sites) {
      const pieces = row[10]
      if (!pieces) continue
      const [key, known, layers] = pieces
      buildings++
      heights += known
      sections += layers.length
      assert(key.length >= 2 && known >= 0 && known <= key.length)
      for (const part of key) {
        assert(part > 0 && !ids.has(part))
        ids.add(part)
      }
      let last = 0
      assert(layers.length >= 2)
      for (const [low, high, glass, polygons] of layers) {
        assert(low === last && high > low && high <= 5600 && polygons.length)
        assert(glass === 0 || glass === 1)
        for (const shape of polygons)
          for (const path of shape) assert(path.length >= 6 && path.length % 2 === 0)
        last = high
      }
      if ([1, 4].includes(row[3])) assert(Math.abs(row[1] - last) < 1)
    }
  }
  const result = [buildings, ids.size, heights, sections]
  expect(result).toEqual([counts.partBuildings, counts.partSources, counts.partHeights, counts.partSections])
  expect(result).toEqual([41, 201, 143, 125])
})

test('서울시 표고점과 8 m 보정 지형을 구별하고 터널 원본 제원을 표시한다', async ({ page }) => {
  await view(page, '/accuracy.html?m=60778&terrain&offline')
  await expect(page.locator('#relief')).toHaveAttribute('aria-pressed', 'true')
  await page.click('#plus')
  await page.locator('#inspectMap').click()
  await expect(page.locator('#building')).toContainText('표고점 24303 · 원본 31.41 m')
  await expect(page.locator('#building')).toContainText('지형 격자')
  await page.click('#relief')
  await expect(page.locator('#relief')).toHaveAttribute('aria-pressed', 'false')
  expect(new URL(page.url()).searchParams.has('terrain')).toBe(false)
  await page.locator('#terrainBasis summary').click()
  await expect(page.locator('#heightChecks tr')).toHaveCount(5)
  await expect(page.locator('#heightChecks tr').nth(1)).toContainText('27')
  await view(page, '/accuracy.html?m=437358.454&offline')
  await expect(page.locator('#roadInfo')).toContainText('터널 현황조서 370 m')
})

test('모바일에서 서울시 교차로의 위치와 보행 신호등을 도로망과 대조한다', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 844 })
  await view(page, '/accuracy.html?m=42844&offline')
  await expect(page.locator('#roadInfo')).toContainText('자전거 횡단 구간 (신호등) · 서울시 위치 2건 대조')
  await page.click('#plus')
  await page.locator('#inspectMap').click()
  await expect(page.locator('#building')).toContainText('잠수교남단')
  await expect(page.locator('#building')).toContainText('보행 신호등 있음')
  await expect(page.locator('#building')).toContainText('OSM 1494834732')
  await view(page, '/accuracy.html?m=60335&offline')
  await expect(page.locator('#roadInfo')).not.toContainText('횡단')
})

test('네 번째 GPX로 기존 이탈 구간을 재검토하고 비교 기준을 URL에 보존한다', async ({ page }) => {
  await view(page, '/accuracy.html?m=225830&offline&layer=oneOfFour')
  await expect(page.locator('#layer')).toHaveValue('oneOfFour')
  await expect(page.locator('#revision')).toContainText('최대 28.5 m')
  await expect(page.locator('#roadInfo')).toContainText('추정 연결로')
  await expect(page.locator('#osm')).toHaveAttribute('href', /^https:\/\/www\.openstreetmap\.org\/#map=/)
  await page.locator('#disputed button').first().click()
  await expect(page.locator('#metres')).toHaveText('456.450 km')
  await expect(page.locator('#layer')).toHaveValue('gpsroute')
  await expect(page).toHaveURL(/layer=gpsroute/)
  await expect(page.locator('#distances dd').nth(4)).toHaveClass('good')
  await page.click('#rider')
  await expect(page.locator('#rider')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#distances dd')).toHaveCount(6)
})

test('등록 주소는 이름으로 대조하고 스탬프 좌표 및 경유지와 구분한다', async ({ page }) => {
  await view(page, '/accuracy.html?directory&offline')
  await expect(page.locator('#kwater')).toContainText('유인 6곳, 무인 20곳')
  await expect(page.locator('#booths tr')).toHaveCount(26)
  await expect(page.locator('#accessRoads tr')).toHaveCount(2)
  await expect(page.locator('#booths button').last()).toHaveText('26. 낙동강하굿둑')
  await expect(page.locator('#stations optgroup').first().locator('option')).toHaveCount(26)
  await expect(page.locator('#stations optgroup').last().locator('option')).toHaveCount(2)
  await expect(page.locator('#directory [download]')).toHaveAttribute('href', './stamps.csv')
  await expect(page.locator('#checked')).toContainText('26곳')
  await page.locator('#booths button').nth(3).click()
  await expect(page.locator('#northDetails')).toContainText('자양동 145-4')
  await expect(page.locator('#northCoords')).toContainText('37.5321156, 127.0601551')
  await expect(page.locator('#northDetails')).toContainText('8.7 m')
  await expect(page.locator('#northPlot polyline')).toHaveCount(2)
  await expect(page.locator('#northDetails a').first()).toHaveAttribute('href', './?passport=4&offline')
  await expect(page).toHaveURL(/ttukseom/)
  await page.reload()
  await expect(page.locator('#northPlot svg')).toBeVisible()
  await expect(page.locator('#stations')).toHaveValue('north')
  await page.locator('#booths button').first().click()
  await expect(page.locator('#centreAddress')).toContainText('인천광역시 서구 정서진1로')
  await page.selectOption('#stations', '4')
  await expect(page.locator('#centreAddress')).toContainText('게임 경유지')
  await page.selectOption('#stations', '13')
  await expect(page.locator('#centreAddress')).toContainText('오천자전거길 · 무인')
  await expect(page.locator('#centreAddress')).toContainText('본선 스탬프 제외')
  await expect(page.locator('#stamp')).toContainText('경유지 · 행촌교차로')
  for (const [start, target] of [
    ['74', '능내역'],
    ['243', '이화령휴게소'],
  ]) {
    await page.fill('#jump', start)
    await page.press('#jump', 'Enter')
    await expect(page.locator('#stamp')).toContainText('다음 스탬프 · ' + target)
  }
})

test('공용 교량의 유효 폭, 자전거 위치, 출처를 함께 표시한다', async ({ page }) => {
  await view(page, '/accuracy.html?m=487291&rider&offline')
  await expect(page.locator('#way')).toHaveText('박진교')
  await expect(page.locator('#roadInfo')).toContainText('총폭 10.5 m · 유효 폭 9 m · 14경간')
  await expect(page.locator('#roadInfo')).toContainText('양쪽 붉은 갓길 추정')
  await expect(page.locator('#lineMode')).toContainText('오른쪽 3.77 m')
  await view(page, '/accuracy.html?m=198705&rider&offline')
  await expect(page.locator('#way')).toHaveText('구목행대교')
  await expect(page.locator('#roadInfo')).toContainText('유효 폭 7 m · 22경간')
  await expect(page.locator('#roadInfo')).toContainText('우측 분리봉 추정')
})

test('원통마을 정류장의 TAGO 원본과 수산대교 분리 통로가 검증 지도에 표시된다', async ({ page }) => {
  await view(page, '/accuracy.html?m=225942.02&offline')
  await page.click('#plus')
  await page.click('#plus')
  const canvas = page.locator('#inspectMap')
  const b = (await canvas.boundingBox())!,
    scale = Math.max(b.width, b.height) / 204
  await canvas.click({ position: { x: b.width / 2 + 3.98 * scale, y: b.height / 2 + 2.91 * scale } })
  await expect(page.locator('#building')).toContainText('원통마을 · 국토교통부 TAGO')
  await expect(page.locator('#building')).toContainText('CHB272032032')
  await view(page, '/accuracy.html?m=533404&offline')
  await expect(page.locator('#roadInfo')).toContainText('수산대교 총폭 23 m · 차도 18 m')
  await expect(page.locator('#roadInfo')).toContainText('주행면 2.1 m')
  const { susan } = await read('route')
  expect(susan.ways).toEqual([587267149, 784097956, 784097962, 784097963])
  expect(susan).toMatchObject({ id: '033505', length: 1479.7, count: 24, longest: 70, year: 1997 })
  expect(susan.end - susan.start).toBeCloseTo(1148.035, 2)
  expect(Math.max(...susan.deck) * 0.01 + 0.16 - susan.water).toBeCloseTo(18.8, 2)
  await page.goto('/sources.html')
  await expect(page.locator('#tago')).toContainText('1,115건')
})

test('공식 구간도 합계와 25개 구간의 GPX 대조는 거리와 양 끝점 이격 기준을 지킨다', async () => {
  const [
    {
      diagrams: { groups, limit },
      length,
    },
    { stations },
  ] = await Promise.all([read('audit'), read('route')])
  expect(limit).toBe(35)
  expect(groups.map((g: any) => g.diagramKm)).toEqual([21, 53, 134, 100, 324])
  let a = 0,
    total = 0,
    matched = 0,
    linked = 0,
    legs = 0
  for (const group of groups) {
    let labels = 0
    for (const leg of group.legs) {
      expect(leg.a).toBe(a)
      expect(leg.metres).toBeCloseTo(stations[leg.b].at - (a ? stations[a].at : 0), 1)
      a = leg.b
      labels += leg.labels.reduce((sum: number, n: number) => sum + n, 0)
      total += leg.metres
      legs++
      expect(leg.files).toHaveLength(4)
      for (const ref of leg.files) {
        expect(ref.gap).toBe(Math.max(...ref.offsets))
        expect(ref.metres != null).toBe(ref.gap <= limit)
        if (ref.metres != null) matched++
      }
      if (leg.portal) {
        expect(leg.portal.gap).toBeLessThanOrEqual(limit)
        if (leg.portal.metres != null) linked++
      }
    }
    expect(labels).toBe(group.diagramKm)
  }
  expect([a, legs, matched, linked]).toEqual([26, 25, 94, 19])
  expect(total).toBeCloseTo(length, 1)
})

test('칠곡보 구간의 36 km와 지도 선형을 구별하고 25개 구간 CSV를 저장한다', async ({ page }) => {
  await view(page, '/accuracy.html?compare&offline')
  await page.click('#showLegs')
  await expect(page).toHaveURL(/legs=21/)
  await expect(page).not.toHaveURL(/compare/)
  await page.setViewportSize({ width: 320, height: 720 })
  await view(page, '/accuracy.html?legs=21&offline')
  await expect(page.locator('#legBars .labelled b')).toHaveText('약 36 km')
  await expect(page.locator('#legBars .built b')).toHaveText('26.558 km')
  await expect(page.locator('#legBars .trace b')).toHaveText([
    '26.320 km',
    '26.558 km',
    '26.320 km',
    '26.554 km',
    '26.901 km',
  ])
  await expect(page.locator('#legLead')).toContainText('9.442 km')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.selectOption('#legRegion', '2')
  await page.selectOption('#legChoice', '11')
  await expect(page).toHaveURL(/legs=11/)
  await expect(page.locator('#legBars .trace b')).toHaveText([
    '제외',
    '30.919 km',
    '30.749 km',
    '제외',
    '30.842 km',
  ])
  const event = page.waitForEvent('download')
  await page.click('#legExport')
  const file = await event
  const csv = async (path: string) => (await readFile(path, 'utf8')).replaceAll('\r\n', '\n').trim()
  const data = await csv(await file.path())
  expect(data.split('\n')).toHaveLength(26)
  expect(data).toEqual(await csv('docs/route-comparison.csv'))
})

test('금곡역 전용 모델은 온라인 윤곽과 겹쳐도 남고 경부선의 전차선 근거를 표시한다', async ({ page }) => {
  let calls = 0
  await page.route(online, async (request) => {
    calls++
    // One duplicate, translated 0.5 m, deliberately reports a conflicting floor count.
    const outline = [
      [434373, 506466],
      [434407, 506483],
      [434260, 506820],
      [434229, 506807],
      [434373, 506466],
    ]
    const ring = outline.map(([x, z]) => [920815.3053 + (x + 1) * 0.5, 1951269.3888 - z * 0.5])
    await request.fulfill({
      json: { features: [{ attributes: { gro_flo_co: 6, bdtyp_cd: '08000' }, geometry: { rings: [ring] } }] },
    })
  })
  await view(page, '/accuracy.html?m=583170')
  const canvas = page.locator('#inspectMap')
  await page.click('#plus')
  await page.click('#plus')
  const b = (await canvas.boundingBox())!
  const factor = Math.max(b.width, b.height) / 204
  const click = (x: number, y: number) =>
    canvas.click({ position: { x: b.width / 2 + x * factor, y: b.height / 2 + y * factor } })
  const guide = page.locator('#building')
  await expect.poll(() => calls).toBeGreaterThan(0)
  await expect(page.locator('#buildingStatus')).toContainText('주변 0개')
  await click(28.2, 21.8)
  await expect(guide).toContainText('금곡역')
  await expect(guide).toContainText('13.8 m')
  await expect(guide).toContainText('부산시 주소점')
  await expect(guide).toContainText('건축면적 비율 88%')
  await view(page, '/accuracy.html?m=583245&offline')
  await page.click('#plus')
  await page.click('#plus')
  await click(11.8, 5.1)
  await expect(guide).toContainText('경부선')
  await expect(guide).toContainText('가공전차선 기록')
  await expect(guide).toContainText('1435 mm')
})

test('국가 도로망의 진행 방향과 박진교 보정, 남은 GPX 이격 위치를 확인한다', async ({ page }) => {
  const report = await read('audit')
  const details = report.roadCheck
  expect(details).toMatchObject({
    total: 1583936,
    local: 7124,
    samples: 21016,
    forward: 19985,
    within10: 17840,
    both: 19553,
  })
  expect(details.bakjin).toEqual({
    samples: 166,
    raw: [8.41, 13.25, 57],
    rendered: [0.37, 1.87, 0],
    peaks: [7, 4, 7, 9],
  })
  expect(details.decks.map((b: { way: number }) => b.way)).toEqual(
    (await read('route')).roadDecks.map((d: { way: number }) => d.way),
  )
  const bytes = gunzipSync(await readFile('public/deviations.bin'))
  const actual: number[] = []
  for (let i = 0; i < report.samples; i++) {
    const nearest = Math.min(...[1, 2, 4, 5].map((k) => bytes.readUInt16LE(i * 12 + k * 2)))
    if (nearest > 100) actual.push(i * 5)
  }
  const list: number[] = []
  for (const g of details.gaps) {
    expect((g.end - g.start) / 5 + 1).toBe(g.n)
    expect(g.metres).toBeGreaterThan(10)
    expect(g.at >= g.start && g.at <= g.end).toBe(true)
    for (let p = g.start; p <= g.end; p += 5) list.push(p)
  }
  expect(list).toHaveLength(235)
  expect(list).toEqual(actual)
  await page.setViewportSize({ width: 320, height: 695 })
  await view(page, '/accuracy.html?roads&rider&offline')
  await expect(page.locator('#linkSummary')).toContainText('95.09%')
  await expect(page.locator('#linkBridges tr')).toHaveCount(14)
  await expect(page.locator('#linkBridges tr').filter({ hasText: '소랑교' })).toContainText('미확인')
  await expect(page.locator('#linkBridges tr').filter({ hasText: '박진교' })).toContainText('박진로')
  await expect(page.locator('#linkGaps tr')).toHaveCount(25)
  await expect(page.locator('#gapSummary')).toContainText('235개')
  await expect(page.locator('#gapFork')).toContainText('17곳(95개 표본)')
  await expect(page.locator('#gapFork')).toContainText('729.5 m')
  async function saveGaps(scope: string, n: number) {
    await page.selectOption('#gapScope', scope)
    await expect(page.locator('#gapSave')).toHaveText(n + '개 표본 CSV 저장')
    const pending = page.waitForEvent('download')
    await page.click('#gapSave')
    const file = await pending
    const lines = (await readFile(await file.path(), 'utf8')).trim().split(/\r?\n/)
    expect(lines).toHaveLength(n + 1)
    return lines.slice(1).map((row) => row.slice(1, -1).split('","'))
  }
  const exported = await saveGaps('all', 235)
  expect(exported.map((row) => +row[1])).toEqual(actual)
  // The CSV is for the built centre even when the rider layer was active.
  expect(exported.map((row) => row.slice(7).map(Number))).toEqual(
    actual.map((m) => [3, 1, 2, 4, 5].map((k) => bytes.readUInt16LE((m / 5) * 12 + k * 2) / 10)),
  )
  expect(exported.every((row) => +row[3] > 126 && +row[3] < 130 && +row[4] > 34 && +row[4] < 38)).toBe(true)
  const branch = await saveGaps('branch', 95)
  await expect(page.locator('#linkGaps tr')).toHaveCount(17)
  expect(branch).toEqual(exported.filter((row) => row[6] === 'Y'))
  expect(branch.every((row) => row[7] === row[9] && Math.min(+row[8], +row[10], +row[11]) > 729)).toBe(true)
  expect(await saveGaps('other', 140)).toEqual(exported.filter((row) => row[6] === 'N'))
  await expect(page.locator('#linkGaps tr')).toHaveCount(8)
  await expect(page.locator('#rider')).toHaveAttribute('aria-pressed', 'true')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.locator('#linkGaps button').first().click()
  await expect(page.locator('#metres')).toHaveText('1.750 km')
  await expect(page.locator('#rider')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#layer')).toHaveValue('oneOfFour')
  await expect(page).toHaveURL(/m=1750\.00&layer=oneOfFour&offline/)
  await page.locator('#bakjinOffsets button').last().click()
  await expect(page.locator('#way')).toHaveText('박진교')
  await expect(page.locator('#reason')).toContainText('오른쪽 5.25 m')
  await expect(page.locator('#distances dd').first()).toHaveClass(/check/)
})
