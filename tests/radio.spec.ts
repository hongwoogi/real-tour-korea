import { test, expect, type Page } from '@playwright/test'
import { areaIndex, channels, radioAreas, sourceId, stationIds, tune } from '../src/radio-stations'
import { silent, playlist } from './radio-silence.mjs'

async function setup(page: Page, start = '') {
  const hits: string[] = []
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(e.message))
  await page.addInitScript(() => {
    const Constructor = window.Audio
    const records: HTMLAudioElement[] = []
    Object.assign(window, { radioAudios: records })
    window.Audio = class extends Constructor {
      constructor() {
        super()
        records.push(this)
      }
    }
  })
  await page.context().route(/^https?:\/\//, async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const domain = url.hostname
    if (domain === '127.0.0.1') return route.continue()
    const send = (contentType: string, body: string | Buffer) =>
      route.fulfill({
        body,
        contentType,
        headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store' },
      })
    const path = url.pathname
    if (domain === 'local.adguard.org') return send('application/javascript', '')
    if (path.endsWith('.aac')) return send('audio/aac', silent)
    hits.push(domain + path)
    if (domain === 'cfpwwwapi.kbs.co.kr')
      return send(
        'application/json',
        JSON.stringify({
          channel_item: [{ service_url: 'https://test.kbs.co.kr/' + path.split('/').at(-1) + '.m3u8' }],
        }),
      )
    if (domain === 'sminiplay.imbc.com')
      return send(
        'application/javascript',
        '__aacplay({"AACLiveURL":"https://test.imbc.com/' + url.searchParams.get('channel') + '.m3u8"});',
      )
    if (domain === 'apis.sbs.co.kr')
      return send('text/html', 'https://test.sbs.co.kr/' + path.split('/').at(-1) + '.m3u8')
    if (path.endsWith('.m3u8')) return send('application/vnd.apple.mpegurl', playlist)
    faults.push(domain + path)
    return route.abort()
  })
  await page.goto('/?inspect&offline' + start)
  await ready(page)
  return { hits, faults }
}

async function ready(page: Page) {
  await page.waitForFunction(() => window.world?.lights && document.getElementById('loading')?.hidden, null, {
    timeout: 60000,
  })
}

function audioState(page: Page) {
  return page.evaluate(() => {
    const audios = (window as unknown as { radioAudios: HTMLAudioElement[] }).radioAudios
    return audios.map((a) => ({
      paused: a.paused,
      src: !!a.src,
      muted: a.muted,
      volume: a.volume,
      ready: a.readyState,
      time: a.currentTime,
    }))
  })
}

async function playing(page: Page, name: string) {
  await expect(page.locator('#radio-name')).toHaveText(name)
  await expect(page.locator('#radio-panel')).toHaveAttribute('data-state', 'playing')
  await expect.poll(async () => (await audioState(page))[0]?.time).toBeGreaterThan(0)
  expect(await audioState(page)).toMatchObject([{ paused: false, src: true }])
}

test('실제 중심선의 경계와 방송국별 공개 채널을 대응한다', () => {
  const expected: [number, string, string][] = [
    [0, '인천', '경인방송 iFM'],
    [17105, '김포', 'OBS 라디오'],
    [20240, '서울', 'TBS FM'],
    [64580, '하남', 'OBS 라디오'],
    [154215, '원주', 'KBS 원주 1라디오'],
    [159290, '충주', 'MBC충북 표준FM'],
    [248230, '문경', 'KBS 안동 1라디오'],
    [331190, '구미', '대구MBC 표준FM'],
    [454485, '창녕', 'KBS 창원 1라디오'],
    [582295, '부산', 'KBS 부산 1라디오'],
  ]
  for (const [at, city, name] of expected) {
    const area = radioAreas[areaIndex(at)]
    expect(area.city).toBe(city)
    expect(tune('local', 'auto', area.market).name).toBe(name)
    if (at > 0) expect(radioAreas[areaIndex(at - 0.01)].market).not.toBe(area.market)
  }
  expect(radioAreas[areaIndex(603670.42)].city).toBe('부산')
  expect(tune('kbs', '22', 'chungju').name).toBe('KBS 청주 2라디오')
  expect(tune('mbc', 'sfm', 'busan').localLink?.name).toBe('부산MBC')
  expect(tune('sbs', 'power', 'busan').name).toBe('KNN 파워FM')
  const sources = new Set<string>()
  for (const area of radioAreas) {
    for (const id of stationIds) {
      for (const [code] of channels(id)) {
        const carrier = tune(id, code, area.market)
        expect(carrier.site.startsWith('https://')).toBeTruthy()
        if (carrier.source.type === 'hls') expect(carrier.source.url.startsWith('https://')).toBeTruthy()
        sources.add(sourceId(carrier))
      }
    }
  }
  expect(sources.size).toBe(40)
})

test('사용자 재생 전에 외부 요청 없이 로고를 표시하고 7개 방송사를 한 플레이어로 전환한다', async ({
  page,
}) => {
  const { hits, faults } = await setup(page)
  await page.keyboard.press('r')
  await expect(page.locator('#radio-city')).toHaveText('인천')
  await expect(page.locator('#radio-next')).toContainText('OBS 라디오')
  await expect(page.locator('[data-station] img:visible')).toHaveCount(7)
  expect(hits).toEqual([])
  expect(await audioState(page)).toEqual([])
  await page.keyboard.press('Space')
  await playing(page, '경인방송 iFM')
  for (const [id, name] of [
    ['kbs', 'KBS 1라디오'],
    ['mbc', 'MBC 표준FM'],
    ['sbs', 'SBS 파워FM'],
    ['ebs', 'EBS FM'],
    ['obs', 'OBS 라디오'],
    ['ifm', '경인방송 iFM'],
    ['tbs', 'TBS FM'],
  ]) {
    await page.locator('[data-station=' + id + ']').click()
    await playing(page, name)
    await expect(page.locator('iframe[title="MBC 채널 연결"]')).toHaveCount(0)
  }
  await page.locator('[data-channel=efm]').click()
  await playing(page, 'TBS eFM')
  const volume = page.locator('#radio-volume')
  await volume.fill('27')
  await page.click('#radio-mute')
  expect(await audioState(page)).toMatchObject([{ volume: 0.27, muted: true }])
  await page.keyboard.press('Escape')
  await expect(page.locator('#radio-panel')).toBeHidden()
  await expect(page.locator('#radio-now')).toHaveText('TBS eFM')
  await page.click('#radio-quick')
  await expect(page.locator('#radio-mini')).toBeHidden()
  expect(await audioState(page)).toMatchObject([{ paused: true, src: false }])
  const count = hits.length
  await page.reload()
  await ready(page)
  await page.click('#radio')
  await expect(page.locator('#radio-name')).toHaveText('TBS eFM')
  await expect(page.locator('#radio-panel')).toHaveAttribute('data-state', 'idle')
  await expect(page.locator('#radio-volume')).toHaveValue('27')
  await expect(page.locator('#radio-mute')).toHaveAttribute('aria-pressed', 'true')
  expect(hits.length).toBe(count)
  expect(faults).toEqual([])
})

test('주행, 구간 이동, 지역 고정과 같은 채널을 유지하는 구간을 처리한다', async ({ page }) => {
  const { hits, faults } = await setup(page, '&tour=154213')
  await page.click('#radio')
  await page.click('[data-station=kbs]')
  await playing(page, 'KBS 1라디오')
  await page.click('#radio-close')
  await page.click('#auto')
  await expect(page.locator('#radio-now')).toHaveText('KBS 원주 1라디오')
  await page.click('#auto')
  await page.click('#radio-now')
  await playing(page, 'KBS 원주 1라디오')
  await page.click('#radio-follow')
  await expect(page.locator('#radio-follow')).toHaveAttribute('aria-checked', 'false')
  const locked = hits.length
  await page.evaluate(() => window.trip.browse(205000))
  await expect(page.locator('#radio-city')).toHaveText('충주')
  await playing(page, 'KBS 원주 1라디오')
  expect(hits.length).toBe(locked)
  await page.click('#radio-follow')
  await playing(page, 'KBS 충주 1라디오')
  const serving = hits.length
  await page.evaluate(() => window.trip.browse(240000))
  await expect(page.locator('#radio-city')).toHaveText('괴산')
  expect(hits.length).toBe(serving)
  await page.click('[data-station=local]')
  await playing(page, 'MBC충북 표준FM')
  await page.evaluate(() => window.trip.browse(600000))
  await playing(page, 'KBS 부산 1라디오')
  await page.click('[data-station=mbc]')
  await playing(page, 'MBC 표준FM')
  await expect(page.locator('#radio-notice')).toContainText('부산MBC')
  await expect(page.locator('#radio-site')).toHaveAttribute('href', /miniwebapp\.imbc\.com/)
  await expect(page.locator('#radio-notice a')).toHaveAttribute('href', /busanmbc\.co\.kr/)
  await page.click('[data-station=ebs]')
  await playing(page, 'EBS FM')
  const national = hits.length
  await page.evaluate(() => window.trip.resume())
  await expect(page.locator('#radio-city')).toHaveText('인천')
  await playing(page, 'EBS FM')
  expect(hits.length).toBe(national)
  await page.click('#radio-play')
  expect(faults).toEqual([])
})

test('늦은 응답을 폐기하고 지역국 연결 실패 시 본사로 전환한 뒤 정지한다', async ({ page }) => {
  const { hits, faults } = await setup(page, '&tour=350000')
  await page.route(
    'https://cfpwwwapi.kbs.co.kr/**',
    (route) =>
      route.fulfill({
        json: { channel_item: [{ service_url: 'https://other.invalid/not-allowed.m3u8' }] },
        headers: { 'access-control-allow-origin': '*' },
      }),
    { times: 1 },
  )
  await page.click('#radio')
  await page.click('[data-station=kbs]')
  await playing(page, 'KBS 1라디오')
  await expect(page.locator('#radio-notice')).toContainText('KBS 대구 1라디오')
  expect(hits.every((h) => !h.includes('other.invalid'))).toBeTruthy()
  let release!: () => void
  const wait = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('https://sminiplay.imbc.com/**', async (route) => {
    await wait
    await route.fulfill({
      contentType: 'text/javascript',
      body: '__aacplay({"AACLiveURL":"https://test.imbc.com/stale.m3u8"});',
    })
  })
  await page.click('[data-station=mbc]')
  await page.click('[data-channel=chm]')
  await expect(page.locator('iframe[title="MBC 채널 연결"]')).toHaveCount(1)
  await page.click('[data-station=obs]')
  release()
  await playing(page, 'OBS 라디오')
  await expect(page.locator('iframe[title="MBC 채널 연결"]')).toHaveCount(0)
  expect(hits.every((h) => !h.includes('stale'))).toBeTruthy()
  await page.route('https://apis.sbs.co.kr/**', (route) => route.abort('failed'))
  await page.click('[data-station=sbs]')
  await expect(page.locator('#radio-state')).toHaveText('연결 실패')
  await expect(page.locator('#radio-site')).toHaveAttribute('href', /www\.sbs\.co\.kr/)
  await expect(page.locator('#radio-notice a')).toHaveAttribute('href', /www\.tbc\.co\.kr/)
  expect(await audioState(page)).toMatchObject([{ src: false }])
  expect(faults).toEqual([])
})

test('브라우저가 첫 재생을 막아도 사용자가 다시 재생하고 네트워크를 정지할 수 있다', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLMediaElement.prototype.play
    let first = true
    HTMLMediaElement.prototype.play = function () {
      if (first) {
        first = false
        return Promise.reject(new DOMException('User activation required', 'NotAllowedError'))
      }
      return original.call(this)
    }
  })
  const { hits, faults } = await setup(page)
  await page.click('#radio')
  await page.click('[data-station=kbs]')
  await expect(page.locator('#radio-panel')).toHaveAttribute('data-state', 'blocked')
  await expect(page.locator('#radio-notice')).toContainText('재생을 한 번 더')
  await page.click('#radio-play')
  await playing(page, 'KBS 1라디오')
  expect(hits.filter((x) => x.includes('channel_code'))).toHaveLength(1)
  await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide')))
  await expect(page.locator('#radio-panel')).toHaveAttribute('data-state', 'idle')
  expect(await audioState(page)).toMatchObject([{ paused: true, src: false }])
  expect(faults).toEqual([])
})

test.describe('모바일 라디오', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
  test('작은 화면과 가로 모드에서 방송을 바꾸고 주행 버튼을 계속 사용한다', async ({ page }) => {
    const { faults } = await setup(page)
    for (const [width, height] of [
      [320, 568],
      [361, 650],
      [390, 844],
      [460, 730],
      [494, 720],
      [495, 740],
      [844, 390],
    ]) {
      await page.setViewportSize({ width, height })
      const overlaps = await page.evaluate(() => {
        const items = ['#radio', '#book', '#settings', '#course', '#sun', '#map']
          .map((selector) => {
            const el = document.querySelector(selector)!
            const b = el.getBoundingClientRect()
            const top = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)
            return { selector, b, hidden: b.width === 0, covered: !el.contains(top) }
          })
          .filter((x) => !x.hidden)
        return items
          .filter(
            ({ b, covered }, i) =>
              covered ||
              b.left < 0 ||
              b.right > innerWidth ||
              items.some(
                ({ b: v }, j) =>
                  i !== j && v.left < b.right && v.right > b.left && v.top < b.bottom && v.bottom > b.top,
              ),
          )
          .map((x) => x.selector)
      })
      expect(overlaps, String(width)).toEqual([])
      await page.tap('#radio')
      await expect(page.locator('#radio-panel')).toBeVisible()
      expect(await page.locator('#radio-panel').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
      await page.tap('[data-station=kbs]')
      await page.tap('[data-channel="25"]')
      await playing(page, 'KBS 쿨FM')
      await page.tap('#radio-close')
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await page.tap('#walk')
    await expect(page.locator('#walk')).toHaveAttribute('aria-pressed', 'true')
    await page.tap('#radio-quick')
    await expect(page.locator('#radio-mini')).toBeHidden()
    await page.tap('#sun')
    await expect(page.locator('#lighting')).toBeVisible()
    await page.tap('#radio')
    await expect(page.locator('#lighting')).toBeHidden()
    await expect(page.locator('#radio-panel')).toBeVisible()
    expect(faults).toEqual([])
  })
})
