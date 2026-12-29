import { expect, test } from '@playwright/test'

for (const unavailable of [false, true]) {
  test(
    '모바일 고화질을 요청할 때만 효과 로드 · ' + (unavailable ? '연결 실패' : '성공'),
    async ({ browser }) => {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 2,
      })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      const chunks: string[] = []
      page.on('request', (req) => {
        if (/high-effects|\/n8ao\.|\/postprocessing\./.test(req.url())) chunks.push(req.url())
      })
      let resume!: () => void
      const pending = new Promise<void>((resolve) => {
        resume = resolve
      })
      await page.route('**/high-effects.ts*', async (route) => {
        await pending
        if (unavailable) await route.abort()
        else await route.continue()
      })
      try {
        await page.goto('/?inspect&offline')
        await page.waitForFunction(() => !!window.world)
        await page.click('#settings')
        const quality = page.locator('#quality')
        await expect(quality).toHaveText('꺼짐')
        expect(chunks).toHaveLength(0)
        await quality.click()
        await expect(quality).toBeDisabled()
        await page.keyboard.press('Escape')
        await page.click('#settings')
        await expect(quality).toBeDisabled()
        resume()
        await expect(quality).toBeEnabled()
        await expect(quality).toHaveAttribute('aria-pressed', String(!unavailable))
        expect(chunks.some((url) => url.includes('high-effects'))).toBe(true)
        expect(await page.evaluate(() => window.trip.options.high)).toBe(!unavailable)
        if (unavailable) {
          await expect(page.locator('#qualityInfo')).toContainText('불러오지 못했습니다')
        } else {
          await quality.click()
          await expect(quality).toHaveText('꺼짐')
        }
        await page.keyboard.press('Escape')
        const m = await page.evaluate(() => window.trip.position)
        await page.keyboard.press('Space')
        await page.waitForFunction((start) => window.trip.position > start, m)
        expect(errors).toEqual([])
      } finally {
        resume()
        await page.close()
      }
    },
  )
}
