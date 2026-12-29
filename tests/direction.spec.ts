import { expect, test, type Page } from '@playwright/test'
import type { Trip } from '../src/trip'
import type { World } from '../src/world'

declare global {
  interface Window {
    trip: Trip
    world: World
  }
}

async function open(page: Page, extra = '') {
  await page.goto('/?offline&inspect' + extra)
  await ready(page)
}
async function ready(page: Page) {
  await page.waitForFunction(() => window.trip && document.querySelector<HTMLElement>('#loading')?.hidden)
  await expect(page.locator('#loadingTile')).toBeHidden()
}

test('본선 양방향에서 부스터로 놓친 한 곳만 다시 지나고 본래 기록과 이후 날짜를 보존한다', async ({
  page,
}) => {
  await open(page)
  const results = await page.evaluate(() => {
    const t = window.trip
    t.toggleLength()
    return [false, true].map((reverse) => {
      t.setDirection(reverse)
      const advance = (index: number) => {
        t.mode(true, true)
        for (let j = 0; j < 3000 && t.count < index; j++) t.tick(0.125)
        t.pause()
      }
      const first = t.next!.stamp
      advance(1)
      const target = t.next!
      t.setBoost(3)
      advance(2)
      t.setBoost(0)
      advance(4)
      const before = [t.position, t.elapsed, t.travelled, t.got(0), t.got(2), t.got(3), t.next?.stamp]
      if (t.revisit(t.stops[0]) || t.revisit(t.next!)) throw Error('Unexpected eligibility')
      if (!t.revisit(target) || t.boost || t.next !== target || t.browsing)
        throw Error('Cannot start a revisit')
      t.setBoost(1)
      advance(2)
      t.resume()
      if (t.earned !== 3 || !t.missed(target)) throw Error('Boost gave a second-chance stamp')
      if (!t.revisit(target)) throw Error('No second chance')
      advance(2)
      if (!t.done || t.auto || t.position !== target.at) throw Error('Did not stop at target')
      t.resume()
      const after = [t.position, t.elapsed, t.travelled, t.got(0), t.got(2), t.got(3), t.next?.stamp]
      return [
        first,
        target.stamp,
        JSON.stringify(before) === JSON.stringify(after),
        t.count,
        t.earned,
        !!t.dateFor(target),
        t.revisit(target),
      ]
    })
  })
  expect(results).toEqual([
    [1, 2, true, 4, 4, true, false],
    [26, 25, true, 4, 4, true, false],
  ])
})

test('부산 출발과 인천 출발은 위치, 도장, 요약 여행과 새로고침 기록이 독립적이다', async ({ page }) => {
  await open(page)
  await page.keyboard.press('Space')
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#auto')
  const recorded = await page.evaluate(() => [window.trip.position, window.trip.got(0)])
  await page.click('#course')
  await page.click('[data-direction="reverse"]')
  await expect(page.locator('#course .cities')).toContainText('부산 을숙도')
  await expect(page.locator('#count')).toHaveText('0')
  await expect(page.locator('#km')).toHaveText('0.00')
  expect(
    await page.evaluate(() => [
      window.trip.direction,
      window.trip.next?.stamp,
      window.trip.count,
      window.trip.position === window.trip.departure,
    ]),
  ).toEqual([-1, 26, 0, true])
  await page.click('#auto')
  await expect(page.locator('#toast')).toContainText('낙동강하굿둑 스탬프 획득')
  await page.click('#auto')
  await page.click('#book')
  await expect(page.locator('.stamp.got')).toHaveCount(1)
  await expect(page.locator('.stamp.got')).toContainText('낙동강하굿둑')
  await expect(page.locator('.bookHeading')).toContainText('부산 을숙도 → 인천 아라뱃길')
  await page.click('#close')
  const south = await page.evaluate(() => [window.trip.position, window.trip.got(0)])
  await page.reload()
  await ready(page)
  expect(await page.evaluate(() => [window.trip.position, window.trip.got(0)])).toEqual(south)
  await page.click('#settings')
  await page.click('[data-direction="forward"]')
  expect(await page.evaluate(() => [window.trip.position, window.trip.got(0)])).toEqual(recorded)
})

test('여러 곳을 놓친 옛 수첩에서 한 곳만 골라 재방문하고 취소·새로고침·재시도해도 원본이 보존된다', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('realtour.v1.full')) {
      const date = '2026-07-14T00:01:02.000Z'
      localStorage.setItem(
        'realtour.v1.full',
        JSON.stringify({
          routeVersion: 8,
          position: 41123,
          elapsed: 801,
          travelled: 41123,
          stamps: [null, null, date],
          previousWaypoints: { '옛 기록': date },
        }),
      )
    }
  })
  await open(page)
  const snapshot = () => page.evaluate(() => JSON.parse(localStorage.getItem('realtour.v1.full')!))
  const before = await snapshot()
  await page.click('#book')
  await expect(page.locator('#revisitNext')).toContainText('놓친 도장 2개')
  await expect(page.locator('.stamp.missed')).toHaveCount(2)
  await page.locator('.stamp.missed').last().click()
  await expect(page.locator('#leave')).toContainText('재방문 종료')
  expect(
    await page.evaluate(() => [
      window.trip.revisiting,
      window.trip.next?.stamp,
      window.trip.count,
      window.trip.boost,
    ]),
  ).toEqual([true, 2, 1, 0])
  await page.keyboard.press('Space')
  await page.waitForFunction(() => window.trip.travelled > 1)
  await page.reload()
  await ready(page)
  expect(await snapshot()).toEqual(before)
  expect(await page.evaluate(() => [window.trip.revisiting, window.trip.position])).toEqual([false, 41123])
  await page.click('#book')
  await page.click('#patternView')
  await page.locator('.stamp.missed').last().click()
  await expect(page.locator('#chooseCenter')).toHaveValue('1')
  await expect(page.locator('#visitCenter')).toContainText('다시 받기')
  await page.click('#visitCenter')
  await page.keyboard.press('Escape')
  await expect(page.locator('#leave')).toBeHidden()
  expect(await snapshot()).toEqual(before)
  await page.click('#book')
  await page.locator('.stamp.missed').last().click()
  await page.keyboard.press('3')
  await page.click('#auto')
  await expect(page.locator('#modal #toast')).toContainText('아라한강갑문 · 스탬프 미획득')
  expect(await snapshot()).toEqual(before)
  await page.click('#retryRide')
  await expect(page.locator('#booster')).toHaveText('부스터')
  await page.click('#auto')
  await page.evaluate(() => {
    const t = window.trip
    for (let i = 0; i < 400 && t.next && t.next.at - t.position > 4; i++) t.tick(0.125)
  })
  await expect(page.locator('#modal h2')).toHaveText('스탬프 획득')
  await expect(page.locator('.revisitAward')).toContainText('아라한강갑문')
  await page.click('#revisitBook')
  await expect(page.locator('.stamp.missed')).toHaveCount(1)
  await expect(page.locator('.stamp.got')).toHaveCount(2)
  const after = await snapshot()
  expect(after.stamps[1]).toMatch(/^\d{4}-\d\d-\d\dT/)
  expect(after).toEqual({ ...before, stamps: [null, after.stamps[1], before.stamps[2]] })
  await page.click('#close')
  await page.reload()
  await ready(page)
  expect(await page.evaluate(() => [window.trip.count, window.trip.earned, window.trip.position])).toEqual([
    3, 2, 41123,
  ])
})

test('부산 출발 요약 여행의 마지막 인증센터를 놓친 뒤 다시 방문하면 아라서해갑문에서 완주한다', async ({
  page,
}) => {
  await open(page, '&reverse=1')
  await page.click('#course')
  await expect(page.locator('.jump').first()).toHaveClass(/active/)
  await expect(page.locator('#modal')).toContainText('낙동강하굿둑까지 5 m')
  await page.click('#style')
  await page.click('#change')
  const leg = await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    const visited: number[] = []
    let jumps = 0
    for (let k = 0; k < 6500 && t.position > t.arrival + 13; k++) {
      if (t.grade !== -t.route.grade(t.position)) throw Error('grade')
      const { skipped, reached } = t.tick(0.125)
      if (skipped) jumps++
      if (reached) visited.push(t.stops[t.count - 1].stamp)
    }
    t.pause()
    return { visited, jumps }
  })
  expect(leg).toEqual({
    jumps: 24,
    visited: Array.from({ length: 25 }, (_, i) => 26 - i).filter((n) => n !== 4),
  })
  await page.keyboard.press('1')
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('아라서해갑문에 도착했어요')
  await expect(page.locator('#modal #toast')).toContainText('아라서해갑문 · 스탬프 미획득')
  await expect(page.locator('#km')).toHaveText('633.00')
  await expect(page.locator('#progress')).toHaveAttribute('style', /100%/)
  await page.click('#final')
  await expect(page.locator('.stamp.got')).toHaveCount(24)
  await expect(page.locator('.stamp').last()).toHaveClass(/missed/)
  await page.click('#revisitNext')
  await expect(page.locator('#short')).toBeHidden()
  await page.keyboard.press('Space')
  await page.evaluate(() => {
    const t = window.trip
    for (let i = 0; i < 400 && t.position > t.arrival + 5; i++) t.tick(0.125)
  })
  await expect(page.locator('#modal h2')).toHaveText('요약 여행 완주')
  await expect(page.locator('.revisitAward')).toContainText('종주 인증 25 / 25')
  await page.keyboard.press('Escape')
  await expect(page.locator('#leave')).toBeHidden()
  await page.reload()
  await ready(page)
  expect(
    await page.evaluate(() => [
      window.trip.done,
      window.trip.earned,
      window.trip.position,
      window.trip.storageName,
    ]),
  ).toEqual([true, 25, 10.91, 'summary.reverse'])
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('요약 여행 완주')
  await page.click('#final')
  await expect(page.locator('#revisitNext')).toHaveCount(0)
  await expect(page.locator('.stamp.got')).toHaveCount(25)
  await page.click('#close')
  await page.click('#settings')
  await page.click('#style')
  await page.click('#change')
  expect(
    await page.evaluate(() => [window.trip.count, window.trip.next?.stamp, window.trip.storageName]),
  ).toEqual([0, 26, 'full.reverse'])
})

test('역방향 북단 도장을 수첩에서 재도전하고 본선과 반대 방향의 기록을 보존한다', async ({ page }) => {
  await open(page, '&reverse=1')
  await page.click('#auto')
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#auto')
  const main = await page.evaluate(() => localStorage.getItem('realtour.v1.full.reverse'))
  const cross = async (boost: boolean) => {
    await ready(page)
    expect(
      await page.evaluate(() => {
        const t = window.trip
        return [t.direction, t.next?.stamp, t.position - t.arrival, t.storageName, t.boost]
      }),
    ).toEqual([-1, 4, 320, 'full.reverse.ttukseom', 0])
    if (boost) await page.keyboard.press('1')
    await page.click('#auto')
    await page.evaluate(() => {
      const t = window.trip
      for (let k = 0; k < 1000 && t.position - t.arrival > 9; k++) t.tick(0.125)
    })
    if (boost) await expect(page.locator('#modal #toast')).toContainText('뚝섬전망콤플렉스 · 스탬프 미획득')
    else await expect(page.locator('#modal h2')).toHaveText('뚝섬 스탬프 획득')
    await expect(page.locator('#km')).toHaveText('0.320')
    await page.click('#final')
    await page.waitForURL((u) => !u.searchParams.has('ttukseom'))
    await ready(page)
    await expect(page.locator('#chooseCenter')).toHaveValue('3')
    expect(await page.evaluate(() => localStorage.getItem('realtour.v1.full.reverse'))).toEqual(main)
  }
  await page.click('#book')
  await page.click('#northLink')
  await page.click('#visitCenter')
  await page.waitForURL(/ttukseom/)
  await cross(true)
  await expect(page.locator('#northStamp')).toHaveClass(/missed/)
  await page.click('#northStamp')
  await page.waitForURL(/ttukseom/)
  await cross(false)
  await expect(page.locator('#northStamp')).toHaveClass(/got/)
  await expect(page.locator('.stamp.got')).toHaveCount(2)
  await expect(page.locator('#mission')).toContainText('2 / 25')
  await page.click('#close')
  await page.click('#course')
  await page.click('[data-direction="forward"]')
  await page.click('#book')
  await expect(page.locator('.stamp.got,.stamp.missed')).toHaveCount(0)
})

test('역방향 시점·도로 로딩·풍경 목록과 부스 넘기기가 실제 주행 순서를 따른다', async ({ page }) => {
  await open(page, '&reverse=1&tour=4500')
  for (const view of [0, 1, 2]) {
    if (view) await page.keyboard.press('c')
    await page.waitForFunction((view) => window.world['view'] === view, view)
    await page.evaluate(() => new Promise((request) => requestAnimationFrame(request)))
    const pose = await page.evaluate(() => {
      const t = window.trip,
        w = window.world
      const frame = t.route.frame(t.position)
      const camera = w['camera'].getWorldDirection(frame.p.clone())
      const heading = frame.f.clone().set(0, 0, -1).applyQuaternion(w['rider'].root.quaternion)
      return {
        camera: camera.dot(frame.f),
        rider: heading.dot(frame.f),
        right: t.route.rideOffset(t.position, t.direction) < 0,
        chunks: [...w['chunks'].keys()],
        next: t.next?.stamp,
      }
    })
    expect(pose.camera).toBeLessThan(-0.65)
    expect(pose.rider).toBeCloseTo(-1, 4)
    expect(pose.right).toBe(true)
    expect(pose.chunks).toContain(66)
    expect(pose.chunks).not.toContain(74)
    expect(pose.next).toBe(1)
  }
  await page.click('#course')
  await page.click('#gallery')
  await expect(page.locator('[data-place]').first()).toContainText('부산 을숙도')
  await page.click('[data-sights="0"]')
  await expect(page.locator('[data-place]:visible').last()).toContainText('정서진 633광장')
  await page.click('#close')
  await page.click('#leave')
  await page.click('#book')
  await expect(page.locator('#chooseCenter')).toHaveValue('25')
  await page.click('#centerGuide summary')
  await page.click('#viewCenter')
  await expect(page.locator('#lensTitle')).toHaveText('낙동강하굿둑')
  await page.click('#nextSite')
  await expect(page.locator('#lensTitle')).toHaveText('양산물문화관')
  await page.click('#exitLens')
  await expect(page.locator('#chooseCenter')).toHaveValue('24')
  await expect(page.locator('.stamp.got,.stamp.missed')).toHaveCount(0)
})

test('부스터로 본선 전체를 지나친 후 도장 25개를 순서에 상관없이 한 번씩 다시 모을 수 있다', async ({
  page,
}) => {
  await open(page)
  const received = await page.evaluate(() => {
    const t = window.trip
    t.toggleLength()
    return [false, true].map((reverse) => {
      t.setDirection(reverse)
      const ride = () => {
        t.mode(true, true)
        for (let k = 0; k < 5000 && !t.done; k++) t.tick(0.125)
        if (!t.done) throw Error('did not reach destination')
      }
      // A boosted map preview must not create a retryable receipt.
      const future = t.next!
      t.browse(future.at - t.direction * 2)
      t.setBoost(2)
      t.mode(true, true)
      for (let i = 0; i < 30; i++) t.tick(0.125)
      t.resume()
      if (t.missed(future) || t.revisit(future)) throw Error('a preview issued a retry')
      t.setBoost(3)
      ride()
      t.resume()
      if (t.stops.some((s) => !t.missed(s))) throw Error('missing retry')
      const time = t.elapsed,
        distance = t.travelled
      for (let i = 0; i < 25; i++) {
        const s = t.stops[(i * 7 + 3) % 25]
        if (!t.revisit(s) || t.next !== s || t.boost) throw Error('invalid target ' + s.name)
        ride()
        t.resume()
        if (
          !t.done ||
          !t.dateFor(s) ||
          t.earned !== i + 1 ||
          t.missed(s) ||
          t.revisit(s) ||
          t.position !== t.arrival ||
          t.elapsed !== time ||
          t.travelled !== distance
        )
          throw Error('receipt ' + s.name)
      }
      return [t.count, t.earned, t.credited, t.collected, t.guideAt(t.position)]
    })
  })
  expect(received).toEqual([
    [25, 25, 25, 25, 633],
    [25, 25, 25, 25, 633],
  ])
})

test.describe('작은 휴대폰', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 320, height: 640 } })
  test('굽은 길에서 부스가 보이지 않아도 화면 가장자리에서 이름과 거리를 읽는다', async ({ page }) => {
    await open(page, '&reverse=1')
    for (const n of [7, 13, 17, 20]) {
      const name = await page.evaluate((n) => {
        const t = window.trip
        const s = t.stops.find((s) => s.stamp === n)!
        t.tour(t.route.stations.indexOf(s))
        return s.name
      }, n)
      await expect(page.locator('#target strong')).toHaveText(name)
      await expect(page.locator('#target b')).toHaveText('63 m')
      await expect(page.locator('#target span')).toBeInViewport({ ratio: 1 })
      if (n === 7) await expect(page.locator('#target')).toHaveClass(/edgeLeft/)
    }
    expect(await page.evaluate(() => window.trip.earned)).toBe(0)
  })
  test('부산 출발 후 터치로 놓친 도장을 선택하고 직접 걸어서 받는다', async ({ page }) => {
    await open(page)
    await page.tap('#course')
    await expect(page.locator('[data-direction=reverse]')).toBeInViewport({ ratio: 1 })
    await page.tap('[data-direction=reverse]')
    await expect(page.locator('#target')).toContainText('낙동강하굿둑')
    await expect(page.locator('#target')).toBeInViewport({ ratio: 1 })
    await page.tap('#walk')
    await page.tap('#booster')
    await page.tap('[data-boost="3"]')
    await page.tap('#auto')
    await expect(page.locator('#toast')).toContainText('수첩에서 다시 방문')
    await page.tap('#auto')
    const before = await page.evaluate(() => [
      window.trip.position,
      window.trip.elapsed,
      window.trip.travelled,
    ])
    await page.tap('#book')
    await expect(page.locator('.stamp').first()).toContainText('낙동강하굿둑')
    await expect(page.locator('#revisitNext')).toBeInViewport({ ratio: 1 })
    await page.tap('#revisitNext')
    await expect(page.locator('#booster')).toHaveText('부스터')
    await expect(page.locator('#leave')).toHaveText('재방문 종료')
    await page.tap('#leave')
    expect(
      await page.evaluate(() => [window.trip.position, window.trip.elapsed, window.trip.travelled]),
    ).toEqual(before)
    await page.tap('#book')
    await page.tap('.stamp.missed')
    await expect(page.locator('#loadingTile')).toBeHidden()
    const cdp = await page.context().newCDPSession(page)
    for (let i = 0; i < 10; i++) {
      const box = await page.locator('.pad[data-step="' + (i % 2 ? 1 : -1) + '"]').boundingBox()
      const m = await page.evaluate(() => window.trip.position)
      for (const [type, dy] of [
        ['touchStart', 0.07],
        ['touchMove', 0.81],
        ['touchEnd', 1],
      ] as const)
        await cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints:
            type === 'touchEnd' ? [] : [{ x: box!.x + box!.width * 0.5, y: box!.y + box!.height * dy }],
        })
      await page.waitForFunction((m) => window.trip.position < m && window.trip.speed === 0, m)
      if (await page.evaluate(() => window.trip.done)) break
    }
    await expect(page.locator('#modal h2')).toHaveText('스탬프 획득')
    await expect(page.locator('#final')).toBeInViewport({ ratio: 1 })
    await page.tap('#final')
    await expect(page.locator('#modal')).toBeHidden()
    await expect(page.locator('#leave')).toBeHidden()
    await expect(page.locator('#count')).toHaveText('1')
    expect(
      await page.evaluate(() => [window.trip.position, window.trip.elapsed, window.trip.travelled]),
    ).toEqual(before)
    await page.tap('#book')
    await expect(page.locator('#revisitNext')).toHaveCount(0)
    await page.tap('.stamp.got')
    await expect(page.locator('#leave')).toHaveText('여행으로 복귀')
    expect(await page.evaluate(() => [window.trip.browsing, window.trip.revisiting])).toEqual([true, false])
    await page.tap('#auto')
    await expect(page.locator('#toast')).toContainText('둘러보기')
    await page.tap('#leave')
    expect(await page.evaluate(() => window.trip.earned)).toBe(1)
  })
})
