// Public SEMAS business address coordinates for the build-time join.
// The distribution contains no business names, IDs or unit numbers.
import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
if (existsSync('.cache/places.zip')) {
  console.log('Using .cache/places.zip')
  process.exit(0)
}
await fs.mkdir('.cache', { recursive: true })
const browser = await chromium.launch({
  channel: process.env.PW_CHANNEL ?? (!existsSync(chromium.executablePath()) ? 'chrome' : undefined),
  headless: true,
})
try {
  const page = await browser.newPage({ acceptDownloads: true, viewport: { width: 1440, height: 1000 } })
  page.setDefaultTimeout(16000)
  page.on('dialog', async (d) => {
    console.log('popup', d.message())
    await d.dismiss()
  })
  await page.goto('https://www.data.go.kr/data/15083033/fileData.do', { waitUntil: 'load', timeout: 45000 })
  const rows = page
    .locator('.file-list .btn-wrap button:visible,button.wide-btn:visible')
    .filter({ hasText: '다운로드' })
  await rows.first().waitFor()
  const file = page.waitForEvent('download', { timeout: 24000 })
  await rows.first().click()
  const locs = await file
  console.log(locs.suggestedFilename())
  await locs.saveAs('.cache/places.zip')
  console.log('CSV archive', (await fs.stat('.cache/places.zip')).size, 'bytes')
} finally {
  await browser.close()
}
