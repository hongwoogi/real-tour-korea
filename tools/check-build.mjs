// Run against actual hashed production chunks. The inspector is disabled
// in this build, so all checks use public UI or resource timing entries.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium, expect } from '@playwright/test'
import { preview } from 'vite'
import { silent, playlist } from '../tests/radio-silence.mjs'

const port = Number(process.env.PREVIEW_PORT || 4183)
const server = await preview({ preview: { host: '127.0.0.1', port, strictPort: true } })
// Match the main Playwright suite on Windows so that both checks exercise
// the same WebGL driver. PW_CHANNEL can select another browser explicitly.
const preferChrome =
  existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ||
  !existsSync(chromium.executablePath())
const channel = process.env.PW_CHANNEL || (preferChrome ? 'chrome' : undefined)
const baseURL = 'http://127.0.0.1:' + port
const errors = []
let browser
async function sizes(page, name) {
  const modules = await page.evaluate(() =>
    performance
      .getEntriesByType('resource')
      .filter((r) => /\/assets\/[^/]+-[\w-]{8}\.js$/.test(r.name))
      .map((r) => [new URL(r.name).pathname.split('/').at(-1).slice(0, -12), r.decodedBodySize]),
  )
  const total = modules.reduce((sum, [, bytes]) => sum + bytes, 0)
  assert(total > 0, name + ' • application JS not found')
  console.log(name, total, 'B', modules.map((m) => m[0]).join(', '))
  return modules.map((m) => m[0])
}
async function open(mobile = false) {
  const p = await browser.newPage({
    baseURL,
    ...(mobile
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1296, height: 782 } }),
  })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(baseURL)) errors.push(r.status() + ' ' + r.url())
  })
  p.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|shader error/i.test(m.text())) errors.push(m.text().slice(0, 260))
  })
  await p.addInitScript(() => performance.setResourceTimingBufferSize(1000))
  return p
}

try {
  browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
  for (const mobile of [false, true]) {
    const p = await open(mobile)
    await p.goto('/?offline')
    await p.waitForSelector('#loading[hidden]', { state: 'attached', timeout: 90000 })
    await expect(p.locator('#settings')).toBeVisible()
    await expect(p.locator('#book .total')).toHaveText('/ 26')
    await p.click('#book')
    await expect(p.locator('.stamp')).toHaveCount(26)
    await expect(p.locator('#waypoints b')).toHaveText(['팔당대교', '행촌교차로'])
    await p.click('#centerGuide summary')
    await expect(p.locator('#chooseCenter option')).toHaveCount(26)
    await p.selectOption('#chooseCenter', '22')
    await expect(p.locator('#centerOffset')).toContainText('138.7 m')
    await expect(p.locator('#centerPickup')).toContainText('약 152 m')
    await expect(p.locator('#registration')).toContainText('경상남도 창녕군')
    await p.click('#close')
    assert.equal(await p.evaluate(() => !!window.trip), false)
    const mods = await sizes(p, mobile ? 'compact' : 'desktop')
    assert.equal(mods.includes('high-effects'), !mobile)
    assert.equal(mods.includes('hls.light'), false)
    assert.equal(mods.includes('hall'), false)
    if (mobile) await p.tap('#hall')
    else await p.click('#hall')
    await expect(p.locator('#modal')).toHaveAttribute('aria-label', '명예의 전당')
    await expect(p.locator('#hallTotal')).toHaveText('0명')
    await expect(p.locator('#hallRegister')).toHaveCount(0)
    assert((await sizes(p, 'with hall')).includes('hall'))
    await p.click('#close')
    const bikeAudio = () =>
      p.evaluate(
        () =>
          performance.getEntriesByType('resource').filter((r) => /ride-foley-[\w-]+\.mp3/.test(r.name))
            .length,
      )
    const walkingAudio = () =>
      p.evaluate(
        () =>
          performance.getEntriesByType('resource').filter((r) => /footsteps-[\w-]+\.mp3/.test(r.name)).length,
      )
    assert.equal(await bikeAudio(), 0)
    assert.equal(await walkingAudio(), 0)
    await p.click('#settings')
    await expect(p.locator('#ride-level')).toHaveText('70%')
    await p.click('#ride-listen')
    await expect(p.locator('#ride-listen')).toHaveText('듣기 중지')
    await expect(p.locator('#speed')).toHaveText('0.0')
    await p.click('#ride-listen')
    assert.equal(await bikeAudio(), 1)
    await expect(p.locator('#quality')).toHaveAttribute('aria-pressed', String(!mobile))
    await p.click('#quality')
    await expect(p.locator('#quality')).toHaveAttribute('aria-pressed', String(mobile))
    if (mobile) assert((await sizes(p, 'upgraded')).includes('high-effects'))
    await p.keyboard.press('Escape')
    await p.click('#sun')
    await p.click('[data-weather=rain]')
    await expect(p.locator('#lighting')).not.toHaveAttribute('aria-busy', 'true')
    await expect(p.locator('#wet')).toBeDisabled()
    await p.click('[data-weather=snow]')
    await expect(p.locator('#wet')).toBeEnabled()
    await p.locator('#focus').press('End')
    await expect(p.locator('#focus-value')).toHaveText('150%')
    await p.click('#sun')
    await p.click('#auto')
    await p.waitForFunction(() => parseFloat(document.getElementById('speed').textContent) > 4)
    assert.equal(await bikeAudio(), 1)
    if (mobile) await p.tap('#brake')
    else await p.keyboard.press('s')
    await expect(p.locator('#speed')).toHaveText('0.0')
    await expect(p.locator('#brake')).toBeHidden()
    await p.click('#view')
    await p.locator('#views button').filter({ hasText: '3인칭' }).first().click()
    await expect(p.locator('#view')).toContainText('3인칭')
    const [photo] = await Promise.all([p.waitForEvent('download'), p.keyboard.press('p')])
    assert.equal(await photo.failure(), null)
    assert.match(photo.suggestedFilename(), /\.png$/)
    let manifests = 0
    await p.route(/^https:\/\//, async (route) => {
      const url = new URL(route.request().url())
      if (url.hostname === 'local.adguard.org')
        return route.fulfill({ contentType: 'application/javascript', body: '' })
      if (url.hostname !== 'stream.ifm.kr') return route.abort()
      const index = url.pathname.endsWith('.m3u8')
      if (index) manifests++
      await route.fulfill({
        headers: { 'access-control-allow-origin': '*' },
        contentType: index ? 'application/vnd.apple.mpegurl' : 'audio/aac',
        body: index ? playlist : silent,
      })
    })
    await p.click('#radio')
    await expect(p.locator('[data-station] img:visible')).toHaveCount(7)
    await expect(p.locator('#radio-name')).toHaveText('경인방송 iFM')
    assert.equal(manifests, 0)
    assert(
      !(await p.evaluate(() =>
        performance.getEntriesByType('resource').some((e) => e.name.includes('hls.light')),
      )),
    )
    await p.click('#radio-play')
    await expect(p.locator('#radio-panel')).toHaveAttribute('data-state', 'playing')
    assert.equal(manifests, 1)
    assert((await sizes(p, 'with radio')).includes('hls.light'))
    await p.click('#radio-close')
    await p.click('#radio-quick')
    await expect(p.locator('#radio-mini')).toBeHidden()
    await p.click('#walk')
    await p.click('#settings')
    await expect(p.locator('.ride-sound p')).toContainText('발걸음')
    assert.equal(await walkingAudio(), 0)
    await p.click('#ride-listen')
    await expect(p.locator('#ride-listen')).toHaveText('듣기 중지')
    await expect(p.locator('#speed')).toHaveText('0.0')
    await p.click('#close')
    const press = (selector) => mobile ? p.tap(selector) : p.click(selector)
    await press('#booster')
    await expect(p.locator('#boostNotice')).toContainText('스탬프')
    await press('[data-boost="3"]')
    await expect(p.locator('#booster')).toHaveText('8배')
    const collected = await p.locator('#count').innerText()
    await p.click('#auto')
    await p.waitForFunction(() => parseFloat(document.getElementById('speed').textContent) > 30)
    await expect(p.locator('#toast.stamp-note')).toContainText('스탬프 미획득')
    await expect(p.locator('#count')).toHaveText(collected)
    await press('#boostOff')
    await expect(p.locator('#auto')).toHaveAttribute('aria-pressed', 'true')
    await p.waitForFunction(() => {
      const kph = parseFloat(document.getElementById('speed').textContent)
      return kph > 4 && kph < 8
    })
    await p.click('#auto')
    assert.equal(await walkingAudio(), 1)
    assert.equal(await bikeAudio(), 1)
    const home = await p.evaluate(() => JSON.parse(localStorage.getItem('realtour.v1.full')))
    assert.equal(home.stamps[0], null)
    await press('#book')
    await expect(p.locator('#revisitNext')).toContainText('아라서해갑문')
    await press('#revisitNext')
    await expect(p.locator('#leave')).toHaveText('재방문 종료')
    await press('#auto')
    await expect(p.locator('#modal h2')).toHaveText('스탬프 획득', { timeout: 20000 })
    await press('#final')
    await expect(p.locator('#leave')).toBeHidden()
    await expect(p.locator('#count')).toHaveText('1')
    const restored = await p.evaluate(() => JSON.parse(localStorage.getItem('realtour.v1.full')))
    assert(restored.stamps[0])
    assert.deepEqual({ ...restored, stamps: home.stamps }, home)
    await press('#course')
    await press('[data-direction="reverse"]')
    await expect(p.locator('#course .cities')).toContainText('부산 을숙도')
    await expect(p.locator('#count')).toHaveText('0')
    await expect(p.locator('#target')).toContainText('낙동강하굿둑', { timeout: 15000 })
    await press('#auto')
    await expect(p.locator('#toast')).toContainText('낙동강하굿둑 스탬프 획득', { timeout: 15000 })
    await press('#auto')
    await press('#book')
    await expect(p.locator('.stamp.got')).toHaveText(/낙동강하굿둑/)
    await press('#close')
    await press('#settings')
    await press('[data-direction="forward"]')
    await press('#book')
    await expect(p.locator('.stamp.got')).toHaveText(/아라서해갑문/)
    await expect(p.locator('#revisitNext')).toHaveCount(0)
    await p.close()
  }
  const map = await open()
  await map.goto('/accuracy.html?legs=21&offline')
  await expect(map.locator('#ready')).toBeVisible()
  await expect(map.locator('#total')).toContainText('603.67')
  await expect(map.locator('#legBars .built b')).toHaveText('26.558 km')
  assert(
    !(await sizes(map, 'accuracy')).some((m) =>
      ['webgl', 'formats', 'high-effects', 'three-core'].includes(m),
    ),
  )
  await map.goto('/accuracy.html?directory&offline')
  await expect(map.locator('#booths tr')).toHaveCount(26)
  await expect(map.locator('#kwater')).toContainText('유인 6곳, 무인 20곳')
  await expect(map.locator('#accessRoads tr')).toHaveCount(2)
  const csv = await map.request.get('/stamps.csv')
  assert(csv.ok())
  assert.equal((await csv.text()).trim().split(/\r?\n/).length, 27)
  await map.goto('/stamps.html')
  await expect(map.locator('article')).toHaveCount(26)
  await expect(map.locator('#stop-04')).toContainText('자양동 145-4')
  await expect(map.locator('#stop-04 .options a')).toHaveAttribute(
    'href',
    './accuracy.html?directory&ttukseom',
  )
  await expect(map.locator('#stop-16 image')).toHaveAttribute('href', './stamps/stamp_img24.png')
  await expect(map.locator('#stop-17 image')).toHaveAttribute('href', './stamps/stamp_img25.png')
  await expect(map.locator('#stop-26 h3 a')).toHaveAttribute('href', './?passport=26')
  const directory = await map.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name))
  assert.equal(directory.filter((n) => n.endsWith('.png')).length, 26)
  assert(!directory.some((n) => /\.(js|wasm|json|glb|bin)$/.test(n)))
  assert(!directory.some((n) => n.includes('/centers/')), 'Only load 3D previews on request')
  await map.click('a[href="#scenes"]')
  await expect(map.locator('.vistas a')).toHaveCount(26)
  await expect(map.locator('.sitePreview')).toHaveCount(26)
  for (const [type, selector] of [
    ['site', '.sitePreview'],
    ['landmark', '.vistas a'],
  ]) {
    const shots = await map.locator(selector).evaluateAll(async (links) =>
      Promise.all(
        links.map(async (a) => {
          const image = a.querySelector('img')
          image.loading = 'eager'
          await image.decode()
          return [a.getAttribute('href'), image.getAttribute('src'), image.naturalWidth, image.naturalHeight]
        }),
      ),
    )
    assert.deepEqual(
      shots,
      Array.from({ length: 26 }, (_, i) => [
        './?center=' + (i + 1) + (type === 'site' ? '' : '&angle=landmark'),
        './centers/' + type + '-' + String(i + 1).padStart(2, '0') + '.jpg',
        680,
        422,
      ]),
    )
  }
  for (const width of [320, 390, 752, 1024]) {
    await map.setViewportSize({ width, height: 840 })
    assert(await map.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  }
  await map.goto('/sources.html')
  await expect(map.locator('h1')).toBeVisible()
  await sizes(map, 'sources')
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  await new Promise((resolve) => server.httpServer.close(resolve))
}
