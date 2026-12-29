import { test, expect, type Page } from '@playwright/test'
import type { Trip } from '../src/trip'

declare global {
  interface Window {
    trip: Trip
  }
}

async function start(page: Page, extra = '') {
  await page.goto('/?inspect&offline' + extra)
  await page.waitForFunction(() => window.trip && document.querySelector<HTMLElement>('#loading')?.hidden)
  await expect(page.locator('#loadingTile')).toBeHidden()
}

test('숫자키로 단계를 바꿔도 자동 주행과 제동, 도보의 속도 기준을 유지한다', async ({ page }) => {
  await start(page)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.trip.speed > 0.3)
  for (const level of [1, 2, 3, 0]) {
    await page.keyboard.press(String(level))
    const state = await page.evaluate(() => {
      const t = window.trip
      return [t.boost, t.speed / t.pace, t.auto]
    })
    expect(state).toEqual([level, 2 ** level, true])
    await expect(page.locator('#booster')).toHaveText(level ? 2 ** level + '배' : '부스터')
  }
  await page.keyboard.press('3')
  await page.keyboard.press('s')
  await page.waitForFunction(() => !window.trip.auto && window.trip.speed === 0)
  await page.click('#walk')
  await page.keyboard.press('a')
  await page.waitForFunction(() => window.trip.walkDistance > 0 && window.trip.speed === 0)
  expect(await page.evaluate(() => window.trip.walkDistance)).toBeCloseTo(0.88)
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.trip.pace > 1.2)
  expect(await page.evaluate(() => window.trip.speed / window.trip.pace)).toBe(8)
  await page.click('#boostOff')
  expect(await page.evaluate(() => window.trip.speed / window.trip.pace)).toBe(1)
  await expect(page.locator('#auto')).toHaveAttribute('aria-pressed', 'true')
})

test('부스터로 통과한 곳은 비워 두고 다음 인증센터부터 정상 수집한다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('realtour.v1.options', JSON.stringify({ short: true })))
  await start(page)
  await page.keyboard.press('3')
  await page.click('#auto')
  await expect(page.locator('#toast')).toContainText('아라서해갑문 · 스탬프 미획득')
  await expect(page.locator('#toast')).toContainText('부스터')
  await expect(page.locator('#toast .seal')).toHaveCount(0)
  await expect(page.locator('#count')).toHaveText('0')
  await page.keyboard.press('0')
  const saved = await page.evaluate(() => {
    const t = window.trip
    for (let i = 0; i < 400 && t.count < 2; i++) t.tick(0.125)
    t.pause()
    return [t.count, t.earned, !!t.got(0), t.got(1)]
  })
  expect(saved).toEqual([2, 1, false, expect.any(String)])
  await page.keyboard.press('2')
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.locator('#booster')).toHaveText('부스터')
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#book')
  await expect(page.locator('.stamp.got')).toHaveCount(1)
  await expect(page.locator('.stamp').first()).toContainText('통과 · 미획득')
  await expect(page.locator('.stamp.got')).toContainText('아라한강갑문')
  await expect(page.locator('#mission')).toContainText('1 / 25')
  expect(await page.evaluate(() => window.trip.got(1))).toBe(saved[3])
})

test('통과 직전에 부스터를 끄면 도장을 받으며 다시 켜도 획득 날짜가 유지된다', async ({ page }) => {
  await start(page)
  await page.click('#walk')
  await page.keyboard.press('3')
  await page.keyboard.press('a')
  await page.waitForFunction(() => window.trip.speed === 0 && window.trip.position > 0)
  expect(await page.evaluate(() => window.trip.position)).toBeCloseTo(0.88 * 8)
  await page.keyboard.press('0')
  await page.click('#auto')
  await expect(page.locator('#toast')).toContainText('아라서해갑문 스탬프 획득')
  await expect(page.locator('#count')).toHaveText('1')
  const receipt = await page.evaluate(() => window.trip.got(0))
  await page.keyboard.press('1')
  await page.click('#book')
  await expect(page.locator('.stamp.got')).toHaveCount(1)
  await page.keyboard.press('2')
  await page.keyboard.press('Escape')
  await expect(page.locator('#booster')).toHaveText('2배')
  await page.keyboard.press('d')
  expect(await page.evaluate(() => [window.trip.got(0), window.trip.auto, window.trip.boost])).toEqual([
    receipt,
    false,
    1,
  ])
})

test('요약 여행에서도 25곳 모두 부스터로 통과하면 도장을 받지 못한다', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('realtour.v1.options', JSON.stringify({ short: true })))
  await start(page)
  const runs = await page.evaluate(() => {
    const t = window.trip
    return [1, 2, 3].map((level) => {
      t.reset()
      t.mode(true, true)
      t.setBoost(level)
      let jumps = 0,
        earned = 0
      for (let i = 0; i < 5000 && !t.done; i++) {
        const result = t.tick(0.125)
        jumps += Number(result.skipped)
        earned += Number(result.awarded)
      }
      t.resume()
      return [t.done, t.count, jumps, earned, t.earned, t.credited, t.collected, t.boost]
    })
  })
  expect(runs).toEqual(Array(3).fill([true, 25, 24, 0, 0, 0, 0, 0]))
})

test('부스터로 마지막 센터에 도착해도 도장과 완주 인증이 생기지 않는다', async ({ page }) => {
  await page.addInitScript(() => {
    const stamps = Array(24).fill('2026-05-30T13:01:02.000Z')
    const data = { position: 603666, travelled: 603666, elapsed: 1234, routeVersion: 8, stamps }
    localStorage.setItem('realtour.v1.full', JSON.stringify(data))
  })
  await start(page)
  await page.keyboard.press('1')
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('을숙도에 도착했어요')
  await expect(page.locator('#modal #toast')).toContainText('낙동강하굿둑 · 스탬프 미획득')
  await expect(page.locator('#modal .seal')).toHaveCount(0)
  await page.click('#final')
  await expect(page.locator('#mission')).toContainText('24 / 25')
  await expect(page.locator('.stamp.got')).toHaveCount(24)
  await expect(page.locator('.stamp').last()).not.toHaveClass(/got/)
})

test('북단에서 미획득한 뒤 다시 출발하면 부스터 없이 도전할 수 있다', async ({ page }) => {
  await start(page, '&ttukseom=1')
  await page.keyboard.press('2')
  await page.click('#auto')
  await page.evaluate(() => {
    const t = window.trip
    for (let i = 0; i < 1000 && t.next && t.next.at - t.position > 10; i++) t.tick(0.1)
  })
  await expect(page.locator('#modal #toast')).toContainText('뚝섬전망콤플렉스 · 스탬프 미획득')
  await expect(page.locator('#modal .inked')).toHaveCount(0)
  await expect(page.locator('#count')).toHaveText('0')
  await page.click('#retryRide')
  expect(
    await page.evaluate(() => {
      const t = window.trip
      return [t.browsing, t.boost, t.position - t.departure, t.earned]
    }),
  ).toEqual([false, 0, 0, 0])
  await page.click('#auto')
  await page.evaluate(() => {
    const t = window.trip
    for (let i = 0; i < 1000 && t.next && t.next.at - t.position > 6; i++) t.tick(0.1)
  })
  await expect(page.locator('#modal h2')).toHaveText('뚝섬 스탬프 획득')
  await expect(page.locator('#count')).toHaveText('1')
})

test.describe('휴대폰', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 620 } })
  test('터치로 3단을 선택하고 자동 걷기 중에도 바로 해제할 수 있다', async ({ page }) => {
    await start(page)
    await page.tap('#walk')
    await page.tap('#booster')
    await expect(page.locator('#boostPanel')).toContainText('스탬프')
    for (const level of [1, 2, 3, 0]) {
      await expect(page.locator('[data-boost="' + level + '"]')).toBeInViewport({ ratio: 1 })
    }
    await page.tap('[data-boost="3"]')
    await expect(page.locator('#boostPanel')).toBeHidden()
    await page.tap('#auto')
    await expect(page.locator('#toast')).toContainText('스탬프 미획득')
    await expect(page.locator('#toast')).toBeInViewport({ ratio: 1 })
    await expect(page.locator('#count')).toHaveText('0')
    await page.setViewportSize({ width: 620, height: 320 })
    await page.tap('#boostOff')
    await expect(page.locator('#booster')).toHaveText('부스터')
    await expect(page.locator('#auto')).toHaveAttribute('aria-pressed', 'true')
    await page.tap('#booster')
    await page.tap('[data-boost="1"]')
    await expect(page.locator('#booster')).toHaveText('2배')
  })
})
