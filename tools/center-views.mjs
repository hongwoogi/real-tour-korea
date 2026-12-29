import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Render the project's actual Three.js scenes, including the phone view
// fallback. No field photograph is requested, saved, or embedded in a card.
// Run on the dev server. Write only after every requested scene rendered.
const root = process.env.CENTER_OUTPUT ?? 'public/centers'
const port = process.env.PORT ?? 5173
const channel =
  process.env.PW_CHANNEL ??
  (existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe') ? 'chrome' : undefined)
const browser = await chromium.launch({ channel, args: ['--enable-webgl', '--ignore-gpu-blocklist'] })
const opt = process.argv.slice(2).map(Number)
const files = new Map()
let landmarks = 0
const lightAtLandmark = {
  1: 'day',
  2: 'day',
  3: 'dusk',
  4: 'afternoon',
  5: 'afternoon',
  6: 'day',
  7: 'morning',
  8: 'morning',
  9: 'afternoon',
  10: 'morning',
  11: 'afternoon',
  12: 'afternoon',
  13: 'day',
  14: 'afternoon',
  15: 'morning',
  16: 'day',
  17: 'morning',
  18: 'dusk',
  19: 'day',
  20: 'dusk',
  21: 'day',
  22: 'day',
  23: 'morning',
  24: 'morning',
  25: 'morning',
  26: 'golden',
}
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 680, height: 422 }, deviceScaleFactor: 1.6 })
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|shader error/i.test(m.text())) {
      errors.push(m.text().slice(0, 265))
    }
  })
  page.on('request', (r) => {
    if (r.url().includes('auth_center/')) errors.push('Unexpected photo request')
  })
  await page.addInitScript(() => {
    localStorage.setItem(
      'realtour.v1.options',
      JSON.stringify({ adaptive: false, high: true, ev: 0.084, wet: false }),
    )
  })
  const wait = async (n, mode) => {
    await page.waitForFunction(
      ([id, view]) => {
        const w = window.world,
          c = w?.centerFocus
        return (
          c?.stamp.stamp === id &&
          c.mode === view &&
          w.renderedCenter === c &&
          !c.missing &&
          document.querySelector('#loading')?.hidden &&
          document.querySelector('#lensLoading')?.hidden
        )
      },
      [n, mode],
      { timeout: 85000 },
    )
  }
  const setMode = async (n, mode) => {
    await page.locator('[data-frame="' + mode + '"]').evaluate((button) => button.click())
    await wait(n, mode)
  }
  for (const n of Array.from({ length: 26 }, (_, i) => i + 1)) {
    if (n === 1 || n === 4 || n === 5) {
      await page.goto('http://127.0.0.1:' + port + '/?inspect&offline&center=' + n, { timeout: 95000 })
      await page.addStyleTag({
        content: '#centerLens{opacity:0} #centerLens::backdrop{background:transparent}',
      })
    } else await page.locator('#nextSite').evaluate((button) => button.click())
    await wait(n, 'site')
    if (opt.length && !opt.includes(n)) continue
    const frames = ['site']
    if (await page.locator('[data-frame=landmark]').evaluate((button) => !button.hidden)) {
      frames.push('landmark')
      landmarks++
    }
    for (const mode of frames) {
      if (mode !== 'site') await setMode(n, mode)
      const light =
        mode === 'landmark'
          ? (lightAtLandmark[n] ?? 'day')
          : [3, 6, 9, 10, 12, 19, 23, 24, 26].includes(n)
            ? 'morning'
            : [2, 5, 11, 14, 16, 17, 22].includes(n)
              ? 'day'
              : [8, 20, 25].includes(n)
                ? 'golden'
                : 'afternoon'
      await page.evaluate(
        async ({ light, mode, n }) => {
          const w = window.world
          await w.lights.time(light)
          const c = w.centerFocus
          if (mode === 'site') {
            c.zoom = [1, 6, 15, 21, 26].includes(n) ? 1.051 : 0.941
          }
        },
        { light, n, mode },
      )
      await page.waitForTimeout(520)
      const bytes = await page.screenshot({ type: 'jpeg', quality: 84, scale: 'css' })
      if (bytes.length < 5700) throw Error('Empty frame for ' + n)
      files.set(mode + '-' + String(n).padStart(2, '0') + '.jpg', bytes)
      console.log(n, mode, light, bytes.length)
      if (mode !== 'site') await setMode(n, 'site')
    }
  }
  if (errors.length) throw new Error(errors.join('\n'))
  if (!opt.length && (landmarks !== 26 || files.size !== 26 + landmarks))
    throw new Error(`Expected 26 stops and ${landmarks} landmarks`)
  console.log(`Captured ${files.size} views, including ${landmarks} landmarks`)
  await mkdir(root, { recursive: true })
  for (const [name, data] of files) await writeFile(join(root, name), data)
} finally {
  await browser.close()
}
