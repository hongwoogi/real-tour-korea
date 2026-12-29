import { test, expect, type Page } from '@playwright/test'
import type { World } from '../src/world'
import type { Route } from '../src/route'
import type { Trip } from '../src/trip'
declare global {
  interface Window {
    world: World
    route: Route
    trip: Trip
  }
}
const faults = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  faults.set(page, issues)
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|WebGL: INVALID|shader error/i.test(m.text()))
      issues.push(m.text().slice(0, 420))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  await page.goto('/?inspect&offline')
  await page.waitForFunction(() => window.world?.lights, null, { timeout: 60000 })
  await expect(page.locator('#loading')).toBeHidden()
})
test.afterEach(({ page }) => expect(faults.get(page)).toEqual([]))

test('실제 경사 표본에서 페달을 놓으면 평지 감속, 내리막 가속, 오르막 정지', async ({ page }) => {
  const runs = await page.evaluate(() => {
    const { trip: t, route } = window
    return [100, 98390, 194450].map((start) => {
      t.browse(start)
      const samples: number[] = []
      let peak = 0,
        crank = 0
      for (let i = 0; i < 1200; i++) {
        if (i < 600 && i % 30 === 0) t.step(i % 60 ? -1 : 1, 1)
        const prior = t.speed
        t.tick(1 / 60)
        peak = Math.max(peak, Math.abs(prior - t.speed) * 60)
        if (i === 899) crank = t.crank
        if (i === 599 || i === 899 || i === 1199) samples.push(t.speed * 3.6)
      }
      return { slope: route.grade(start), samples, peak, free: Math.abs(t.crank - crank) }
    })
  })
  const [flat, down, up] = runs
  expect(flat.samples[0]).toBeCloseTo(20.8, 0)
  expect(flat.samples[2]).toBeCloseTo(15.7, 0)
  expect(flat.samples[1]).toBeGreaterThan(flat.samples[2])
  expect(down.slope).toBeLessThan(-3)
  expect(down.samples[1]).toBeGreaterThan(down.samples[0])
  expect(down.samples[2]).toBeGreaterThan(down.samples[1])
  expect(down.samples[2]).toBeCloseTo(32.5, 0)
  expect(up.slope).toBeGreaterThan(3)
  expect(up.samples[2]).toBe(0)
  for (const run of runs) {
    expect(run.peak).toBeLessThan(2.8)
    expect(run.free).toBeLessThan(0.012)
  }
})

test('주행 중 S 길게 제동 후 관성, ↓ 짧게 정차, 페달 재시작', async ({ page }) => {
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.trip.speed > 3.2)
  const v = await page.evaluate(() => window.trip.speed)
  await page.keyboard.down('s')
  await expect(page.locator('#brake')).toHaveAttribute('aria-pressed', 'true')
  await page.waitForTimeout(310)
  await page.keyboard.up('s')
  const [next, auto, braking] = await page.evaluate(
    () => [window.trip.speed, window.trip.auto, window.trip.braking] as const,
  )
  expect(auto).toBe(false)
  expect(braking).toBe(false)
  expect(next).toBeGreaterThan(0.3)
  expect(next).toBeLessThan(v)
  await page.keyboard.press('ArrowDown')
  await page.waitForFunction(() => window.trip.speed === 0)
  await expect(page.locator('#brake')).toBeHidden()
  await page.keyboard.press('a')
  await page.waitForFunction(() => window.trip.speed > 0.5)
  await page.click('#brake')
  await page.waitForFunction(() => window.trip.speed === 0)
  await page.click('#walk')
  await expect(page.locator('#brake')).toBeHidden()
})

test('날씨·시간 개별 저장, 낮은 구름 재사용, 강수·터널·감소 모드', async ({ page }) => {
  const sky: string[] = []
  page.on('response', (r) => {
    if (r.url().includes('/overcast.')) sky.push(r.url())
  })
  await page.click('#sun')
  await expect(page.locator('[data-weather]')).toHaveCount(5)
  await page.uncheck('#wet')
  await page.click('[data-weather=rain]')
  await page.waitForFunction(() => window.world.precipitation.visible)
  await expect(page.locator('#wet')).toBeDisabled()
  await expect(page.locator('#wet')).toBeChecked()
  const rain = await page.evaluate(() => window.world.precipitation.geometry.instanceCount)
  await page.locator('#amount').press('Home')
  await page.waitForFunction((n) => window.world.precipitation.geometry.instanceCount < n * 0.5, rain)
  await page.click('[data-time=dusk]')
  await page.click('[data-weather=snow]')
  await page.waitForFunction(
    () => window.trip.options.weather === 'dusk' && window.trip.options.condition === 'snow',
  )
  await expect(page.locator('#wet')).not.toBeChecked()
  await page.locator('#focus').press('End')
  await page.locator('#amount').press('End')
  await page.waitForFunction(() => window.world.lights.uniforms.snowAmount.value === 1)
  await page.evaluate(() => {
    window.trip.options.reduced = true
  })
  await page.waitForFunction(() => !window.world.precipitation.visible)
  await page.evaluate(() => {
    window.trip.options.reduced = false
  })
  await page.waitForFunction(() => window.world.precipitation.visible)
  const tunnel = await page.evaluate(() => {
    for (let m = 200; m < window.route.total - 100; m += 30) {
      if (window.route.link(m).structure === 2 && window.route.link(m + 60).structure === 2) {
        window.trip.browse(m + 30)
        return m + 30
      }
    }
  })
  expect(tunnel).toBeTruthy()
  await page.waitForFunction(() => !window.world.precipitation.visible)
  await page.click('[data-weather=mist]')
  await page.waitForFunction(() => window.world.lights.uniforms.airDensity.value > 0.02)
  expect(await page.evaluate(() => window.world.lights.sight)).toBeLessThan(420)
  await page.click('[data-weather=cloudy]')
  await page.waitForFunction(() => window.world.lights.condition === 'cloudy')
  expect(
    await page.evaluate(
      () =>
        window.world['groves']['material'].uniforms.haze.value ===
        window.world.lights.uniforms.airDensity.value,
    ),
  ).toBe(true)
  expect(sky.length).toBe(1)
  await page.reload()
  await page.waitForFunction(() => window.world?.lights, null, { timeout: 60000 })
  const saved = await page.evaluate(() => {
    const w = window.world.lights
    return [
      w.condition,
      w.uniforms.distanceSoftness.value,
      window.trip.options.weather,
      window.trip.options.intensity,
    ]
  })
  expect(saved).toEqual(['cloudy', 1.5, 'dusk', 1])
  await page.click('#sun')
  await page.click('[data-weather=fair]')
  await page.waitForFunction(() => window.world.lights.condition === 'fair')
  await expect(page.locator('#amount-row')).toBeHidden()
  await expect(page.locator('#wet')).toBeEnabled()
  await page.locator('#focus').press('Home')
  await page.keyboard.press('Escape')
  await expect(page.locator('#lighting')).toBeHidden()
  await page.keyboard.press('c')
  await page.click('#view')
  await page.locator('#follow-zoom').press('End')
  expect(await page.evaluate(() => window.trip.options.zoom)).toBe(1)
  await page.keyboard.press('Escape')
  await expect(page.locator('#views')).toBeHidden()
})

test.describe('작은 화면 주행', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 320, height: 628 }, deviceScaleFactor: 1 })
  test('모바일 터치로 날씨와 브레이크 조절, 화면 회전', async ({ page }) => {
    await page.tap('#sun')
    await page.tap('[data-weather=snow]')
    await page.waitForFunction(() => window.world.lights.condition === 'snow')
    await page.tap('#sun')
    await page.tap('#auto')
    await page.waitForFunction(() => window.trip.speed > 1.5)
    await page.tap('#brake')
    await page.waitForFunction(() => window.trip.speed === 0)
    await expect(page.locator('#brake')).toBeHidden()
    await page.setViewportSize({ width: 568, height: 320 })
    await page.tap('#auto')
    await page.waitForFunction(() => window.trip.speed > 2)
    await page.tap('#sun')
    await page.tap('[data-weather=rain]')
    await page.waitForFunction(() => window.world.lights.condition === 'rain')
    const overlap = await page.evaluate(() => {
      const r = (id: string) => document.querySelector(id)!.getBoundingClientRect()
      return r('#lighting').bottom > r('#brake').top
    })
    expect(overlap).toBe(false)
    await page.tap('#brake')
    await page.waitForFunction(() => window.trip.speed === 0)
    await page.setViewportSize({ width: 413, height: 800 })
    await page.tap('#settings')
    await expect(page.locator('dialog')).toBeVisible()
  })
})
