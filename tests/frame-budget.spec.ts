import { test, expect } from '@playwright/test'
import { FrameBudget } from '../src/budget'

test('안정된 30 Hz와 일시 정지는 해상도를 바꾸지 않고 지연이 이어질 때만 두 단계로 조절한다', () => {
  const budget = new FrameBudget()
  const run = (frames: number, dt: number, moving = true) => {
    const changes: number[] = []
    for (let i = 0; i < frames; i++) if (budget.sample(dt, moving, false)) changes.push(budget.scale)
    return changes
  }
  expect(run(180, 1 / 30)).toEqual([])
  expect(run(1, 0.14)).toEqual([])
  expect(run(60, 1 / 60)).toEqual([])
  expect(run(280, 0.05)).toEqual([0.86, 0.72])
  expect(run(40, 0.0333)).toEqual([])
  expect(run(1800, 1 / 60)).toEqual([0.86, 1])
  expect(run(245, 1 / 18)).toEqual([0.86, 0.72])
  expect(run(7, 0.07, false)).toEqual([])
  expect(run(5, 0.07, false)).toEqual([1])
  // Each resize starts a 1.5 s cooldown, including the return to full size.
  expect(run(100, 1 / 22)).toEqual([0.86])
  expect(run(80, 1 / 22)).toEqual([0.72])
  expect(budget.sample(1 / 25, true, true)).toBe(true)
  expect(budget.scale).toBe(1)
})

for (const compact of [true, false]) {
  test(
    '자동 해상도에서 사진 크기와 화면 표시, 수동 설정이 유지된다 ' + (compact ? '휴대폰' : '데스크톱'),
    async ({ browser }) => {
      const page = await browser.newPage({
        viewport: compact ? { width: 390, height: 844 } : { width: 1280, height: 768 },
        isMobile: compact,
        hasTouch: compact,
        deviceScaleFactor: compact ? 2 : 1,
      })
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error' || /GL_INVALID|shader error/i.test(m.text()))
          errors.push(m.text().slice(0, 260))
      })
      try {
        await page.goto('/?inspect&offline')
        await page.waitForFunction(
          () => window.world?.lights && document.getElementById('loading')!.hidden,
          null,
          { timeout: 60000 },
        )
        await page.click('#settings')
        await expect(page.locator('#adaptive')).toHaveAttribute('aria-pressed', 'true')
        const result = await page.evaluate(async () => {
          const w = window.world
          const canvas = document.querySelector<HTMLCanvasElement>('#world')!
          const size = () => [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight]
          const full = size()
          for (let i = 0; i < 160; i++) w.adjustResolution(1 / 20, true, true)
          w.render(window.trip.position, true, 1.7, 0.05, 2, 0, false)
          const scaled = size()
          const gl = canvas.getContext('webgl2')!
          const sample = new Uint8Array(4)
          gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, sample)
          const photo = await w.photograph()
          if (!photo) throw Error('Snapshot missing')
          const img = await createImageBitmap(photo)
          const captured = [img.width, img.height]
          img.close()
          return { full, scaled, captured, resumed: size(), pixel: sample[0] + sample[1] + sample[2] }
        })
        const { full, scaled, captured, resumed, pixel } = result
        expect(scaled[0] / full[0]).toBeCloseTo(0.72, 2)
        expect(scaled[1] / full[1]).toBeCloseTo(0.72, 2)
        expect(scaled.slice(2)).toEqual(full.slice(2))
        expect(captured).toEqual(full.slice(0, 2))
        expect(resumed).toEqual(full)
        expect(pixel).toBeGreaterThan(0)
        await page.click('#adaptive')
        await expect(page.locator('#adaptive')).toHaveAttribute('aria-pressed', 'false')
        await page.reload()
        await page.waitForFunction(
          () => window.world?.lights && document.getElementById('loading')!.hidden,
          null,
          { timeout: 60000 },
        )
        await page.click('#settings')
        await expect(page.locator('#adaptive')).toHaveAttribute('aria-pressed', 'false')
        const disabled = await page.evaluate(() => {
          const c = document.querySelector<HTMLCanvasElement>('#world')!
          const before = c.width
          for (let i = 0; i < 185; i++)
            window.world.adjustResolution(0.046, true, window.trip.options.adaptive)
          return c.width === before
        })
        expect(disabled).toBe(true)
        expect(errors).toEqual([])
      } finally {
        await page.close()
      }
    },
  )
}
