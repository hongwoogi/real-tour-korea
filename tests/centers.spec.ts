import { test, expect, type Page } from '@playwright/test'
import sharp from 'sharp'
import type { World } from '../src/world'
import type { Route } from '../src/route'
import type { Trip } from '../src/trip'
import { centerPhoto } from '../src/center-photos'
import { landmarkNotes, landmarkPhotos, vistas } from '../src/center-vistas'

declare global {
  interface Window {
    world: World
    route: Route
    trip: Trip
  }
}

const ready = async (page: Page, n: number, mode = 'site') => {
  await page.waitForFunction(
    ([n, mode]) => {
      const w = window.world,
        c = w?.centerFocus
      return (
        c?.stamp.stamp === n &&
        c.mode === mode &&
        w.renderedCenter === c &&
        w.ready(c.at) &&
        !!document.querySelector('#centerLens[open] #lensLoading[hidden]')
      )
    },
    [n, mode],
    { timeout: 65000 },
  )
  await expect(page.locator('#lensTitle')).toHaveText(centerPhoto(n).name)
  await expect(page.locator('[data-frame="' + mode + '"]')).toHaveAttribute('aria-pressed', 'true')
}
const record = (page: Page) =>
  page.evaluate(() => {
    const t = window.trip
    return [t.position, t.elapsed, t.collected, t.travelled, t.browsing, t.count, t.earned, t.storageName]
  })
const view = (page: Page, n: number) => page.goto('/?inspect&offline&compact&center=' + n)

test('센터 목록에서 수첩과 26곳의 사진 및 3D 장면을 독립적으로 연다', async ({ page }) => {
  const photoLoads: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/auth_center/')) photoLoads.push(r.url())
  })
  await page.goto('/stamps.html')
  const hrefs = new Set<string>()
  for (let n = 1; n <= 26; n++) {
    const { url, name } = centerPhoto(n)
    const card = page.locator('article[data-center="' + n + '"]')
    await expect(card.locator('h3')).toContainText(name)
    const links = card.locator('.siteModels a')
    await expect(links.first()).toHaveAttribute('href', './?center=' + n)
    await expect(links.last()).toHaveAttribute('href', url)
    await expect(links.last()).toHaveAttribute('rel', /noreferrer/)
    expect(url).toMatch(
      /^https:\/\/www\.bike\.go\.kr\/resource\/bike\/img\/content\/sub07\/auth_center\/\d{11}\.jpg$/,
    )
    hrefs.add(url)
  }
  expect(hrefs.size).toBe(26)
  expect(photoLoads).toEqual([])
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('.siteModels').first()).toBeHidden()
})

test('게임을 실행하지 않고 센터와 건물 미리보기를 열거나 A4 명부로 전환한다', async ({ page }) => {
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/stamps.html')
  const shots = page.locator('.sitePreview')
  await expect(shots).toHaveCount(26)
  await expect(shots.first()).toBeHidden()
  expect(requests.filter((url) => url.includes('/centers/'))).toEqual([])
  await page.locator('.directoryMode a[href="#scenes"]').click()
  await expect(page).toHaveURL(/stamps\.html#scenes$/)
  await expect(shots.first()).toBeVisible()
  const frames = page.locator('.vistas a')
  await expect(frames).toHaveCount(26)
  const ids = Object.keys(vistas)
  await expect(frames).toHaveCount(ids.length)
  for (const [i, id] of ids.entries())
    await expect(frames.nth(i)).toHaveAttribute('href', './?center=' + id + '&angle=landmark')
  const images = await page.locator('.sceneImage img').evaluateAll(async (els) =>
    Promise.all(
      els.map(async (e) => {
        const img = e as HTMLImageElement
        img.loading = 'eager'
        await img.decode()
        return [
          img.getAttribute('src'),
          img.naturalWidth,
          img.naturalHeight,
          img.parentElement?.getAttribute('href'),
        ]
      }),
    ),
  )
  const expected = (id: string, land: boolean) => [
    './centers/' + (land ? 'landmark' : 'site') + '-' + id.padStart(2, '0') + '.jpg',
    680,
    422,
    './?center=' + id + (land ? '&angle=landmark' : ''),
  ]
  expect(images).toEqual([
    ...ids.map((id) => expected(id, true)),
    ...Array.from({ length: 26 }, (_, i) => expected(String(i + 1), false)),
  ])
  for (const width of [320, 360, 390, 752, 1190]) {
    await page.setViewportSize({ width, height: 748 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBe(0)
  }
  expect(requests.filter((u) => /auth_center|\.(wasm|bin|glb|json)$/.test(u))).toEqual([])
  await page.emulateMedia({ media: 'print' })
  await expect(shots.first()).toBeHidden()
  await expect(frames.first()).toBeHidden()
  await expect(page.locator('.seal').first()).toBeVisible()
  await page.emulateMedia({ media: 'screen' })
  await page.locator('.directoryMode a[href="#directory"]').click()
  await expect(page.locator('.vistas')).toBeHidden()
  await page.goto('/sources.html#center-models')
  const records = page.locator('#center-models ~ ul').first().locator('li')
  await expect(records).toHaveCount(26)
  for (let n = 1; n <= 26; n++) {
    const links = await records
      .nth(n - 1)
      .locator('a')
      .evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href')))
    expect(links).toContain('./?center=' + n + '&angle=landmark')
    expect(links).toContain(landmarkPhotos[n])
  }
  await expect(shots.first()).toBeHidden()
})

test('나중에 불러온 건물은 여섯 거점을 가리지 않고 주변 건물은 남긴다', async ({ page }) => {
  test.setTimeout(180000)
  // Synthetic, deliberately off-centre footprints. The long edge can span a
  // landmark even when the centre of the polygon lies outside the tolerance.
  const sites: [number, [number, number][]][] = [
    [1, [[330.5, -104.5]]],
    [6, [[61172, 4109.5]]],
    [8, [[83056, 17240]]],
    [11, [[106690.5, 49889]]],
    [14, [[126627, 89649]]],
    [
      15,
      [
        [136481, 100257.5],
        [136477.5, 100250.5],
      ],
    ],
  ]
  const building = ([x, z]: [number, number]) => ({
    attributes: { gro_flo_co: 3, bdtyp_cd: '01000' },
    geometry: {
      rings: [
        [
          [-1.5, -2],
          [11, -2],
          [11, 2],
          [-1.5, 2],
          [-1.5, -2],
        ].map(([u, v]) => [920815.30533 + x + u, 1951269.38877 - z - v]),
      ],
    },
  })
  for (const [id, points] of sites) {
    const [[x, z]] = points
    const neighbour: [number, number] = [x - 26, z + 14]
    const features = [...points, neighbour].map(building)
    const pattern = 'https://portal.esrikr.com/arcgis/**'
    await page.route(pattern, (r) => r.fulfill({ json: { features } }))
    await page.goto('/?inspect&offline&compact&center=' + id + '&angle=landmark')
    await ready(page, id, 'landmark')
    const before = await record(page)
    await page.evaluate(() => window.route.atlas.setOnline(true))
    await page.waitForFunction(
      () => {
        const layer = window.route.atlas.online
        return (
          layer.state === 'online' &&
          layer.revision > 0 &&
          window.world['scenery']?.revision === layer.revision
        )
      },
      null,
      { timeout: 30000 },
    )
    await ready(page, id, 'landmark')
    const result = await page.evaluate(
      (pts) => {
        const { route, world } = window
        return {
          occupied: pts.map(([x, z]) => route.atlas.online.occupied(x, z)),
          target: world.centerFocus?.find(world['local'])?.name,
        }
      },
      [...points, neighbour],
    )
    expect(result, centerPhoto(id).name).toEqual({
      occupied: [...points.map(() => false), true],
      target: 'landmark:' + id,
    })
    expect(await record(page)).toEqual(before)
    await page.unroute(pattern)
  }
})

test('양안의 부스 26곳과 주요 건물은 해당 지점에서만 표시되며 수집 기록을 건드리지 않는다', async ({
  page,
}) => {
  test.setTimeout(245000)
  const faults: string[] = []
  page.on('pageerror', (e) => faults.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /WebGL: INVALID|GL_INVALID|shader error/i.test(m.text()))
      faults.push(m.text().slice(0, 300))
  })
  page.on('request', (r) => {
    if (r.url().includes('/auth_center/')) faults.push('unexpected photo fetch')
  })
  await view(page, 1)
  await ready(page, 1)
  const initial = await record(page)
  for (let n = 1; n <= 26; n++) {
    if (n > 1) await page.click('#nextSite')
    await ready(page, n)
    const { name, field, cabinet } = centerPhoto(n)
    await expect(page.locator('#siteSource')).toHaveAttribute('href', field)
    await expect(page.locator('#lensNote')).toHaveText(centerPhoto(n).feature)
    const sample = await page.evaluate(async () => {
      const { world: w, route } = window
      const stamp = w.centerFocus!.stamp
      const src =
        performance.getEntriesByType('resource').find((e) => /\/three\.js\?/.test(e.name))?.name ??
        '/node_modules/.vite/deps/three.js'
      const T: typeof import('three') = await import(src)
      const path = '/src/walkway.ts'
      const { walkingPosition }: typeof import('../src/walkway') = await import(path)
      const container = w['local']
      const booth = container.getObjectByName('booth:' + stamp.name)!
      let maps = 0
      booth.traverse((o) => {
        if (o.userData.ownedSign) maps++
      })
      const hits = []
      const ray = new T.Raycaster()
      const up = new T.Vector3(0, 1, 0)
      ray.far = 2.43
      const start = Math.max(0, stamp.at - 22),
        end = Math.min(route.total, stamp.at + 22)
      for (let m = start; m <= end; m += 0.31) {
        const edge = route.half(m) - 0.045
        const f = route.frame(m)
        const walk = walkingPosition(route, m).x
        for (const x of [
          -edge,
          -0.74 * edge,
          -0.41 * edge,
          0,
          0.41 * edge,
          0.74 * edge,
          edge,
          walk - 0.38,
          walk,
          walk + 0.38,
        ]) {
          ray.set(f.offset(x, 0.06).add(container.position), up)
          if (ray.intersectObject(booth, true).length) hits.push([m, x])
        }
      }
      const position = booth.getWorldPosition(new T.Vector3()).sub(container.position)
      if (stamp.stamp === 19) {
        const lot = booth.localToWorld(new T.Vector3(0, 0, -14)).sub(container.position)
        const drop = position.y - w['scenery']!.ground.onMesh(lot.x, lot.z)
        if (drop < 2.8 || drop > 3.5 || !booth.getObjectByName('인증센터 진입 포장'))
          throw Error('구미보 데크 연결부와 주차장 단차 확인 필요 ' + drop)
      }
      return {
        maps,
        hits,
        style: booth.userData.cabinet,
        name: booth.name,
        distance: Math.hypot(position.x - stamp.pos[0], position.z - stamp.pos[1]),
      }
    })
    expect(sample.name).toBe('booth:' + name)
    expect(sample.style).toBe(cabinet)
    expect(sample.maps).toBe(1)
    expect(sample.hits, name + ' 주행로').toEqual([])
    expect(sample.distance).toBeLessThanOrEqual(6.37)
    const feature = page.locator('[data-frame=landmark]')
    if (vistas[n]) {
      await expect(feature).toHaveText(vistas[n]![0])
      const before = await record(page)
      await feature.click()
      await ready(page, n, 'landmark')
      await expect(page.locator('#lensNote')).toHaveText(landmarkNotes[n])
      await expect(page.locator('#siteSource')).toHaveAttribute('href', landmarkPhotos[n])
      expect(
        await page.evaluate((n) => {
          const w = window.world
          return w.centerFocus?.find(w['local'])?.name
        }, n),
      ).toBe('landmark:' + n)
      expect(await record(page)).toEqual(before)
      await page.click('[data-frame=site]')
      await ready(page, n)
      await expect(page.locator('#siteSource')).toHaveAttribute('href', field)
    } else await expect(feature).toBeHidden()
    if (n !== 4) expect(await record(page)).toEqual(initial)
  }
  await page.click('#nextSite')
  await ready(page, 1)
  await page.keyboard.press('Escape')
  await expect(page.locator('#centerLens')).toHaveCount(0)
  expect(await record(page)).toEqual(initial)
  expect(faults).toEqual([])
})

test('세로형 거점 화면에서 렌즈 바로 앞의 나뭇잎이 두 역 앞 도로를 가리지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  // Sample the paved foreground, away from both the HUD and the planted
  // verge. A camera inside a tree filled most of each area with leaves.
  const roads = [
    { id: 6, clip: { x: 18, y: 556, width: 110, height: 36 } },
    { id: 15, clip: { x: 75, y: 636, width: 168, height: 49 } },
  ]
  for (const { id, clip } of roads) {
    await page.goto('/?inspect&offline&compact&center=' + id + '&angle=landmark')
    await ready(page, id, 'landmark')
    const pixels = await sharp(await page.screenshot({ clip, scale: 'css' }))
      .removeAlpha()
      .raw()
      .toBuffer()
    let green = 0
    for (let j = 0; j < pixels.length; j += 3) {
      const r = pixels[j],
        g = pixels[j + 1],
        b = pixels[j + 2]
      if (g > r + 9 && g > b + 10 && r < 97) green++
    }
    expect.soft(green / (clip.width * clip.height), centerPhoto(id).name).toBeLessThan(0.18)
  }
})

test('능내역의 수평 선로 아래 지형이 낮아지는 보행로와 자전거길을 덮지 않는다', async ({ page }) => {
  await page.goto('/?inspect&offline&compact&center=6&angle=landmark')
  await ready(page, 6, 'landmark')
  const result = await page.evaluate(async () => {
    const { route, world } = window
    const ground = world['scenery']!.ground
    const local = world['local']
    const station = local.getObjectByName('landmark:6')!
    const path = '/src/walkway.ts'
    const { walkingPosition }: typeof import('../src/walkway') = await import(path)
    let road = -Infinity,
      tracks = -Infinity
    for (let m = 80550; m <= 80710; m += 0.25) {
      const f = route.frame(m)
      const walk = walkingPosition(route, m)
      for (const offset of [walk.x, 0, -route.half(m), route.half(m)]) {
        const p = f.offset(offset, 0)
        road = Math.max(road, ground.onMesh(p.x, p.z) - p.y)
      }
    }
    for (let x = -45.25; x <= 45.25; x += 0.25) {
      for (const z of [14.28, 15, 15.72]) {
        const p = station.localToWorld(station.position.clone().set(x, 0, z)).sub(local.position)
        tracks = Math.max(tracks, ground.onMesh(p.x, p.z) - p.y)
      }
    }
    return { road, tracks }
  })
  expect(result.road).toBeLessThan(-0.015)
  expect(result.tracks).toBeLessThan(0.039)
})

test('인증수첩에서 관찰 시점을 바꾸고 닫으면 선택과 본선 진행이 유지된다', async ({ page }) => {
  await page.goto('/?inspect&offline&passport=14')
  await expect(page.locator('#viewCenter')).toBeVisible({ timeout: 65000 })
  expect(await page.locator('#chooseCenter').inputValue()).toBe('13')
  const before = await record(page)
  await page.click('#viewCenter')
  await ready(page, 14)
  await page.click('[data-frame=door]')
  await ready(page, 14, 'door')
  await expect(page).toHaveURL(/center=14&angle=door/)
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('+')
  expect(await page.evaluate(() => window.world.centerFocus!.zoom)).toBeLessThan(1)
  expect(await page.evaluate(() => window.world.centerFocus!.turn)).toBeGreaterThan(0)
  await page.keyboard.press('0')
  await page.mouse.move(541, 322)
  await page.mouse.down()
  await page.mouse.move(372, 384, { steps: 6 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.world.centerFocus!.turn)).toBeGreaterThan(0.6)
  await page.click('[data-frame=high]')
  await ready(page, 14, 'high')
  expect(await page.evaluate(() => window.world.centerFocus!.turn)).toBe(0)
  await page.click('#nextSite')
  await ready(page, 15, 'high')
  await page.click('#exitLens')
  await expect(page.locator('#centerLens')).toHaveCount(0)
  await expect(page.locator('#modal')).toBeVisible()
  expect(await page.locator('#chooseCenter').inputValue()).toBe('14')
  await expect(page.locator('#centerField')).toHaveAttribute('href', centerPhoto(15).url)
  await page.click('#close')
  await page.waitForFunction(
    () =>
      window.world.ready(window.trip.position) &&
      Math.abs(window.world['prev'] - window.trip.position) < 0.05,
    undefined,
    { timeout: 50000 },
  )
  expect(await record(page)).toEqual(before)
  await expect(page).not.toHaveURL(/center=|angle=/)
})

test.describe('휴대폰 관찰 화면', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 375, height: 718 } })
  test('사진과 시점 버튼이 화면에 맞고 뚝섬의 전경을 열어도 북단 도장을 받지 않는다', async ({ page }) => {
    await page.goto('/?inspect&offline&compact&center=4&angle=landmark')
    await ready(page, 4, 'landmark')
    const before = await record(page)
    expect(await page.evaluate(() => window.trip.collected)).toBe(0)
    for (const [width, height] of [
      [375, 718],
      [320, 617],
      [393, 844],
      [844, 390],
      [568, 320],
    ]) {
      await page.setViewportSize({ width, height })
      await page.waitForFunction((w) => innerWidth === w, width)
      const errors = await page.locator('#centerLens :is(button,a):visible').evaluateAll((elements) => {
        const result = []
        for (const e of elements) {
          const r = e.getBoundingClientRect()
          const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
          if (
            r.left < 0 ||
            r.right > innerWidth + 1 ||
            r.top < 0 ||
            r.bottom > innerHeight + 1 ||
            !hit ||
            !e.contains(hit)
          )
            result.push(e.id || e.innerHTML.slice(0, 16))
        }
        return result
      })
      expect(errors, width + '×' + height).toEqual([])
    }
    await page.setViewportSize({ width: 375, height: 718 })
    await page.tap('[data-frame=door]')
    await ready(page, 4, 'door')
    await page.tap('[data-enlarge="0.8"]')
    expect(await page.evaluate(() => window.world.centerFocus!.zoom)).toBeCloseTo(0.8)
    expect(await record(page)).toEqual(before)
    await page.tap('#lensBook')
    await expect(page.locator('#chooseCenter')).toHaveValue('3', { timeout: 55000 })
    expect(await page.evaluate(() => [window.trip.collected, window.trip.northProgress])).toEqual([0, 0])
  })
})
