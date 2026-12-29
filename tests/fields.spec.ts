import { test, expect } from '@playwright/test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { FarmBlock, Covers, insideField } from '../src/fields'

test('팜맵의 68,336개 구역과 시설 좌표를 원본 집계와 대조한다', async () => {
  const { tiles, farms } = JSON.parse(await readFile('public/context.json', 'utf8'))
  const use = [0, 0, 0, 0],
    regions = new Set<number>()
  let area = 0,
    holes = 0,
    blocks = 0,
    total = 0,
    largest = 0,
    matched = 0,
    extra = 0
  for (const [i, j] of tiles) {
    const blob = gunzipSync(await readFile('public/land/' + i + '_' + j + '.bin'))
    const packet = JSON.parse(blob.toString('utf8', 129 * 129 * 4 + 513 * 513 * 2 + 257 * 257))
    for (const shell of packet[0]) {
      if (!shell[12]) continue
      assert([3, 6].includes(shell[3]) && !shell[9] && !shell[7] && !shell[4])
      assert(shell[12].length === 5)
      matched++
    }
    if (packet[14]) {
      const list = new Covers(i * 4096, j * 4096, packet[14])
      for (const [x, z, angle, dm, run] of list.inBox(-1e6, -1e6, 1e6, 1e6)) {
        assert(Math.floor(x / 32768) === i && Math.floor(z / 32768) === j)
        assert(dm >= 33 && run >= 108 && angle >= 0)
        extra++
      }
    }
    if (!packet[13]) continue
    for (const key of [5, 6, 7, 8, 12]) assert(Array.isArray(packet[key]))
    const size = Buffer.byteLength(packet[13], 'base64')
    total += size
    largest = Math.max(largest, size)
    blocks++
    const fields = new FarmBlock(i * 4096, j * 4096, packet[13])
    for (const f of fields.inBox(-1e6, -1e6, 1e6, 1e6)) {
      assert(f.kind >= 1 && f.kind <= 4 && f.area > 0 && f.angle >= 0 && f.angle <= Math.PI)
      assert(!insideField(f, f.x0 - 0.1, f.z1))
      for (const ring of f.rings)
        for (let k = 0; k < ring.length; k += 2) {
          assert(ring[k] >= f.x0 && ring[k] <= f.x1 && ring[k + 1] >= f.z0 && ring[k + 1] <= f.z1)
        }
      use[f.kind - 1]++
      holes += f.rings.length - 1
      area += f.area
      regions.add(f.source)
    }
  }
  expect(farms).toMatchObject({
    tiles: blocks,
    holes,
    bytes: total,
    largest,
    roofs: matched,
    extra,
    fields: 68336,
    parts: 68336,
    use,
    storedHa: Math.round(area / 100) / 100,
  })
  expect(use).toEqual([17597, 36418, 3124, 11197])
  expect([matched, extra]).toEqual([524, 20110])
  expect([...regions].sort()).toEqual([81, 83, 84, 88, 89, 90])
  expect(farms.areaError).toBeLessThan(0.15)
  expect(farms.maximum).toBeLessThan(0.3)
  expect(largest).toBeLessThan(96 * 1024)
})

test('검증 지도에서 농경지의 출처와 추정 하우스, 건물 윤곽을 구분한다', async ({ page }) => {
  for (const [m, x, z, label] of [
    [319829.129, -29.5, 42.3, '팜맵 2025 · 논'],
    [182088, -23.6, 40.4, '팜맵 2025 · 밭'],
    [253433, 71.5, -11.7, '팜맵 2025 · 과수 재배지'],
    [501985.129, -0.3, -17.7, '팜맵 2025 · 시설 재배지'],
    [551816.129, 36.2, 21, '하우스 배치 추정'],
    [551816.129, 32.3, 56.5, '아치 지붕 추정'],
  ] as const) {
    await page.goto('/accuracy.html?m=' + m + '&offline')
    await expect(page.locator('#metres')).toContainText('km')
    await page.click('#plus')
    if (Math.abs(z) < 33) await page.click('#plus')
    const map = page.locator('#inspectMap'),
      b = (await map.boundingBox())!
    const scale = Math.max(b.width, b.height) / (Math.abs(z) < 33 ? 204 : 412)
    await expect(async () => {
      await map.click({ position: { x: b.width / 2 + x * scale, y: b.height / 2 + z * scale } })
      await expect(page.locator('#building')).toContainText(label, { timeout: 500 })
    }).toPass({ timeout: 4000 })
  }
})

test('농경지 응답이 늦어도 한 번 누른 시설 재배지를 경로 이동으로 처리하지 않는다', async ({ page }) => {
  let unblock!: () => void
  const waiting = new Promise<void>((resolve) => {
    unblock = resolve
  })
  await page.route('**/land/*.bin', async (r) => {
    await waiting
    await r.continue()
  })
  try {
    await page.goto('/accuracy.html?m=501985.129&offline')
    const pos = page.locator('#metres')
    await expect(pos).toHaveText('501.985 km')
    await expect(page.locator('#loading')).toBeVisible()
    await page.click('#plus')
    await page.click('#plus')
    const map = page.locator('#inspectMap')
    const b = (await map.boundingBox())!
    const scale = Math.max(b.width, b.height) / 204
    await map.click({ position: { x: b.width / 2 - 0.3 * scale, y: b.height / 2 - 17.7 * scale } })
    unblock()
    await expect(page.locator('#loading')).toBeHidden()
    await expect(page.locator('#building')).toContainText('팜맵 2025 · 시설 재배지')
    await expect(pos).toHaveText('501.985 km')
  } finally {
    unblock()
  }
})
