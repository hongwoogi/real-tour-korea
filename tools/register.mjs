// Fetch the public monthly title register through the standard 건축HUB form.
// No credentials or other personal information. Select the web-development
// purpose for this game's browser renderer. Preserve an existing snapshot.
import { chromium } from '@playwright/test'
import fs from 'node:fs/promises'
import { existsSync } from 'node:fs'
if (existsSync('.cache/register.zip')) {
  console.log('Using .cache/register.zip')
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
  await page.goto('https://www.hub.go.kr/portal/opn/lps/idx-lgcpt-pvsn-srvc-list.do', {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  })
  await page.locator('#opnLgcptTaskSeCd').selectOption('03')
  await page.locator('#searchForm button').filter({ hasText: '검색' }).first().click()
  await page.waitForLoadState('load')
  await page.waitForTimeout(600)

  const item = page
    .locator('li')
    .filter({ has: page.locator('p.tit').filter({ hasText: /^표제부 / }) })
    .last()
  console.log((await item.innerText()).replace(/\s+/g, ' '))
  await item.getByText('설명', { exact: false }).last().click()
  await page.locator('#modalTbody tr').first().waitFor()
  const fields = await page.locator('#modalTbody tr td:first-child').allInnerTexts()
  if (
    !fields[42]?.includes('높이') ||
    !fields[32]?.includes('구조') ||
    !fields[35]?.includes('용도') ||
    !fields[39]?.includes('지붕') ||
    !fields[60]?.includes('사용승인')
  )
    throw Error('Check field order in register.py')
  await page
    .locator('#metaInfo button')
    .filter({ hasText: /^닫기$/ })
    .first()
    .click()
  await item.locator('button').filter({ hasText: '다운로드' }).click()
  await page.locator('#prpsCdPop').getByText('웹사이트개발').check()
  const saving = page.waitForEvent('download', { timeout: 120000 })
  await page.locator('#fnInsertLog').click()
  const file = await saving
  console.log('Downloading', file.suggestedFilename())
  await file.saveAs('.cache/register.zip')
  console.log('File size', (await fs.stat('.cache/register.zip')).size)
} finally {
  await browser.close()
}
