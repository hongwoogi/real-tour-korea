// Run alongside npm run dev. The thumbnails and the desktop examples come
// from the live 3D application, so they can be rebuilt after a lighting change.
import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import sharp from 'sharp'

const port = Number(process.env.PORT ?? 5173)
const base = 'http://127.0.0.1:' + port + '/?inspect&offline'
const channel =
  process.env.PW_CHANNEL ||
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') || !existsSync(chromium.executablePath())
    ? 'chrome'
    : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
const thumbs = new Map()
const errors = []
async function showRadio(p, filename, touch = false) {
  if (touch) await p.tap('#radio')
  else await p.click('#radio')
  await p.waitForFunction(() => document.querySelectorAll('[data-station] img:not([hidden])').length === 7)
  await p.screenshot({ path: 'docs/' + filename + '.jpg', type: 'jpeg', quality: 96 })
  await p.click('#radio-close')
}
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 964 } })
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.goto(base)
  await page.waitForFunction(() => window.world?.lights && document.querySelector('#loading').hidden, null, {
    timeout: 60000,
  })
  await page.waitForTimeout(280)
  await fs.mkdir('docs', { recursive: true })
  await fs.mkdir('public/views', { recursive: true })
  const jpg = async (file) => page.screenshot({ path: 'docs/' + file + '.jpg', type: 'jpeg', quality: 96 })
  await jpg('desktop')
  await showRadio(page, 'radio')
  await page.evaluate(() => document.body.classList.add('clean'))
  const spots = await page.evaluate(async () => (await import('/src/scenic.ts')).scenic)
  const names = process.argv.slice(2)
  if (names.some((id) => !spots.some((s) => s.id === id))) throw Error('Unknown view ID')
  for (const spot of spots) {
    if (names.length && !names.includes(spot.id)) continue
    await page.evaluate(async (s) => {
      const { world: w, trip } = window
      trip.browse(s.metres)
      w.pavement.enabled = s.rain
      w.setView(s.view)
      w.look(s.pan, s.tilt)
      await w.lights.time(s.sun)
    }, spot)
    await page.waitForFunction((m) => Math.abs(window.world.prev - m) < 0.1, spot.metres)
    if (spot.view)
      await page.waitForFunction(
        () => {
          const w = window.world
          let upgraded = false
          w.rider.bike.traverse((obj) => {
            if (obj.material?.name === 'road-bicycle_body0') upgraded = true
          })
          return upgraded || !w.quality
        },
        null,
        { timeout: 15000 },
      )
    await page.waitForTimeout(460)
    const bytes = await jpg(spot.id)
    thumbs.set(spot.id, await sharp(bytes).resize(512).webp({ quality: 89 }).toBuffer())
    console.log(spot.id)
  }
  if (!names.length) {
    // Keep pose, optical zoom and position constant for the sky comparison.
    await page.evaluate(async () => {
      const { world: w, trip: t } = window
      t.browse(4484)
      w.setView(1)
      w.look(0.59, -0.07)
      w.zoom = 0.91
      w.pavement.enabled = false
      w.lights.intensity(0.81)
      await w.lights.time('afternoon', 'fair')
    })
    await page.waitForFunction(() => Math.abs(window.world.prev - 4484) < 0.1)
    await page.waitForTimeout(1000)
    await jpg('rider')
    await page.evaluate(() => window.trip.mode(false, false))
    await page.waitForFunction(
      () => window.world.rider.walker.getObjectByProperty('isSkinnedMesh', true).visible === false,
    )
    await page.waitForTimeout(610)
    await jpg('walker')
    await page.evaluate(() => {
      window.trip.mode(true, false)
      window.world.setView(0)
      window.world.zoom = 0
      window.world.look(-0.11, -0.034)
    })
    for (const condition of ['fair', 'cloudy', 'rain', 'mist', 'snow']) {
      await page.evaluate(async (c) => {
        const w = window.world
        await w.lights.time('afternoon', c)
        w.pavement.enabled = c === 'rain'
      }, condition)
      await page.waitForTimeout(680)
      await jpg('weather-' + condition)
    }
  }
  // Vite reloads on public file changes. Write the complete set only after capture.
  await page.close()
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  })
  phone.on('pageerror', (e) => errors.push(e.message))
  await phone.goto(base)
  await phone.waitForFunction(
    () => window.world?.scenery && document.querySelector('#loading').hidden,
    null,
    { timeout: 60000 },
  )
  await phone.waitForTimeout(350)
  await phone.screenshot({ path: 'docs/mobile.jpg', type: 'jpeg', quality: 95 })
  await showRadio(phone, 'radio-mobile', true)
  await phone.close()
  const chart = await browser.newPage({ viewport: { width: 1340, height: 960 } })
  await chart.goto('http://127.0.0.1:' + port + '/accuracy.html?m=51015&offline')
  await chart.waitForSelector('#ready')
  await chart.waitForSelector('#loading', { state: 'hidden' })
  await chart.evaluate(() => document.fonts.ready)
  await chart.screenshot({ path: 'docs/accuracy.jpg', type: 'jpeg', quality: 95, fullPage: true })
  await chart.close()
  if (errors.length) throw new Error(errors.join('\n'))
  for (const [id, bytes] of thumbs) await fs.writeFile('public/views/' + id + '.webp', bytes)
} finally {
  await browser.close()
}
