import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { Vector3 } from 'three'
import type { Tile, WireInfo } from '../src/atlas'
import type { Batch } from '../src/geometry'
import type { Ground } from '../src/terrain'
import { PowerLines } from '../src/power'
import assert from 'node:assert/strict'

test('경계에서 나뉜 송전선을 한 번만 그리고 철탑과 전선을 같은 좌표에 고정한다', async () => {
  const { tiles, counts } = JSON.parse(await readFile('public/context.json', 'utf8'))
  const offset = 129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2
  const data: Pick<Tile, 'boundaries' | 'features'>[] = []
  const lines = new Map<string, WireInfo>()
  for (const [x, z] of tiles) {
    const bytes = gunzipSync(await readFile('public/land/' + x + '_' + z + '.bin'))
    const [, , , features, boundaries] = JSON.parse(bytes.toString('utf8', offset))
    const sample: Pick<Tile, 'boundaries' | 'features'> = {
      features: features.filter(([k]: [string]) => k === 'tower'),
      boundaries: boundaries.filter(([, k]: [unknown, string]) => k === 'wire'),
    }
    data.push(sample)
    for (const [line, , info] of sample.boundaries) {
      assert(info && info[0] > 0 && [0, 154, 345, 765].includes(info[1]))
      assert([0, 3, 6, 9, 12].includes(info[2]) && info[3].length === line.length / 2)
      const key = line.join(',')
      if (lines.has(key)) assert.deepEqual(info, lines.get(key))
      lines.set(key, info)
    }
  }
  const grid = new PowerLines(data)
  expect([counts.routeTowers, counts.linkedTowers, counts.extraTowers]).toEqual([153, 151, 67])
  expect([counts.wireRuns, counts.wireSections, counts.wireVoltage, counts.wireTagged]).toEqual([
    45, 188, 42, 41,
  ])
  expect(grid.size).toBe(counts.wireSections)
  expect(new PowerLines([...data, ...data]).size).toBe(grid.size)
  expect(lines.size).toBe(counts.wireRuns)
  const supports = data.flatMap((t) => t.features)
  expect(supports.length).toBe(counts.routeTowers + counts.extraTowers)
  let linked = 0
  for (const [, x, z] of supports) {
    const p = grid.support(x, z)
    if (!p) continue
    linked++
    const yaw = grid.orientation(x, z)
    assert(p.x === x && p.z === z && p.kind === 0)
    assert(Math.abs(p.tx * Math.cos(yaw) - p.tz * Math.sin(yaw)) < 1e-7)
    assert(Math.abs(Math.hypot(p.tx, p.tz) - 1) < 1e-7)
  }
  expect(linked).toBe(counts.linkedTowers + counts.extraTowers)
  const terminals = Array.from(grid.terminals())
  expect([1, 2, 3].map((mode) => terminals.filter((t) => t.kind === mode).length)).toEqual([1, 1, 7])
})

test('전압과 가닥 수를 기록한 송전선의 세부 묘사와 거리별 간략화', () => {
  for (const cables of [3, 6, 9, 12]) {
    const render = (distance: number) => {
      const lines = new PowerLines([
        {
          features: [
            ['tower', 0.1, -0.1],
            ['tower', 120, 0.1],
          ],
          boundaries: [[[0, 0, 240, 0], 'wire', [131, 345, cables, [0, 0]]]],
        },
      ])
      const segments: Vector3[][] = []
      const batch = {
        root: { position: new Vector3(0, 0, distance) },
        bar(_: unknown, x: Vector3, y: Vector3, r: number, square: boolean, gloss: boolean, cast: boolean) {
          assert(!cast && r > 0 && x.distanceTo(y) > 0 && y.y >= 28)
          segments.push([x, y])
        },
      } as unknown as Batch
      const terrain = { near: () => ({ distance: 1000 }), onMesh: () => 0 } as unknown as Ground
      for (const _ of lines.draw(batch, terrain, true)) {
      }
      return segments.filter(([a]) => Math.abs(a.x - 0.1) < 0.1).length
    }
    expect(render(0)).toBe(cables)
    expect(render(500)).toBe(Math.min(2, cables / 3))
    expect(render(800)).toBe(0)
  }
})

test('지도에서 송전탑과 발전소의 연결점, 확인되지 않은 지지대를 구별한다', async ({ page }) => {
  const canvas = page.locator('#inspectMap')
  const select = async (m: number, dx: number, dz: number, zoom: number) => {
    await page.goto('/accuracy.html?m=' + m + '&offline')
    await expect(page.locator('#ready')).toBeVisible()
    await expect(page.locator('#loading')).toBeHidden()
    for (let i = 0; i < zoom; i++) await page.click('#plus')
    const b = (await canvas.boundingBox())!,
      factor = Math.max(b.width, b.height) / [860, 412, 204][zoom]
    await canvas.click({ position: { x: b.width / 2 + dx * factor, y: b.height / 2 + dz * factor } })
  }
  await select(74685, -6.58, 11.72, 2)
  await expect(page.locator('#building')).toContainText('송전탑 · OSM 송전선')
  await select(78735, 2.29, 40.66, 1)
  await expect(page.locator('#building')).toContainText(
    '발전소 연결점 · OSM 송전선 1047299729 · 154 kV · 전선 6가닥',
  )
  await select(361060, 149.46, -184.6, 0)
  await expect(page.locator('#building')).toContainText('지지대 유무 미확인')
})
