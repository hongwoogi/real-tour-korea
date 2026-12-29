import { expect, test, type Page } from '@playwright/test'

async function loseScreen(p: Page) {
  await p.evaluate(() => window.world['renderer'].forceContextLoss())
  const overlay = p.locator('#loading')
  await expect(overlay).toBeVisible()
  await expect(overlay).toContainText('화면 연결이 끊겼습니다')
  await expect(p.locator('#modal')).not.toBeVisible()
  const stopped = await p.evaluate(() => window.trip.position)
  await p.keyboard.press('d')
  await p.keyboard.press('a')
  await p.keyboard.press('c')
  // Let enough frames elapse for an automatic ride to travel several metres.
  await p.evaluate(
    () =>
      new Promise<void>((resolve) => {
        let frames = 30
        const step = () => {
          if (--frames) requestAnimationFrame(step)
          else resolve()
        }
        requestAnimationFrame(step)
      }),
  )
  expect(await p.evaluate(() => [window.trip.position, window.trip.auto])).toEqual([stopped, false])
  return stopped
}
async function retry(p: Page, light = false) {
  await Promise.all([
    p.waitForEvent('load'),
    p
      .locator('#loading')
      .getByRole('button', { name: light ? '저용량으로 다시 열기' : '다시 시도', exact: true })
      .click(),
  ])
  await p.waitForFunction(() => !!window.world)
  await expect(p.locator('#loading')).toBeHidden()
}

test('3D 화면이 끊기면 이동과 입력을 막고 저용량 재시작으로 같은 지점을 복구한다', async ({ page }) => {
  await page.goto('/?inspect&offline')
  await page.waitForFunction(() => !!window.world)
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.position > 15)
  const m = await loseScreen(page)
  await expect(page.locator('#loading')).toContainText('저장했습니다')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('realtour.v1.full')!).position)).toBe(m)
  await retry(page, true)
  expect(
    await page.evaluate(() => [
      window.trip.position,
      window.trip.auto,
      window.trip.browsing,
      window.trip.options.high,
      window.world['mobile'],
      window.trip.earned,
    ]),
  ).toEqual([m, false, false, false, true, 1])
  await page.click('#auto')
  await page.waitForFunction((x) => window.trip.position > x, m)
})

test('풍경을 구경하다 화면이 끊겨도 원래 여행 기록과 미리보기 위치를 따로 복구한다', async ({ page }) => {
  await page.goto('/?inspect&offline&tour=712.5')
  await page.waitForFunction(() => !!window.world)
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.position > 715)
  await page.click('#settings')
  const saved = await page.evaluate(() => localStorage.getItem('realtour.v1.full'))
  const m = await loseScreen(page)
  await expect(page.locator('#loading')).toContainText('미리보기')
  await retry(page)
  expect(
    await page.evaluate(() => [
      window.trip.position,
      window.trip.browsing,
      localStorage.getItem('realtour.v1.full'),
    ]),
  ).toEqual([m, true, saved])
  await page.click('#leave')
  expect(await page.evaluate(() => [window.trip.position, window.trip.browsing])).toEqual([0, false])
})
