import { test, expect } from '@playwright/test'
import { gunzipSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import {
  atPaldang,
  damWay,
  crestStart,
  dx,
  dz,
  gateStart,
  gateEnd,
  damGates,
  gatePitch,
  gateHeight,
  gateWidth,
} from '../src/paldang-levels'
import type { Bridge, Relief } from '../src/atlas'

test('팔당댐 15개 수문 양쪽의 수면과 공도교 높이를 따로 검증한다', async () => {
  const bytes = gunzipSync(await readFile('public/land/14_0.bin'))
  const [, crossings] = JSON.parse(bytes.toString('utf8', 129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2))
  const bridge: Bridge = crossings.find((b: Bridge) => b[5] === damWay)
  expect(bridge[0]).toEqual([59554, 3975, 59818, 3546])
  expect(Math.min(...bridge[2]) * 0.1).toBeGreaterThan(27.5)
  expect([damGates, gateWidth, gateHeight]).toEqual([15, 20, 16.75])
  expect(gatePitch).toBeGreaterThan(gateWidth)
  expect(gateEnd).toBeLessThan(469)
  const sample = (along: number, down: number) => {
    const q = { bed: 23, level: 12, bank: 8, cover: 1 } as Relief
    atPaldang(crestStart[0] + along * dx + down * dz, crestStart[1] + along * dz - down * dx, q)
    return q
  }
  for (let i = 0; i < damGates; i++) {
    const s = gateStart + (i + 0.5) * gatePitch
    const a = sample(s, -30),
      b = sample(s, 30)
    expect(a.bank).toBeLessThan(0)
    expect(b.bank).toBeLessThan(0)
    expect(a.level).toBeCloseTo(25, 3)
    expect(a.level - b.level).toBeCloseTo(19, 3)
    expect(sample(s, 0).bank).toBeGreaterThan(0)
    expect(sample(s, 375)).toEqual({ bed: 23, level: 12, bank: 8, cover: 1 })
  }
})
