// Download the public CSV using the portal's own anonymous download action.
// An upstream replacement must not silently change the data in an existing tour.
import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

const name = 'stops-20261109.csv'
const expected = JSON.parse(await fs.readFile('tools/snapshot.json', 'utf8'))[name]
const dest = '.cache/' + name
const check = (bytes) => {
  if (!expected || createHash('sha256').update(bytes).digest('hex') !== expected)
    throw Error(
      'Expected MOLIT / TAGO 2026-11-09 in ' + dest + '. Review the release before changing the snapshot.',
    )
}
if (existsSync(dest)) {
  check(await fs.readFile(dest))
} else {
  await fs.mkdir('.cache', { recursive: true })
  const channel = process.env.PW_CHANNEL ?? (!existsSync(chromium.executablePath()) ? 'chrome' : undefined)
  const browser = await chromium.launch({ channel, headless: true })
  try {
    const page = await browser.newPage({ locale: 'ko-KR', acceptDownloads: true })
    await page.goto('https://www.data.go.kr/data/15067528/fileData.do', {
      waitUntil: 'domcontentloaded',
      timeout: 45000,
    })
    const [file] = await Promise.all([
      page.waitForEvent('download', { timeout: 40000 }),
      page.locator('.file-list .btn-wrap button:visible').filter({ hasText: '다운로드' }).first().click(),
    ])
    const bytes = await fs.readFile(await file.path())
    check(bytes)
    await fs.writeFile(dest, bytes)
  } finally {
    await browser.close()
  }
}
console.log('Checked', name)
