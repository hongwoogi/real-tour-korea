import { test, expect, type Page } from '@playwright/test'
import { createHandler } from '../server/hall.js'
import { memoryStore } from '../server/hall-memory.js'
import type { Trip } from '../src/trip'

declare global {
  interface Window {
    trip: Trip
  }
}

async function open(page: Page, query = 'offline&hall') {
  await page.goto('/?compact&inspect&' + query)
  await page.waitForFunction(() => window.trip && document.querySelector<HTMLElement>('#loading')?.hidden)
  await expect(page.locator('#loadingTile')).toBeHidden()
}

// A past passport had no online counters. It must never enter a verified board.
async function legacy(page: Page, hours: number, complete = true) {
  await page.addInitScript(
    ({ hours, complete }) => {
      const stamp = (i: number) => new Date(1750000000000 + i * 1800000 + hours * 60000).toISOString()
      localStorage.setItem(
        'realtour.v1.full',
        JSON.stringify({
          position: 603670.42,
          elapsed: hours * 3600 + 0.49,
          travelled: 603670.42,
          stamps: Array.from({ length: 25 }, (_, i) => stamp(i)),
          routeVersion: 8,
        }),
      )
      if (complete)
        localStorage.setItem(
          'realtour.v1.full.ttukseom',
          JSON.stringify({
            position: 3443.38,
            elapsed: 50.7,
            travelled: 320,
            stamps: [stamp(25)],
            routeVersion: 8,
          }),
        )
    },
    { hours, complete },
  )
}

test('25칸 종주 인증만 받은 사람은 순위와 수첩만 열 수 있고 필터는 여행을 바꾸지 않는다', async ({
  page,
}) => {
  await legacy(page, 30, false)
  const posts: string[] = []
  page.on('request', (req) => {
    if (req.method() === 'POST' && req.url().includes('/api/hall')) posts.push(req.url())
  })
  await open(page)
  await expect(page.locator('#hallTotal')).toHaveText('0명')
  await expect(page.locator('.hf-count')).toContainText('25')
  await expect(page.locator('#hallPersonal')).toContainText('한 개만')
  await expect(page.locator('#hallMissing')).toContainText('뚝섬')
  await expect(page.locator('#hallRegister')).toHaveCount(0)
  await page.locator('#hallLength').selectOption('summary')
  await page.locator('#hallDirection').selectOption('.reverse')
  await page.locator('[data-group="boost"]').click()
  await expect(page.locator('#hallDescription')).toContainText('부스터')
  await expect(page.locator('#hallTotal')).toHaveText('0명')
  await page.locator('#hallMissing').click()
  await expect(page.locator('#centerGuide')).toHaveAttribute('open', '')
  await expect(page.locator('#chooseCenter option:checked')).toContainText('뚝섬')
  await expect(page.locator('#mission')).toContainText('25 / 25')
  await expect(page.locator('#collection')).toHaveAttribute('value', '25')
  await expect(page.locator('[data-hall]')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(page.locator('#modal')).not.toBeVisible()
  expect(
    await page.evaluate(() => [window.trip.mainKey, localStorage.getItem('realtour.hall.owner')]),
  ).toEqual(['full', null])
  expect(posts).toEqual([])
})

async function register(page: Page, name: string) {
  await expect(page.locator('#hallRegister')).toBeEnabled()
  await page.locator('#hallRegister').click()
  await page.locator('#hallNickname').fill(name)
  await page.locator('#hallSubmit').click()
}

test('두 기기에서 직접 등록한 기록만 공유하고 내 기록을 수정하거나 취소한다', async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await browser.newPage({
    baseURL,
    hasTouch: true,
    isMobile: true,
    viewport: { width: 360, height: 780 },
  })
  try {
    await legacy(page, 25)
    await legacy(other, 24)
    await open(page, 'offline')
    await expect(page.locator('#hall')).toHaveClass(/complete/)
    await page.locator('#book').click()
    await page.locator('[data-hall]').click()
    await expect(page.locator('#hallPersonal')).toContainText('25:00:51')
    await expect(page.locator('#hallPersonal')).toContainText('604.0 km')
    await expect(page.locator('#hallTotal')).toHaveText('0명')
    expect(await page.evaluate(() => localStorage.getItem('realtour.hall.owner'))).toBeNull()
    await register(page, '한강여행자')
    await expect(page.locator('#hallMine')).toContainText('1위')
    await open(other)
    await expect(other.locator('.hf-row')).toContainText('한강여행자')
    await expect(other.locator('#hallRename')).toHaveCount(0)
    await register(other, '한강여행자')
    await expect(other.locator('#hallFeedback')).toContainText('이미')
    await other.locator('#hallNickname').fill('별빛자전거')
    await other.locator('#hallSubmit').tap()
    await expect(other.locator('#hallMine')).toContainText('1위')
    await page.locator('#hallRefresh').click()
    await expect(page.locator('#hallMine')).toContainText('2위')
    await expect(page.locator('.hf-row').first()).toContainText('별빛자전거')
    await page.locator('#hallRename').click()
    await page.locator('#hallNickname').fill('SeoulRider')
    await page.locator('#hallNickname').press('Enter')
    await expect(page.locator('.hf-row.own')).toContainText('SeoulRider')
    await other.locator('#hallRefresh').tap()
    await expect(other.locator('.hf-row').last()).toContainText('SeoulRider')
    await other.locator('#hallWithdraw').tap()
    await other.locator('#hallCancel').tap()
    await expect(other.locator('#hallMine')).toContainText('별빛자전거')
    await other.locator('#hallWithdraw').tap()
    await other.locator('#hallSubmit').tap()
    await expect(other.locator('#hallTotal')).toHaveText('1명')
    await expect(other.locator('#hallRegister')).toBeEnabled()
    await page.reload()
    await page.locator('#hall').click()
    await expect(page.locator('#hallMine')).toContainText('1위')
    await page.locator('#hallWithdraw').click()
    await page.locator('#hallSubmit').click()
    await expect(page.locator('#hallTotal')).toHaveText('0명')
    await expect(page.locator('.hf-count')).toContainText('26 / 26')
    expect(await other.evaluate(() => window.trip.collected)).toBe(26)
  } finally {
    await other.close()
  }
})

test('요약 역방향에서 부스터 미획득, 재방문, 뚝섬을 거친 실제 엔진 결과는 부스터에만 올라간다', async ({
  page,
}) => {
  // Simulate passage of time on the test server only. All actual metres,
  // elapsed seconds, modes, stamp receipts and network requests come from Trip.
  let clock = Date.now()
  const handle = createHandler({ store: memoryStore(), secret: 'integration'.repeat(4), clock: () => clock })
  const calls: string[] = []
  const errors: string[] = []
  await page.route('**/api/hall*', async (route) => {
    const req = route.request()
    const data = req.postDataJSON()
    const headers = await req.allHeaders()
    if (data) {
      calls.push(data.action)
      if (data.event) clock += data.event.ms
    }
    const res = await handle(new Request(req.url(), { method: req.method(), headers, body: req.postData() }))
    const body = await res.text()
    if (!res.ok) errors.push(body)
    await route.fulfill({ status: res.status, contentType: 'application/json', body })
  })
  await page.addInitScript(() => {
    if (!localStorage.getItem('realtour.v1.options'))
      localStorage.setItem(
        'realtour.v1.options',
        JSON.stringify({ short: true, reverse: true, online: false }),
      )
  })
  await open(page, 'tour=0')
  await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    t.tick(0.125)
    t.resume()
  })
  expect(calls).toEqual([])
  const info = await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    t.setBoost(3)
    while (t.count < 1) t.tick(0.125)
    t.setBoost(0)
    for (let i = 0; i < 24000 && !t.done; i++) t.tick(0.125)
    const before = { collected: t.collected, elapsed: t.elapsed, travelled: t.travelled }
    if (!t.revisit(t.stops[0])) throw Error('Missing retry')
    t.mode(true, true)
    for (let i = 0; i < 100 && !t.done; i++) t.tick(0.125)
    t.resume()
    return { before, after: { collected: t.collected, elapsed: t.elapsed, travelled: t.travelled } }
  })
  expect(info.before.collected).toBe(24)
  expect(info.after).toEqual({ ...info.before, collected: 25 })
  await page.waitForFunction(() => {
    const state = JSON.parse(localStorage.getItem('realtour.hall.trace.summary.reverse') || '{}')
    return !state.pending?.length
  })
  expect(errors).toEqual([])
  await page.locator('#book').click()
  await page.locator('#northLink').click()
  await page.locator('#visitCenter').click()
  await page.waitForURL((url) => url.searchParams.has('ttukseom'))
  await page.waitForFunction(
    () => window.trip?.route.excursion && document.querySelector<HTMLElement>('#loading')?.hidden,
  )
  expect(new URL(page.url()).searchParams.has('offline')).toBe(false)
  await page.evaluate(() => {
    const t = window.trip
    t.mode(false, true)
    for (let i = 0; i < 3000 && !t.done; i++) t.tick(0.125)
  })
  await page.locator('#hall').click()
  await expect(page.locator('[data-group="boost"]')).toHaveAttribute('aria-pressed', 'true')
  expect(calls.filter((x) => x === 'start')).toHaveLength(2)
  expect(calls.filter((x) => x === 'gate')).toHaveLength(27)
  await register(page, '두바퀴')
  await expect(page.locator('#hallMine')).toContainText('1위')
  await expect(page.locator('.hf-row.own')).toContainText('혼합 · 자동')
  await page.locator('[data-group="normal"]').click()
  await expect(page.locator('#hallTotal')).toHaveText('0명')
  await open(page, 'offline&hall')
  await expect(page.locator('[data-group="boost"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#hallMine')).toContainText('두바퀴')
  await expect(page.locator('#hallRegister')).toBeDisabled()
  expect(calls.filter((x) => x === 'start')).toHaveLength(2)
  expect(errors).toEqual([])
})

test('작은 화면과 가로 화면에서 명예의 전당이 다른 조작 영역과 겹치지 않는다', async ({ page }) => {
  await open(page, 'offline&tour=400')
  for (const [width, height] of [
    [320, 640],
    [360, 780],
    [390, 844],
    [495, 780],
    [535, 665],
    [555, 350],
    [711, 680],
    [756, 680],
    [857, 760],
    [1100, 720],
    [1280, 768],
    [1460, 880],
  ]) {
    await page.setViewportSize({ width, height })
    const clashes = await page.evaluate(() => {
      const els = Array.from(
        document.querySelectorAll<HTMLElement>('.actions button, #course, #leave, #map'),
      ).filter((e) => e.offsetWidth > 0)
      const out: string[] = []
      for (const [i, a] of els.entries()) {
        const r = a.getBoundingClientRect()
        if (r.left < 0 || r.right > innerWidth + 0.5) out.push(a.id + ' outside')
        for (const b of els.slice(i + 1)) {
          const t = b.getBoundingClientRect()
          if (
            Math.min(t.bottom, r.bottom) > Math.max(t.top, r.top) + 1 &&
            Math.min(t.right, r.right) > Math.max(t.left, r.left) + 1
          )
            out.push(a.id + ' / ' + b.id)
        }
      }
      return out
    })
    expect.soft(clashes, String(width)).toEqual([])
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await page.locator('#hall').click()
  await expect(page.locator('#hallTotal')).toHaveText('0명')
  expect(await page.locator('#modal').evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
  await page.locator('#hallRules summary').click()
  await expect(page.locator('#hallRules')).toHaveAttribute('open', '')
})
