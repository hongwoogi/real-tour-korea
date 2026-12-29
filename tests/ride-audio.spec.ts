import { test, expect, type Page } from '@playwright/test'
import type { Trip } from '../src/trip'
import { silent, playlist } from './radio-silence.mjs'

declare global {
  interface Window {
    trip: Trip
    meter: {
      contexts: AudioContext[]
      loops: AudioBufferSourceNode[]
      rms: () => number
      output: number[]
      hits: { offset: number; rate: number; at: number; speed: number; distance: number }[]
    }
  }
}

// Observe the real Web Audio output, including the mixer, without opening a microphone.
async function start(page: Page) {
  const errors: string[] = []
  const audio: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (/(ride-foley|footsteps).*\.mp3/.test(r.url())) audio.push(r.url())
  })
  await page.addInitScript(() => {
    const contexts: AudioContext[] = []
    const loops: AudioBufferSourceNode[] = []
    const hits: Window['meter']['hits'] = []
    let meter: AnalyserNode | undefined
    const samples = new Float32Array(2048)
    window.meter = {
      contexts,
      loops,
      hits,
      output: [],
      rms() {
        if (!meter || meter.context.state !== 'running') return 0
        meter.getFloatTimeDomainData(samples)
        return Math.sqrt(samples.reduce((sum, s) => sum + s * s, 0) / samples.length)
      },
    }
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options)
        contexts.push(this)
        meter = this.createAnalyser()
      }
      createBufferSource() {
        const node = super.createBufferSource()
        const play = node.start.bind(node)
        node.start = (when, offset, duration) => {
          if (!node.loop)
            hits.push({
              offset: offset ?? 0,
              rate: node.playbackRate.value,
              at: this.currentTime,
              speed: window.trip.speed,
              distance: window.trip.walkDistance,
            })
          play(when, offset, duration)
        }
        loops.push(node)
        return node
      }
    }
    const connect = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (this: AudioNode, ...args: any[]) {
      if (meter && args[0] === this.context.destination) {
        Reflect.apply(connect, this, [meter])
        if (this instanceof GainNode) window.meter.output.push(this.gain.value)
      }
      return Reflect.apply(connect, this, args)
    } as typeof connect
  })
  await page.goto('/?inspect&compact=1&offline')
  await expect(page.locator('#loading')).toBeHidden({ timeout: 65000 })
  await page.waitForFunction(() => !!window.trip)
  return { errors, audio }
}
const audible = (page: Page) =>
  page.waitForFunction(() => window.meter.rms() > 0.0005, null, { timeout: 12000 })
const idle = (page: Page) =>
  page.waitForFunction(() => window.meter.contexts.every((c) => c.state !== 'running'), null, {
    timeout: 5000,
  })

test('이동 효과음은 조작 후에만 로드하고 페달, 제동, 일시 정지, 수첩, 도보에 맞춰 전환한다', async ({
  page,
}) => {
  const { audio, errors } = await start(page)
  await page.click('#settings')
  await expect(page.locator('#ride-volume')).toHaveValue('70', { timeout: 2500 })
  await page.keyboard.press('Escape')
  expect(audio).toHaveLength(0)
  expect(await page.evaluate(() => window.meter.contexts.length)).toBe(0)
  await page.keyboard.press('a')
  await audible(page)
  await page.keyboard.press('d')
  await page.waitForFunction(() => window.trip.cadence < 0.1 && window.trip.speed > 0.5)
  await audible(page)
  await page.keyboard.press('s')
  await page.waitForFunction(() => window.trip.speed === 0)
  await idle(page)
  await page.keyboard.press('Space')
  await audible(page)
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await idle(page)
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden')
    document.dispatchEvent(new Event('visibilitychange'))
  })
  await audible(page)
  await page.click('#book')
  await idle(page)
  await page.keyboard.press('Escape')
  await audible(page)
  await page.click('#walk')
  await page.waitForFunction(() => window.meter.hits.length > 0, null, { timeout: 4500 })
  await audible(page)
  await page.click('#bike')
  await audible(page)
  await page.click('#auto')
  await idle(page)
  const result = await page.evaluate(() => {
    const { contexts, loops } = window.meter
    return [contexts.length, loops.filter((s) => s.loop).length, loops.some((s) => !s.loop)]
  })
  expect(result[0]).toBe(1)
  expect(result[1]).toBe(22)
  expect(result[2]).toBe(true)
  expect(audio.map((url) => url.includes('footsteps'))).toEqual([false, true])
  expect(errors).toEqual([])
})

test('도보는 실제 착지마다 한 번 울리고 출발 광장의 블록에서 아스팔트로 넘어간다', async ({ page }) => {
  const { errors, audio } = await start(page)
  await page.click('#walk')
  await page.click('#sun')
  await page.uncheck('#wet')
  await page.click('#sun')
  await page.evaluate(() => window.trip.browse(13.2))
  await page.click('#settings')
  await expect(page.locator('.ride-sound p')).toHaveText('발걸음 · 보도블록')
  await page.click('#close')
  expect(audio).toEqual([])
  await page.keyboard.press('a')
  await audible(page)
  await idle(page)
  await page.keyboard.press('a')
  await page.waitForTimeout(280)
  expect(await page.evaluate(() => window.meter.hits.length)).toBe(1)
  await page.keyboard.press('d')
  await page.keyboard.press('a')
  await page.keyboard.press('d')
  await page.waitForFunction(() => window.trip.walkDistance > 3.4)
  await idle(page)
  const { hits, output, loops } = await page.evaluate(() => ({
    hits: window.meter.hits,
    output: window.meter.output,
    loops: window.meter.loops.some((node) => node.loop),
  }))
  expect(output).toHaveLength(1)
  expect(20 * Math.log10(output[0])).toBeCloseTo(-10, 5)
  expect(loops).toBe(false)
  expect(hits.map((h) => Math.floor(h.offset / 1.6))).toEqual([2, 2, 2, 0, 0])
  expect(new Set(hits.map((h) => h.rate)).size).toBe(5)
  for (const [i, h] of hits.entries()) {
    expect(Math.floor(h.distance / 0.765 + 0.5)).toBe(i + 1)
    if (i) expect(h.at).toBeGreaterThan(hits[i - 1].at)
  }
  await page.click('#settings')
  await expect(page.locator('.ride-sound p')).toHaveText('발걸음 · 아스팔트')
  await page.click('#close')
  await page.evaluate(() => window.trip.browse(84517))
  await page.waitForTimeout(450)
  expect(await page.evaluate(() => window.meter.hits.length)).toBe(hits.length)
  await page.click('#auto')
  await page.waitForFunction(() => window.meter.hits.length >= 7)
  await page.keyboard.press('m')
  await idle(page)
  const quiet = await page.evaluate(() => [window.meter.hits.length, window.trip.walkDistance])
  await page.waitForFunction((d) => window.trip.walkDistance > d + 2, quiet[1])
  expect(await page.evaluate(() => window.meter.hits.length)).toBe(quiet[0])
  await page.keyboard.press('m')
  await audible(page)
  await page.click('#auto')
  await idle(page)
  const bridge = await page.evaluate(() => window.meter.hits.slice(5))
  expect(bridge.every((h) => Math.floor(h.offset / 1.6) === 3)).toBe(true)
  expect(bridge[0].distance).toBeLessThan(1)
  expect(bridge[quiet[0] - 5].distance).toBeGreaterThan(quiet[1] + 2)
  expect(audio).toHaveLength(1)
  expect(audio[0]).toContain('footsteps')
  expect(errors).toEqual([])
})

test('발걸음은 전용 보도, 나무 데크, 자갈길, 비와 터널을 반영한다', async ({ page }) => {
  const { errors, audio } = await start(page)
  const result = await page.evaluate(async () => {
    const { walkingGround, roadSound, footSurfaces } = await import('/src/ride-mix.ts')
    const { footfalls, stepLength, walkPhase } = await import('/src/gait.ts')
    const t = window.trip
    t.mode(false, false)
    t.options.condition = 'rain'
    t.options.intensity = 1
    const sample = (m: number) => {
      t.browse(m)
      const { material, wet, cover } = walkingGround(t, true)
      return [footSurfaces[material], wet, cover, roadSound(t, true).surface]
    }
    const marks = [100, 560500, 5, 84517, 147850, 9200, 16500, 29496, 78725].map(sample)
    const steps = Array.from({ length: 12 }, (_, i) => {
      const contact = (i + 0.5) * stepLength
      return [footfalls(contact - 0.0001), footfalls(contact + 0.0001), Math.round(walkPhase(contact) * 100)]
    })
    return { marks, steps }
  })
  expect(result.marks.map((s) => s[0])).toEqual([
    '아스팔트',
    '콘크리트',
    '보도블록',
    '나무 데크',
    '자갈길',
    '콘크리트',
    '보도블록',
    '보도블록',
    '아스팔트',
  ])
  expect(result.marks[5].slice(1)).toEqual([1, 0, 0])
  expect(result.marks[6].slice(1)).toEqual([1, 0, 0])
  expect(result.marks[8].slice(1)).toEqual([0, 1, 0])
  for (const [i, hit] of result.steps.entries()) expect(hit).toEqual([i, i + 1, i % 2 ? 60 : 10])
  expect(audio).toEqual([])
  expect(errors).toEqual([])
})

test('라디오와 이동 효과음 음량을 따로 저장하고 효과음을 꺼도 방송을 유지한다', async ({ page }) => {
  const { errors, audio } = await start(page)
  await page.route('https://stream.ifm.kr/**', (route) => {
    const index = route.request().url().includes('.m3u8')
    return route.fulfill({
      headers: { 'access-control-allow-origin': '*' },
      contentType: index ? 'application/vnd.apple.mpegurl' : 'audio/aac',
      body: index ? playlist : silent,
    })
  })
  await page.click('#settings')
  await page.locator('#ride-volume').fill('35')
  await expect(page.locator('#ride-level')).toHaveText('35%')
  await page.click('#ride-mute')
  await page.keyboard.press('Escape')
  await page.reload()
  await expect(page.locator('#loading')).toBeHidden({ timeout: 65000 })
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.speed > 0.6)
  expect(audio).toHaveLength(0)
  await page.keyboard.press('m')
  await audible(page)
  await page.click('#radio')
  await page.click('#radio-play')
  await expect(page.locator('#radio-panel')).toHaveAttribute('data-state', 'playing')
  await page.locator('#radio-volume').fill('19')
  await page.click('#radio-close')
  await page.keyboard.press('m')
  await idle(page)
  await expect(page.locator('#radio-mini')).toHaveAttribute('data-state', 'playing')
  await page.click('#settings')
  await expect(page.locator('#ride-volume')).toHaveValue('35')
  await expect(page.locator('#ride-mute')).toHaveAttribute('aria-pressed', 'true')
  await page.click('#ride-mute')
  await page.keyboard.press('Escape')
  await audible(page)
  await page.click('#radio')
  await expect(page.locator('#radio-volume')).toHaveValue('19')
  await page.click('#radio-play')
  await audible(page)
  expect(errors).toEqual([])
})

async function swipe(page: Page, side: number) {
  const cdp = await page.context().newCDPSession(page)
  const pad = (await page.locator('.pad[data-step="' + side + '"]').boundingBox())!
  for (const [type, y] of [
    ['touchStart', 0.08],
    ['touchMove', 0.7],
    ['touchEnd', 0.92],
  ] as const) {
    await cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints:
        type === 'touchEnd' ? [] : [{ x: pad.x + pad.width / 2, y: pad.y + pad.height * y, id: 1 }],
    })
  }
  await cdp.detach()
}

test.describe('휴대폰 이동 효과음', () => {
  test.use({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true })
  test('미리 듣기는 이동과 수집에 영향을 주지 않고 두 페달 드래그와 같은 오디오를 재사용한다', async ({
    page,
  }) => {
    const { errors, audio } = await start(page)
    const progress = () =>
      page.evaluate(() => {
        const t = window.trip
        return [t.position, t.elapsed, t.travelled, t.earned, t.speed, t.crank, t.auto]
      })
    const before = await progress()
    await page.tap('#settings')
    const button = page.locator('#ride-listen')
    await expect(button).toBeInViewport({ ratio: 1 })
    expect(await page.locator('.ride-sound').evaluate((r) => r.scrollWidth <= r.clientWidth)).toBe(true)
    await button.tap()
    await audible(page)
    await expect(button).toHaveText('듣기 중지')
    await page.locator('#ride-volume').fill('49')
    await expect(page.locator('#ride-level')).toHaveText('49%')
    await expect(button).toHaveText('미리 듣기', { timeout: 9000 })
    await idle(page)
    await button.tap()
    await audible(page)
    await page.tap('#ride-mute')
    await idle(page)
    await expect(button).toBeDisabled()
    await page.tap('#ride-mute')
    await button.tap()
    await audible(page)
    await page.tap('#close')
    await idle(page)
    expect(await progress()).toEqual(before)
    for (const side of [-1, 1]) {
      await swipe(page, side)
      await audible(page)
      expect(await page.evaluate(() => window.trip.last)).toBe(side)
    }
    await page.tap('#brake')
    await idle(page)
    expect(audio).toHaveLength(1)
    expect(errors).toEqual([])
  })

  test('도보 미리 듣기와 양발 드래그는 현재 노면의 발소리와 물소리만 불러온다', async ({ page }) => {
    const { audio, errors } = await start(page)
    await page.tap('#walk')
    await page.evaluate(() => window.trip.browse(147850))
    await page.tap('#sun')
    await page.tap('[data-weather=rain]')
    await page.tap('#sun')
    await page.tap('#settings')
    await expect(page.locator('.ride-sound p')).toHaveText('발걸음 · 자갈길')
    await expect(page.locator('#ride-listen')).toBeInViewport({ ratio: 1 })
    expect(await page.locator('.ride-sound').evaluate((r) => r.scrollWidth <= r.clientWidth)).toBe(true)
    expect(audio).toHaveLength(0)
    await page.tap('#ride-listen')
    await audible(page)
    await page.waitForFunction(() => window.meter.hits.length >= 4)
    await page.tap('#close')
    await idle(page)
    const before = await page.evaluate(() => ({
      hits: window.meter.hits.splice(0),
      position: window.trip.position,
      distance: window.trip.walkDistance,
    }))
    expect(before.position).toBe(147850)
    expect(before.distance).toBe(0)
    expect(before.hits.map((h) => Math.floor(h.offset / 1.6)).slice(0, 4)).toEqual([4, 5, 4, 5])
    for (const side of [-1, 1]) {
      await swipe(page, side)
      await audible(page)
      await idle(page)
      expect(await page.evaluate(() => window.trip.last)).toBe(side)
    }
    const walked = await page.evaluate(() => ({
      sounds: window.meter.hits.map((h) => Math.floor(h.offset / 1.6)),
      distance: window.trip.walkDistance,
      contexts: window.meter.contexts.length,
    }))
    expect(walked.distance).toBeGreaterThan(1.4)
    expect(walked.contexts).toBe(1)
    expect(walked.sounds).toEqual(
      Array.from({ length: Math.floor(walked.distance / 0.765 + 0.5) }, () => [4, 5]).flat(),
    )
    await page.evaluate(() => window.trip.browse(78725))
    await page.tap('#settings')
    await expect(page.locator('.ride-sound p')).toHaveText('발걸음 · 아스팔트')
    await page.tap('#ride-listen')
    await audible(page)
    await page.tap('#ride-mute')
    await idle(page)
    const tunnel = await page.evaluate((n) => window.meter.hits.slice(n), walked.sounds.length)
    expect(tunnel.length).toBeGreaterThan(0)
    expect(tunnel.every((h) => h.offset < 1.6)).toBe(true)
    expect(audio).toHaveLength(1)
    expect(audio[0]).toContain('footsteps')
    expect(errors).toEqual([])
  })
})

test('느린 도보 음원 요청을 취소해도 바로 자전거로 바꿀 수 있고 재전환 때 한 번만 재생한다', async ({
  page,
}) => {
  const { errors, audio } = await start(page)
  let resume!: () => void
  const waiting = new Promise<void>((resolve) => {
    resume = resolve
  })
  const bank = /footsteps.*\.mp3/
  await page.route(
    bank,
    async (route) => {
      await waiting
      await route.fulfill({ body: 'discarded', contentType: 'audio/mpeg' }).catch(() => {})
    },
    { times: 1 },
  )
  await page.click('#walk')
  const request = page.waitForRequest(bank)
  await page.click('#auto')
  await request
  await page.click('#bike')
  resume()
  await audible(page)
  expect(await page.evaluate(() => window.meter.hits.length)).toBe(0)
  await page.click('#walk')
  await page.click('#walk')
  await page.waitForFunction(() => window.meter.hits.length > 0, null, { timeout: 6500 })
  await audible(page)
  await page.click('#auto')
  await idle(page)
  await page.click('#settings')
  await expect(page.locator('#ride-retry')).toBeHidden()
  expect(audio.map((url) => url.includes('footsteps'))).toEqual([true, false, true])
  expect(await page.evaluate(() => window.meter.contexts.length)).toBe(1)
  expect(errors).toEqual([])
})

test('효과음 파일 손상 시 주행을 유지하고 수동 재시도 한 번으로 복구한다', async ({ page }) => {
  const { errors, audio } = await start(page)
  await page.route(
    /ride-foley.*\.mp3/,
    (route) => route.fulfill({ body: 'bad audio', contentType: 'audio/mpeg' }),
    { times: 1 },
  )
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.speed >= 1)
  await page.click('#settings')
  await expect(page.locator('#ride-retry')).toBeVisible()
  expect(audio).toHaveLength(1)
  await page.click('#ride-retry')
  await expect(page.locator('#ride-retry')).toBeHidden()
  await page.click('#close')
  await audible(page)
  expect(audio).toHaveLength(2)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })))
  await page.waitForFunction(() => window.meter.contexts.every((ctx) => ctx.state === 'closed'))
  expect(errors).toEqual([])
})

test('실측 경로에서 크랭크와 허브가 구별되고 노면, 비, 터널 및 내리막 속도를 따른다', async ({ page }) => {
  const { errors, audio } = await start(page)
  const sample = await page.evaluate(async () => {
    const { rideLevels, roadSound } = await import('/src/ride-mix.ts')
    const t = window.trip
    const riding = { speed: 6, cadence: 7.5, braking: false, driveForce: 30, crank: 3.5, freewheelSpeed: 0 }
    const at = (m: number, rain = false) => {
      t.browse(m)
      t.options.condition = rain ? 'rain' : 'fair'
      return rideLevels(riding, roadSound(t, rain))
    }
    const dry = at(100),
      wet = at(100, true),
      deck = at(84517),
      gravel = at(147850)
    const tunnel = at(78725, true),
      blocks = at(5),
      slab = at(560500)
    t.options.condition = 'fair'
    t.browse(98390)
    const values = []
    for (let i = 0; i < 1020; i++) {
      if (i < 540 && i % 30 === 0) t.step(i % 60 ? -1 : 1, 1)
      t.tick(1 / 60)
      if ([478, 720, 1019].includes(i)) values.push(rideLevels(t, roadSound(t, false)))
    }
    t.brake(true)
    const braking = rideLevels(t, roadSound(t, false))
    t.pause()
    return {
      dry,
      wet,
      deck,
      tunnel,
      gravel,
      blocks,
      slab,
      values,
      braking,
      parked: rideLevels(t, roadSound(t, false)),
    }
  })
  const [pushing, free, faster] = sample.values
  expect(pushing.chain).toBeGreaterThan(0.05)
  expect(pushing.hub).toBe(0)
  expect(free.chain).toBe(0)
  expect(free.hub).toBeGreaterThan(0.1)
  expect(faster.clicks).toBeGreaterThan(free.clicks)
  expect(faster.wind).toBeGreaterThan(free.wind)
  expect(sample.braking.brake).toBeGreaterThan(0.15)
  expect(sample.dry.spray).toBe(0)
  expect(sample.wet.spray).toBeGreaterThan(0)
  expect(sample.tunnel.spray).toBe(0)
  expect(sample.tunnel.reflection).toBeGreaterThan(0.4)
  expect(sample.tunnel.wind).toBeLessThan(sample.dry.wind)
  expect(sample.deck.joints).toBeGreaterThan(sample.blocks.joints)
  expect(sample.slab.tire).toBeLessThan(sample.dry.tire)
  expect(sample.gravel.gravel).toBeGreaterThan(0)
  expect(sample.gravel.spray).toBe(0)
  const { tire, wind, hub, chain, brake } = sample.parked
  expect([tire, wind, hub, chain, brake]).toEqual([0, 0, 0, 0, 0])
  expect(audio).toHaveLength(0)
  expect(errors).toEqual([])
})
