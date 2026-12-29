// Use the portal's integrated national CSV (public download).
import { chromium } from '@playwright/test'
import { existsSync } from 'node:fs'
const file = '.cache/bicycle-roads-20261224.csv'
if (!existsSync(file)) {
  const channel = process.env.PW_CHANNEL ?? (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
  const browser = await chromium.launch({ channel })
  try {
    const p = await browser.newPage({ locale: 'ko-KR', acceptDownloads: true })
    await p.goto('https://www.data.go.kr/data/15100063/standard.do', { waitUntil: 'load', timeout: 60000 })
    const download = p.waitForEvent('download', { timeout: 45000 })
    await p.locator('#stdCsvDownloadBtn').evaluate((b) => b.click())
    await (await download).saveAs(file)
  } finally {
    await browser.close()
  }
}
