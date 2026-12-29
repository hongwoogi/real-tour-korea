import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { Route, type BikeRoads } from '../src/route'

test('지자체의 양방향 차로와 임도 폭은 겹치는 구간에서만 사용한다', async () => {
  const read = async (name: string) => JSON.parse(await readFile('public/' + name + '.json', 'utf8'))
  const route = new Route(await read('route'), await read('context'), await read('ways'))
  const data: BikeRoads = route.bikeRoads!
  expect([data.rows, data.located, data.candidates, data.groups.length, data.accepted]).toEqual([
    25226, 14636, 113, 40, 25,
  ])
  expect(data.groups[26]).toMatchObject({
    city: '문경시',
    name: '호계길',
    type: '자전거우선도로',
    metres: 5650,
    width: 2.4,
    match: true,
    gap: 2.22,
    offsets: [11.1, 4.2],
  })
  expect(data.groups.reduce((n, g) => n + g.records, 0)).toBe(data.candidates)
  let sum = 0,
    end = 0
  for (const g of data.groups) {
    expect(Math.max(...g.offsets)).toBeLessThanOrEqual(data.limit)
    expect(g.end - g.start).toBeGreaterThanOrEqual(80)
    expect(g.match).toBe(Math.abs(g.metres - g.end + g.start) <= Math.max(20, g.metres * 0.12))
    if (g.match) {
      sum += Math.max(0, g.end - Math.max(g.start, end))
      end = Math.max(end, g.end)
    }
  }
  expect(sum).toBeCloseTo(data.compared, 1)
  expect(data.applied).toBeCloseTo(11858.713, 3)
  expect(data.profiles).toHaveLength(4)
  let covered = 0
  for (const p of data.profiles) {
    covered += p.end - p.start
    for (const i of p.sources) {
      const g = data.groups[i]
      expect(g.match).toBeTruthy()
      expect(p.start).toBeGreaterThanOrEqual(g.start)
      expect(p.end).toBeLessThanOrEqual(g.end)
      expect(g.width).toBe(p.width)
    }
    for (let m = p.start + 20; m < p.end - 20; m += 31) {
      const link = route.link(m)
      expect(link.survey).toBe(p.mode)
      if (p.mode === 'track') {
        expect(link.half * 2).toBe(3.2)
        expect(link.cycle).toBe(0)
      } else {
        expect(link.both).toBeTruthy()
        expect(link.half * link.cycleRatio).toBeCloseTo(1.2, 5)
        expect(route.rideOffset(m)).toBeGreaterThan(route.half(m) - 1.2)
        expect(route.rideOffset(m)).toBeLessThan(route.half(m) - 0.25)
      }
    }
  }
  expect(covered).toBeCloseTo(data.applied, 3)
  expect(route.link(364537).survey).toBeUndefined()
  expect(route.link(596748).survey).toBeUndefined()
  expect(route.total).toBeCloseTo(603670.42, 2)
})

for (const width of [320, 1280])
  test('지자체 폭 비교표에서 지도 이동과 CSV 저장 ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 807 })
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto('/accuracy.html?widths=32&offline')
    await expect(page.locator('#widths')).toHaveAttribute('open', '')
    await expect(page.locator('#widthTotals')).toContainText('58.099 km')
    await expect(page.locator('#widthTotals')).toContainText('11.859 km')
    await expect(page.locator('#widthChoice option')).toHaveCount(40)
    await expect(page.locator('#widthId')).toContainText('70건')
    await expect(page.locator('#widthCompare')).toContainText('자전거도로 4 m')
    await expect(page.locator('#widthCompare')).toContainText('OSM 도로 폭 3 m')
    for (const [i, phrase] of [
      [2, '길이 불일치'],
      [38, '비교만'],
      [26, '비교만'],
      [34, '전체 폭 반영'],
      [0, '양쪽 차로 반영'],
    ] as const) {
      await page.selectOption('#widthChoice', String(i))
      await expect(page.locator('#widthResult')).toContainText(phrase)
      await expect(page).toHaveURL(new RegExp('widths=' + i + '(&|$)'))
    }
    expect(await page.locator('#widths').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(
      1,
    )
    const saved = page.waitForEvent('download')
    await page.click('#widthCSV')
    const doc = await saved
    const lines = (await readFile(await doc.path(), 'utf8')).trim().split(/\r?\n/)
    expect(lines).toHaveLength(41)
    expect(lines.filter((r) => r.includes('양쪽 차로 반영'))).toHaveLength(6)
    expect(lines.filter((r) => r.includes('전체 폭 반영'))).toHaveLength(1)
    await page.locator('#widthGo button').first().click()
    await expect(page.locator('#roadInfo')).toContainText('문경시 기록 양쪽 차로 각각 1.2 m')
    await expect(page).not.toHaveURL(/widths=/)
    expect(errors).toEqual([])
  })

test('모든 도로 경계에서 폭과 바퀴 위치가 이어지고 별암교의 짧은 접속부에서도 급변하지 않는다', async () => {
  const read = async (name: string) => JSON.parse(await readFile('public/' + name + '.json', 'utf8'))
  const route = new Route(await read('route'), await read('context'), await read('ways'))
  let widest = 0,
    steering = 0
  for (const { start } of route.links) {
    for (const delta of [-12, -8, 0, 8, 12]) {
      const m = start + delta
      if (m < 1 || m >= route.total) continue
      widest = Math.max(widest, Math.abs(route.half(m - 0.0001) - route.half(m + 0.0001)))
      steering = Math.max(steering, Math.abs(route.rideOffset(m - 0.0001) - route.rideOffset(m + 0.0001)))
    }
  }
  expect(widest).toBeLessThan(0.0002)
  expect(steering).toBeLessThan(0.0002)
  const crossing = route.links.find((w) => w.deck?.way === 488624515)!
  expect(crossing.deck).toMatchObject({ name: '별암교', width: 15.8, spans: 6, paint: 'divided' })
  const pos = (m: number) => route.frame(m).offset(route.rideOffset(m))
  let bend = 0,
    step = 0
  for (let m = crossing.start - 38; m < crossing.end + 40; m += 0.25) {
    const p = pos(m),
      a = p.clone().sub(pos(m - 0.25)),
      b = pos(m + 0.25).sub(p)
    bend = Math.max(bend, (a.angleTo(b) * 180) / Math.PI)
    step = Math.max(step, b.length())
  }
  expect(bend).toBeLessThan(6)
  expect(step).toBeLessThan(0.33)
})
