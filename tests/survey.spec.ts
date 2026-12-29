import { SurveyHeights } from '../src/survey-heights'
import type { CityCrossing } from '../src/atlas'
import type { CrossingWay } from '../src/route'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

test('서울 보정 격자의 압축·경계·출처와 횡단 방향을 원본별로 확인한다', async () => {
  const { tiles, counts, terrainSurvey, crosswalks } = JSON.parse(
    await readFile('public/context.json', 'utf8'),
  )
  const surveyEdges = new Map<string, Int8Array[]>()
  const controlPoints = new Set<number>()
  const crossingPins = new Map<string, CityCrossing>()
  let patches = 0,
    totalBytes = 0,
    largest = 0,
    nearPath = 0,
    markedOverlap = 0
  const along: CrossingWay[] = crosswalks.along
  const offset = 129 ** 2 * 4 + 513 ** 2 * 2 + 257 ** 2
  for (const [x, z] of tiles) {
    const payload = gunzipSync(await readFile('public/land/' + x + '_' + z + '.bin'))
    const fields = JSON.parse(payload.toString('utf8', offset))
    const heights = fields[11]
    for (const pin of (fields[12] ?? []) as CityCrossing[]) {
      const [px, pz, id, , , , , station, distance] = pin
      assert(!crossingPins.has(id) && Math.floor(px / 4096) === x && Math.floor(pz / 4096) === z)
      assert(station > 23000 && station < 66000 && distance >= 0 && distance <= 220)
      crossingPins.set(id, pin)
    }
    for (const [m] of fields[6])
      if (along.some((g) => m >= g.start - 0.1 && m <= g.end + 0.1)) markedOverlap++
    if (!heights) continue
    const survey = new SurveyHeights(x * 4096, z * 4096, heights)
    const [mask, block, rows] = heights
    if (mask) assert(Buffer.byteLength(mask, 'base64') === 8321)
    assert(rows.length % 5 === 0)
    for (const p of survey.points()) {
      assert(!controlPoints.has(p.id) && Number.isFinite(p.height) && p.height > -100 && p.height < 1000)
      controlPoints.add(p.id)
      if (p.source === 3) nearPath++
      // A spot height at the former Bongeun bridge is not a riverbank.
      if (p.id === 36648) assert(p.source === 1 && p.height > 22)
    }
    if (!block) continue
    patches++
    const bytes = Buffer.byteLength(block, 'base64')
    largest = Math.max(largest, bytes)
    totalBytes += bytes
    const boundary = (x: number, z: number, dx: number, dz: number) =>
      Int8Array.from({ length: 513 }, (_, i) => survey.offset(x + i * dx, z + i * dz))
    surveyEdges.set(x + '_' + z, [
      boundary(0, 0, 1, 0),
      boundary(0, 512, 1, 0),
      boundary(0, 0, 0, 1),
      boundary(512, 0, 0, 1),
    ])
    for (let a = 16; a < 512; a += 16)
      for (let b = 0; b <= 512; b++) {
        assert(Math.abs(survey.offset(a - 1e-6, b) - survey.offset(a, b)) < 0.001)
        assert(Math.abs(survey.offset(b, a - 1e-6) - survey.offset(b, a)) < 0.001)
      }
  }
  const empty = new Int8Array(513)
  for (const [x, z] of tiles) {
    const current = surveyEdges.get(x + '_' + z)
    const below = surveyEdges.get(x + '_' + (z + 1)),
      right = surveyEdges.get(x + 1 + '_' + z)
    if (current || below) assert.deepEqual(current?.[1] ?? empty, below?.[0] ?? empty)
    if (current || right) assert.deepEqual(current?.[3] ?? empty, right?.[2] ?? empty)
  }
  expect(controlPoints.size).toBe(terrainSurvey.inMap)
  expect(controlPoints.has(36648)).toBeTruthy()
  expect(nearPath).toBe(terrainSurvey.nearby)
  expect(terrainSurvey).toMatchObject({ gridBytes: totalBytes, peakBytes: largest, tiles: patches })
  expect(largest).toBeLessThan(80 * 1024)
  expect(terrainSurvey.validation.count).toBeGreaterThan(700)
  expect(terrainSurvey.validation.updated[0]).toBeLessThan(1.6)
  expect(terrainSurvey.validation.road.updated[0]).toBeLessThan(1.2)
  expect(crossingPins.size).toBe(202)
  expect(counts).toMatchObject({
    nearCrossings: crossingPins.size,
    cityCrossings: 21775,
    confirmedCrossings: 3,
    adjacentCrossings: 6,
    crossingOverlap: markedOverlap,
    crossingGroups: along.length,
    crossingWays: 27,
  })
  expect(along.length).toBe(22)
  expect(markedOverlap).toBe(9)
  const matched = new Set<string>()
  for (const group of along) {
    let last = group.start
    assert(group.paint.length > 0)
    for (const [a, b] of group.paint) {
      assert(a >= last && b > a && b <= group.end)
      last = b
    }
    for (const id of group.city) {
      const pin = crossingPins.get(id)!
      assert(
        pin &&
          pin[5] === Number(group.control === 'traffic_signals') &&
          pin[7] >= group.start &&
          pin[7] <= group.end &&
          pin[8] < 4,
      )
      matched.add(id)
    }
  }
  for (const group of crosswalks.across) {
    assert(group.ways.length === 2 && crossingPins.get(group.city)![8] < 3)
    matched.add(group.city)
  }
  expect(matched.size).toBe(3)
  expect(along.find((g) => g.start < 42844 && g.end > 42844)).toMatchObject({
    ways: [1494834732, 815547953],
    mode: 'cycle',
    control: 'traffic_signals',
  })
})
