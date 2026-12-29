import { test, expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import sharp from 'sharp'
import { scenic } from '../src/scenic'
import type { Trip } from '../src/trip'
import type { Route } from '../src/route'
import type { World } from '../src/world'

declare global {
  interface Window {
    trip: Trip
    route: Route
    world: World
  }
}
const faults = new WeakMap<Page, string[]>()
const details = new WeakMap<Page, string[]>()
test.beforeEach(async ({ page }) => {
  const issues: string[] = []
  faults.set(page, issues)
  // Resource Timing's finite ring fills while streaming the first nine tiles.
  // Observe GLB requests from first navigation, including duplicate loads.
  const models: string[] = []
  details.set(page, models)
  page.on('request', (r) => {
    const path = new URL(r.url()).pathname
    if (/models\/(road-bicycle|cyclist|hiker)0\.glb$/.test(path)) models.push(path.split('/').pop()!)
  })
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error' || /GL_INVALID|WebGL: INVALID|shader error/i.test(msg.text()))
      issues.push(msg.text().slice(0, 480))
  })
  page.on('response', (r) => {
    if (r.status() >= 400) issues.push(r.status() + ' ' + r.url())
  })
  await page.goto('/?inspect&offline')
  await loaded(page)
})
test.afterEach(({ page }) => {
  expect(faults.get(page)).toEqual([])
})

async function loaded(page: Page) {
  await page.waitForFunction(() => window.world?.lights, null, { timeout: 60000 })
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.locator('#loadingTile')).toBeHidden()
}
const position = (page: Page) => page.evaluate(() => window.trip.position)
const mode = async (page: Page) => {
  await page.click('#settings')
  await page.click('#style')
  await page.click('#change')
}

test('좌우 입력, 걷기, 모달 일시 정지, 스탬프와 새로고침', async ({ page }) => {
  await expect(page.locator('#target strong')).toHaveText('아라서해갑문')
  await page.keyboard.press('a')
  await page.keyboard.press('a')
  await page.waitForFunction(() => window.trip.speed > 0.4)
  expect(await page.evaluate(() => window.trip.last)).toBe(-1)
  // A pedal provides work, not a predetermined number of metres.
  const launch = await position(page)
  await page.waitForFunction((x) => window.trip.position > x + 1.8, launch)
  expect(await page.evaluate(() => window.trip.speed)).toBeGreaterThan(0.35)
  for (const key of ['d', 'ArrowLeft', 'ArrowRight', 'a', 'd', 'a', 'd']) {
    await page.keyboard.press(key)
    await page.waitForTimeout(175)
  }
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#book')
  await expect(page.locator('.stamp')).toHaveCount(26)
  await expect(page.locator('#waypoints b')).toHaveText(['팔당대교', '행촌교차로'])
  await expect(page.locator('.stamp.got')).toHaveCount(1)
  await expect(page.locator('.stamp.got b')).toHaveText('아라서해갑문')
  const art = page.locator('.stamp .seal')
  await expect(art).toHaveCount(26)
  const originals = [
    1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13, 19, 20, 21, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34,
  ]
  expect(
    await art.locator('image').evaluateAll((images) => images.map((el) => el.getAttribute('href'))),
  ).toEqual(originals.map((id) => './stamps/stamp_img' + String(id).padStart(2, '0') + '.png'))
  expect(
    await page.locator('.stamp .seal image').evaluateAll(async (els) =>
      Promise.all(
        els.map(async (el) => {
          const img = new Image()
          img.src = el.getAttribute('href')!
          await img.decode()
          return (
            img.naturalWidth === Number(el.getAttribute('width')) &&
            img.naturalHeight === Number(el.getAttribute('height')) &&
            el.getAttribute('filter') === 'url(#passportInk)'
          )
        }),
      ),
    ),
  ).toEqual(Array(26).fill(true))
  await expect(page.locator('.stampNumber')).toHaveText(
    Array.from({ length: 26 }, (_, i) => String(i + 1).padStart(2, '0')),
  )
  await expect(page.getByRole('button', { name: /아라서해갑문 수집/ })).toBeVisible()
  const fixed = await position(page)
  await page.keyboard.press('a')
  await page.waitForTimeout(240)
  expect(await position(page)).toBe(fixed)
  await page.keyboard.press('Escape')
  await page.click('#walk')
  const origin = await position(page)
  await page.keyboard.press('d')
  await page.waitForFunction((x) => window.trip.speed === 0 && window.trip.position > x, origin)
  expect((await position(page)) - origin).toBeCloseTo(0.88)
  await page.reload()
  await loaded(page)
  await expect(page.locator('#count')).toHaveText('1')
  await expect(page.locator('#walk')).toHaveAttribute('aria-pressed', 'true')
  expect(await position(page)).toBeCloseTo(origin + 0.88)
  await page.keyboard.press('Space')
  await expect(page.locator('#auto')).toHaveAttribute('aria-pressed', 'true')
  await page.waitForFunction(() => window.trip.speed > 1)
  await page.keyboard.press('Space')
  await expect(page.locator('#auto')).toHaveAttribute('aria-pressed', 'false')
})

test('시점, 빛, 젖은 노면과 사진 저장', async ({ page }) => {
  await page.keyboard.press('c')
  await expect(page.locator('#view')).toHaveText('3인칭')
  await page.keyboard.press('c')
  await expect(page.locator('#view')).toHaveText('버드뷰')
  await page.click('#view')
  await page.locator('#views button').first().click()
  await page.click('#sun')
  await expect(page.locator('[data-time]')).toHaveCount(5)
  await page.click('[data-time=dusk]')
  await page.waitForFunction(() => window.trip.options.weather === 'dusk')
  await page.locator('#ev').press('ArrowRight')
  await expect(page.locator('#lighting output')).toHaveText('0.1 EV')
  await page.uncheck('#wet')
  expect(await page.evaluate(() => window.world.pavement.enabled)).toBe(false)
  await page.click('#sun')
  await page.keyboard.press('h')
  await expect(page.locator('#course')).toBeHidden()
  await page.mouse.move(600, 440)
  await page.mouse.down()
  await page.mouse.move(752, 364, { steps: 6 })
  await page.mouse.up()
  await expect(page.locator('#course')).toBeHidden()
  await page.mouse.click(600, 440)
  await expect(page.locator('#course')).toBeVisible()
  await page.click('#view')
  const [file] = await Promise.all([page.waitForEvent('download'), page.click('#photo')])
  expect(file.suggestedFilename()).toMatch(/km\.png$/)
  const src = await readFile(await file.path())
  const image = sharp(src)
  const meta = await image.metadata()
  expect(meta.width).toBeGreaterThanOrEqual(1200)
  expect((await image.stats()).channels[0].stdev).toBeGreaterThan(15)
})

test('도보로 전환하면 보행면을 따르고 자전거로 돌아오면 오른쪽 차로에 복귀한다', async ({ page }) => {
  const place = async (s: number) => {
    await page.evaluate((s) => {
      window.trip.browse(s)
      window.world.setView(1)
    }, s)
    await page.waitForFunction((s) => Math.abs(window.world['prev'] - s) < 0.1, s)
  }
  const offset = () =>
    page.evaluate(() => {
      const { route, world } = window
      const f = route.frame(world['prev'])
      const delta = world['rider'].root.position.clone().sub(f.p)
      return delta.dot(f.right)
    })
  await place(4500)
  await page.evaluate(() => window.trip.mode(false, false))
  await expect.poll(offset).toBeLessThan(-2)
  await place(29550)
  await expect.poll(offset).toBeCloseTo(-4.08, 2)
  await place(65225)
  await expect.poll(offset).toBeCloseTo(-2.18, 2)
  await page.evaluate(() => window.trip.mode(true, false))
  await expect.poll(offset).toBeCloseTo(0.735, 2)
})

test('시야에 들어오는 이동 수단만 한 번씩 상세 모델을 받고 관절 자세를 유지한다', async ({ page }) => {
  test.skip(!(await page.evaluate(() => window.world.lights.high)), '데스크톱 고품질 전용 검사')
  const downloads = () => [...details.get(page)!].sort()
  const visible = () =>
    page.evaluate(() => {
      const t = window.world['rider']
      const names: string[] = []
      t.root.traverseVisible((o) => {
        const mesh = o as import('three').Mesh<
          import('three').BufferGeometry,
          import('three').MeshStandardMaterial
        >
        if (mesh.isMesh && mesh.material.name) names.push(mesh.material.name)
      })
      return names
    })
  const gripDistance = () =>
    page.evaluate(() => {
      const t = window.world['rider']
      return Math.max(
        ...t['limbs'].map((l) =>
          l.hold
            .clone()
            .applyMatrix4(t['bike'].matrixWorld)
            .distanceTo(l.hand.getWorldPosition(l.hold.clone())),
        ),
      )
    })
  expect(downloads()).toEqual([])
  expect(await gripDistance()).toBeLessThan(0.002)
  await page.keyboard.press('c')
  await expect.poll(visible).toContain('road-bicycle_body0')
  await expect.poll(visible).toContain('cyclist.001')
  expect(downloads()).toEqual(['cyclist0.glb', 'road-bicycle0.glb'])
  const worst = await page.evaluate(() => {
    const rider = window.world['rider']
    let error = 0
    for (const [v, cadence] of [
      [0, 0],
      [6, 0],
      [2, 2],
      [6, 6],
      [14, 7],
    ]) {
      for (let i = 0; i < 36; i++) {
        rider.update(true, i, v, i * 0.447, i * 0.36, cadence)
        for (const l of rider['limbs']) {
          const actual = l.hand.getWorldPosition(l.hold.clone())
          const target = l.hold.clone().applyMatrix4(rider['bike'].matrixWorld)
          error = Math.max(error, actual.distanceTo(target))
        }
      }
    }
    return error
  })
  expect(worst).toBeLessThan(0.002)
  expect(await gripDistance()).toBeLessThan(0.002)
  await page.click('#walk')
  await expect.poll(visible).toContain('hiker.001')
  await page.click('#bike')
  await expect.poll(visible).toContain('road-bicycle_body0')
  expect(downloads()).toEqual(['cyclist0.glb', 'hiker0.glb', 'road-bicycle0.glb'])
})

test('근접 모델 해독기 로딩이 중단되면 기존 재질로 달리다가 온전한 모델로 재시도한다', async ({ page }) => {
  test.skip(!(await page.evaluate(() => window.world.lights.high)), '데스크톱 고품질 전용 검사')
  await page.evaluate(() => {
    // Reproduce navigation cancelling the first optional decoder request,
    // without cancelling the page that must exercise recovery.
    const fetchNormally = window.fetch
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (url.endsWith('basis_transcoder.wasm')) {
        window.fetch = fetchNormally
        return Promise.reject(new TypeError('Decoder request interrupted'))
      }
      return fetchNormally(input, init)
    }
  })
  await page.keyboard.press('c')
  await page.waitForFunction(() => window.world['rider']['retryAt'] > performance.now(), null, {
    timeout: 10000,
  })
  const materials = () =>
    page.evaluate(() => {
      const visible: Record<string, boolean> = {}
      window.world['rider'].root.traverseVisible((obj) => {
        const mesh = obj as import('three').Mesh<
          import('three').BufferGeometry,
          import('three').MeshStandardMaterial
        >
        if (!mesh.isMesh || !mesh.material.name) return
        const mat = mesh.material
        visible[mat.name] = !!mat.map && !!mat.normalMap
      })
      return visible
    })
  expect(details.get(page)).toEqual([])
  expect(await materials()).toMatchObject({ 'road-bicycle_body2': true })
  await page.click('#auto')
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#auto')
  await page.evaluate(() => (window.world['rider']['retryAt'] = 0))
  await expect.poll(materials).toMatchObject({ 'road-bicycle_body0': true, 'cyclist.001': true })
  expect([...details.get(page)!].sort()).toEqual(['cyclist0.glb', 'road-bicycle0.glb'])
  expect(await page.evaluate(() => window.trip.earned)).toBe(1)
})

test('인물의 턱이 어깨에 당겨지지 않고 머리를 따른다', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const rider = window.world['rider']
    // Exercise both shared skins even when the default view is first person.
    if (window.world.lights.high) {
      rider.requestDetail(true)
      rider.requestDetail(false)
    }
    const figures: [boolean, import('three').Object3D][] = [
      [true, rider['cyclist']],
      [false, rider['walker']],
    ]
    const meshes = (figure: import('three').Object3D) => {
      const skins: import('three').SkinnedMesh[] = []
      figure.traverse((o) => {
        const mesh = o as import('three').SkinnedMesh
        if (mesh.isSkinnedMesh) skins.push(mesh)
      })
      return skins
    }
    if (window.world.lights.high) {
      const until = performance.now() + 18000
      while (figures.some(([, f]) => meshes(f).length < 2) && performance.now() < until) {
        await new Promise(requestAnimationFrame)
      }
    }
    const errors: number[] = []
    const counts: number[] = []
    for (const [bike, figure] of figures) {
      for (const mesh of meshes(figure)) {
        const { bones, boneInverses } = mesh.skeleton
        const index = bones.findIndex((bone) => bone.name === 'head')
        const head = bones[index]
        const vertices = mesh.geometry.attributes.position
        const anchors = new Map<number, import('three').Vector3>()
        for (let i = 0; i < vertices.count; i++) {
          const y = vertices.getY(i)
          const front = vertices.getZ(i) - (bike ? 0 : 0.114)
          if (y < 0.709 || y > 0.777 || front < 0.041 || Math.abs(vertices.getX(i)) > 0.065) continue
          const rest = head.position.clone().fromBufferAttribute(vertices, i)
          anchors.set(i, rest.applyMatrix4(mesh.bindMatrix).applyMatrix4(boneInverses[index]))
        }
        counts.push(anchors.size)
        let error = 0
        const p = head.position.clone()
        for (let j = 0; j < 24; j++) {
          rider.update(bike, j * 0.25, bike ? 6 : 1.5, j * 0.28, 0.55 * j, j % 3 === 0 ? 0 : 6)
          rider.root.updateMatrixWorld(true)
          const inv = head.matrixWorld.clone().invert()
          for (const [i, rest] of anchors) {
            mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inv)
            error = Math.max(error, rest.distanceTo(p))
          }
        }
        errors.push(error)
      }
    }
    rider.update(false, 0, 0, 0)
    return { errors, counts, high: window.world.lights.high, eyes: rider['eyelids'].value }
  })
  expect(result.eyes).toBe(0)
  expect(result.counts).toHaveLength(result.high ? 4 : 2)
  expect(Math.min(...result.counts)).toBeGreaterThan(0)
  expect(Math.max(...result.errors)).toBeLessThan(0.0001)
})

test('풍경 미리 보기와 스탬프 수첩은 전 구간 기록을 유지한다', async ({ page }) => {
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.earned === 1)
  await page.click('#auto')
  const saved = await position(page)
  await page.click('#course')
  await page.click('#gallery')
  await expect(page.locator('[data-place]')).toHaveCount(scenic.length)
  const loadedThumb = (name: string) =>
    expect
      .poll(() =>
        page
          .locator('[data-place]')
          .filter({ hasText: name })
          .locator('img')
          .evaluate((img) => (img as HTMLImageElement).naturalWidth),
      )
      .toBeGreaterThan(150)
  await loadedThumb('정서진')
  await expect(page.locator('.sightSummary')).toContainText('안내 633 km · 중심선 603.670 km')
  expect(await page.locator('.scenic img[src]').count()).toBeLessThan(scenic.length)
  const lengths = [21, 56, 132, 100, 324]
  for (const k of [0, 1, 3, 4, 2]) {
    await page.click('[data-sights="' + k + '"]')
    await expect(page.locator('.sightSummary')).toContainText('안내 ' + lengths[k] + ' km')
    const first = page.locator('[data-place]:visible').first()
    await expect(first).toBeVisible()
    await expect
      .poll(() => first.locator('img').evaluate((img) => (img as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(150)
  }
  await expect(page.locator('[data-place]').filter({ hasText: '부산 을숙도' })).toBeHidden()
  await loadedThumb('북한강철교')
  await page.locator('[data-place]').filter({ hasText: '북한강철교' }).click()
  await page.waitForFunction(() => window.trip.browsing && window.world.ready(window.trip.position))
  await expect(page).toHaveURL(/spot=railway/)
  await expect(page.locator('.scenic img')).toHaveCount(0)
  await page.reload()
  await loaded(page)
  expect(await position(page)).toBe(84719)
  expect(await page.evaluate(() => window.trip.browsing)).toBe(true)
  await expect(page.locator('#view')).toHaveText('3인칭')
  await page.click('#auto')
  await page.waitForFunction(() => window.trip.position > 84720)
  await page.click('#leave')
  expect(new URL(page.url()).searchParams.has('spot')).toBe(false)
  expect(new URL(page.url()).searchParams.has('offline')).toBe(true)
  await expect(page.locator('#leave')).toBeHidden()
  await expect(page.locator('#view')).toHaveText('1인칭')
  expect(await position(page)).toBeCloseTo(saved)
  await page.click('#book')
  await page.locator('[data-stop="26"]').click()
  await page.waitForFunction(() => window.world.ready(window.trip.position))
  expect(+new URL(page.url()).searchParams.get('tour')!).toBeCloseTo(await position(page))
  await page.keyboard.press('Escape')
  expect(new URL(page.url()).searchParams.has('tour')).toBe(false)
  expect(await position(page)).toBeCloseTo(saved)
  expect(await page.evaluate(() => window.trip.earned)).toBe(1)
})

test('둘러보기에서 인증센터 통과 시에만 미획득 이유를 한 번 알리고 돌아온 뒤에는 정상 수집한다', async ({
  page,
}) => {
  await page.click('#book')
  await page.click('[data-stop="0"]')
  const toast = page.locator('#toast')
  await expect(toast).toContainText('둘러보기')
  await expect(toast).not.toContainText('미획득')
  await page.click('#auto')
  await expect(toast).toContainText('아라서해갑문 · 스탬프 미획득')
  await expect(toast).toContainText('둘러보기')
  await expect(toast).toContainText('여행으로 복귀')
  await expect(toast.locator('.seal')).toHaveCount(0)
  await expect(page.locator('#count')).toHaveText('0')
  await expect(toast).toBeHidden({ timeout: 8000 })
  expect(await page.evaluate(() => window.trip.earned)).toBe(0)
  await page.click('#leave')
  await page.click('#auto')
  await expect(toast).toContainText('아라서해갑문 스탬프 획득')
  await expect(toast.locator('.seal')).toHaveCount(1)
  await expect(page.locator('#count')).toHaveText('1')
  const stamp = await page.evaluate(() => window.trip.got(0))
  await page.click('#course')
  await page.click('[data-stop="0"]')
  await page.click('#auto')
  await expect(toast).toContainText('이미 받은 스탬프')
  await expect(page.locator('#count')).toHaveText('1')
  await page.click('#leave')
  expect(await page.evaluate(() => window.trip.got(0))).toBe(stamp)
})

test('지역 바로가기와 마지막 인증센터에서도 둘러보기 안내가 보이며 복귀 후에는 사라진다', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 620 })
  await page.goto('/?inspect&offline&tour=57739')
  await loaded(page)
  await expect(page.locator('#toast')).toBeHidden()
  await page.click('#auto')
  const toast = page.locator('#toast')
  await expect(toast).toContainText('광나루자전거공원 · 스탬프 미획득')
  await expect(toast).toBeInViewport({ ratio: 1 })
  expect(await toast.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.goto('/?inspect&offline&tour=603667')
  await loaded(page)
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('을숙도에 도착했어요')
  await expect(page.locator('#modal #toast')).toContainText('낙동강하굿둑 · 스탬프 미획득')
  await expect(toast).toBeInViewport({ ratio: 1 })
  await page.click('#final')
  await expect(page.locator('#hud #toast')).toContainText('저장된 여행으로 돌아왔어요')
  await expect(page.locator('#count')).toHaveText('0')
  expect(await position(page)).toBe(0)
})

test('요약 여행에서 25곳을 통과하고 을숙도에 도착한 후 기록 분리 및 초기화', async ({ page }) => {
  await mode(page)
  await expect(page.locator('#short')).toBeVisible()
  // Exercise actual Rust ticks in a tight loop up to the final few metres.
  const jumps = await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    let count = 0
    for (let k = 0; k < 6000 && t.position < window.route.total - 9; k++) if (t.tick(0.125).skipped) count++
    return count
  })
  expect(jumps).toBe(24)
  await expect(page.locator('#modal h2')).toHaveText('요약 여행 완주')
  await page.click('#final')
  await expect(page.locator('.stamp.got')).toHaveCount(25)
  expect(await page.evaluate(() => window.trip.done && window.trip.position === window.route.total)).toBe(
    true,
  )
  await page.click('#close')
  await mode(page)
  expect(await position(page)).toBe(0)
  await expect(page.locator('#count')).toHaveText('0')
  await mode(page)
  await expect(page.locator('#count')).toHaveText('25')
  await page.click('#settings')
  await page.click('#clear')
  await page.click('#confirm')
  expect(await position(page)).toBe(0)
  await expect(page.locator('#count')).toHaveText('0')
})

test('한강 북단은 별도 320 m, 광나루와 합쳐 인증 1곳이며 수집 날짜는 독립이다', async ({ page }) => {
  test.setTimeout(180000)
  await page.setViewportSize({ width: 390, height: 760 })
  await mode(page)
  const main = await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    for (let i = 0; i < 3000 && t.count < 3; i++) t.tick(0.125)
    t.pause()
    return [t.position, t.got(0), t.got(1), t.got(2)]
  })
  await page.click('#book')
  await expect(page.locator('#mission')).toContainText('3 / 25')
  await page.click('#northStamp')
  await expect(page.locator('#chooseCenter')).toHaveValue('3')
  await expect(page.locator('#centerMap')).toHaveAttribute(
    'href',
    './accuracy.html?directory&ttukseom&offline',
  )
  await expect(page.locator('#centerPickup')).toContainText('본선 위치')
  await page.click('#visitCenter')
  await page.waitForURL(/ttukseom/)
  await loaded(page)
  await expect(page.locator('#distanceTotal')).toHaveText('북단 320 m')
  await expect(page.locator('#km')).toHaveText('0.000')
  await expect(page.locator('#count')).toHaveText('3')
  expect(await page.evaluate(() => window.trip.next.at - window.trip.position)).toBeCloseTo(320)
  const travel = async (m: number) =>
    page.evaluate((m) => {
      const t = window.trip
      t.mode(true, true)
      for (let i = 0; i < 2500 && t.position - t.departure < m; i++)
        if (t.tick(0.125).skipped) throw Error('북단 순간 이동')
      t.pause()
      return t.travelled
    }, m)
  expect(await travel(109)).toBeGreaterThanOrEqual(109)
  await page.reload()
  await loaded(page)
  const after = await page.evaluate(() => [window.trip.position - window.trip.departure, window.trip.earned])
  expect(after[0]).toBeGreaterThanOrEqual(109)
  expect(after[0]).toBeLessThan(110)
  expect(after[1]).toBe(0)
  await page.click('#leave')
  await page.locator('#chooseCenter').waitFor()
  await expect(page.locator('#visitCenter')).toContainText('북단 이어가기')
  await expect(page.locator('#mission')).toContainText('3 / 25')
  await expect(page.locator('#northStamp')).not.toHaveClass(/got/)
  await page.click('#visitCenter')
  await page.waitForURL(/ttukseom/)
  await loaded(page)
  expect(await page.evaluate(() => window.trip.position - window.trip.departure)).toBeCloseTo(after[0], 3)
  await travel(279)
  for (const [width, height] of [
    [320, 568],
    [1024, 600],
    [390, 760],
  ]) {
    await page.setViewportSize({ width, height })
    await expect(page.locator('#target strong')).toHaveText('뚝섬전망콤플렉스')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const label = document.querySelector('#target span')!.getBoundingClientRect()
          if (!label.width || label.left < 4 || label.right > innerWidth - 4) return false
          return ['#course', '#leave', '#map'].every((selector) => {
            const box = document.querySelector(selector)!.getBoundingClientRect()
            return (
              !box.width ||
              label.top >= box.bottom ||
              label.left >= box.right ||
              label.bottom <= box.top ||
              label.right <= box.left
            )
          })
        }),
      )
      .toBe(true)
  }
  await travel(316)
  await page.click('#walk')
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('뚝섬 스탬프 획득')
  await expect(page.locator('.northAward .seal')).toHaveAttribute('data-design', '4')
  expect(await page.evaluate(() => window.trip.travelled)).toBeCloseTo(320, 1)
  const receipt = await page.evaluate(() => window.trip.got(0))
  await page.click('#final')
  await page.locator('#chooseCenter').waitFor()
  await loaded(page)
  expect(
    await page.evaluate(() => {
      const t = window.trip
      return [t.position, t.got(0), t.got(1), t.got(2), t.northDate, t.credited, t.collected]
    }),
  ).toEqual([...main, receipt, 4, 4])
  await expect(page.locator('#northStamp')).toHaveClass(/got/)
  await expect(page.locator('.stamp').nth(4)).not.toHaveClass(/got/)
  await page.click('#close')
  const result = await page.evaluate(() => {
    const t = window.trip
    t.mode(true, true)
    for (let i = 0; i < 2500 && t.count < 4; i++) t.tick(0.125)
    const bank = [t.credited, t.collected]
    for (let i = 0; i < 9000 && !t.done; i++) t.tick(0.125)
    t.pause()
    return [...bank, t.credited, t.collected]
  })
  expect(result).toEqual([4, 5, 25, 26])
  await page.reload()
  await loaded(page)
  await page.click('#book')
  await expect(page.locator('.stamp.got')).toHaveCount(26)
  await expect(page.locator('#mission')).toContainText('25 / 25')
  await page.click('#northLink')
  await page.click('#visitCenter')
  await page.waitForURL(/ttukseom/)
  await loaded(page)
  expect(await page.evaluate(() => window.trip.browsing)).toBe(true)
  await travel(315)
  await page.click('#auto')
  await expect(page.locator('#modal h2')).toHaveText('다시 방문했어요')
  await page.click('#final')
  await page.locator('#chooseCenter').waitFor()
  expect(await page.evaluate(() => [window.trip.northDate, window.trip.collected])).toEqual([receipt, 26])
  await page.click('#close')
  await mode(page)
  await expect(page.locator('#count')).toHaveText('0')
  await mode(page)
  await expect(page.locator('#count')).toHaveText('26')
  await page.click('#settings')
  await page.click('#clear')
  await page.click('#confirm')
  await expect(page.locator('#count')).toHaveText('0')
  await page.reload()
  await loaded(page)
  expect(await page.evaluate(() => window.trip.collected)).toBe(0)
})

test('수첩에서 인증센터 26곳의 등록지와 수집 위치를 모바일로 확인한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await expect(page.locator('#book .total')).toHaveText('/ 26')
  await page.click('#book')
  await expect(page.locator('#collection')).toHaveAttribute('max', '26')
  await expect(page.locator('#centerGuide summary')).toContainText('유인 6 · 무인 20')
  await page.click('#centerGuide summary')
  await expect(page.locator('#chooseCenter option')).toHaveCount(26)
  const cards = page.locator('.stamp')
  await expect(cards.nth(1)).toContainText('서울 · 21 km')
  await expect(cards.nth(23)).toContainText('함안 · 537 km')
  await page.selectOption('#chooseCenter', '6')
  await expect(page.locator('#centerNote')).toContainText('양평군립미술관')
  for (const [index, province, marker, note] of [
    [0, '인천광역시 서구', 10.91, '본선에서 이 지점'],
    [1, '서울특별시 강서구', 20545.82, '본선에서 이 지점'],
    [13, '충청북도 괴산군', 248192.51, '약 70 m'],
    [22, '경상남도 창녕군', 458854.08, '약 152 m'],
    [23, '경상남도 함안군', 513894.71, '본선에서 이 지점'],
    [25, '부산광역시 사하구', 603670.42, '본선에서 이 지점'],
  ] as const) {
    await page.selectOption('#chooseCenter', String(index))
    await expect(page.locator('#registration')).toContainText(province)
    await expect(page.locator('#serviceHours')).toBeVisible({ visible: index === 0 || index === 25 })
    await expect(page.locator('#centerPickup')).toContainText(note)
    await expect(page.locator('#centerMap')).toHaveAttribute(
      'href',
      './accuracy.html?m=' + marker.toFixed(2) + '&offline',
    )
    expect(await page.locator('#modal').evaluate((m) => m.scrollWidth - m.clientWidth)).toBeLessThanOrEqual(1)
  }
  await expect(page.locator('#centerDistance')).toContainText('633.00 km')
  await expect(page.locator('#count')).toHaveText('0')
})

test('팔당대교와 행촌교차로는 통과 안내만 나오고 스탬프 순번은 유지한다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 620 })
  for (const [m, place, next, number] of [
    [74165.4, '팔당대교', '능내역', 4],
    [243106.99, '행촌교차로', '이화령휴게소', 12],
  ] as const) {
    await page.goto('/?inspect&offline&tour=' + (m - 1))
    await loaded(page)
    await page.click('#auto')
    await expect(page.locator('#toast')).toContainText(place)
    await expect(page.locator('#toast')).toContainText('본선 스탬프 없음')
    await expect(page.locator('#toast')).toBeInViewport({ ratio: 1 })
    expect(await page.evaluate(() => [window.trip.next.name, window.trip.count, window.trip.earned])).toEqual(
      [next, number, 0],
    )
  }
})

test('인증센터 링크에서 도장을 선택해 수집 지점 앞을 둘러보고 원래 여행으로 돌아간다', async ({ page }) => {
  await page.goto('/?inspect&passport=23&offline')
  await loaded(page)
  await expect(page.locator('#chooseCenter')).toHaveValue('22')
  await expect(page.locator('#centerDistance')).toContainText('477.92 km')
  await expect(page.locator('#centerOffset')).toContainText('138.7 m')
  await expect(page.locator('#registration')).toContainText('창녕군 이방면')
  await page.click('#visitCenter')
  expect(await position(page)).toBeCloseTo(458854.08 - 63)
  await expect(page.locator('#leave')).toBeVisible()
  await expect(page).not.toHaveURL(/passport/)
  await page.click('#leave')
  expect(await position(page)).toBe(0)
  await expect(page.locator('#count')).toHaveText('0')
})

test('두 경유지 전후의 직전 버전 진행 기록은 위치와 다음 인증센터를 유지한다', async ({ page }) => {
  const mismatches = await page.evaluate(() => {
    const { trip: t, route } = window
    const failures = []
    for (const s of route.stations)
      for (const difference of [-0.01, 0, 0.01]) {
        const position = Math.min(route.total, s.at + difference)
        const passed = route.stations.filter((st) => st.at <= position)
        const stamps = passed.map((_, i) => new Date(Date.UTC(2025, 9, i + 1, 6)).toISOString())
        localStorage.setItem(
          'realtour.v1.full',
          JSON.stringify({ routeVersion: 7, position, stamps, elapsed: 700, travelled: 1234 }),
        )
        t.resume()
        const count = passed.filter((st) => st.stamp).length
        if (
          t.position !== position ||
          t.count !== count ||
          t.earned !== count ||
          t.next !== route.stamps[count] ||
          Object.keys(t.previousWaypoints).length !== passed.length - count ||
          passed.some((st, i) => (st.stamp ? t.dateFor(st) : t.previousWaypoints[st.name]) !== stamps[i])
        )
          failures.push(position)
      }
    return failures
  })
  expect(mismatches).toEqual([])
})

test('전체 도안은 원본 26개와 올바른 등록지를 열고 v8 도장 25개와 날짜를 유지한다', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 750 })
  const dates = await page.evaluate(() => {
    const dates = window.route.stamps.map((_, i) => new Date(Date.UTC(2026, 8, i + 1, 4)).toISOString())
    localStorage.setItem(
      'realtour.v1.full',
      JSON.stringify({
        routeVersion: 8,
        position: window.route.total,
        elapsed: 507,
        travelled: 400000,
        stamps: dates,
      }),
    )
    window.trip.resume()
    window.trip.save()
    return dates
  })
  await page.goto('/?passport=art&offline&inspect')
  await loaded(page)
  await expect(page.locator('#patternView')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#mission')).toContainText('25 / 25')
  await expect(page.locator('.stamp.got')).toHaveCount(25)
  await expect(page.locator('#northStamp')).not.toHaveClass(/got/)
  expect(await page.evaluate(() => window.route.catalog.map((s) => window.trip.dateFor(s) ?? null))).toEqual([
    ...dates.slice(0, 3),
    null,
    ...dates.slice(3),
  ])
  const cards = page.locator('.stamps.designs .stamp')
  expect(
    await cards.evaluateAll((nodes) =>
      nodes.every(
        (el) =>
          getComputedStyle(el.querySelector('.seal')!).opacity === '1' &&
          getComputedStyle(el.querySelector('image')!).filter === 'none',
      ),
    ),
  ).toBe(true)
  await expect(cards).toHaveCount(26)
  for (const [i, code, name] of [
    [3, 4, '뚝섬전망콤플렉스'],
    [15, 24, '상주상풍교'],
    [16, 25, '상주보'],
    [25, 34, '낙동강하굿둑'],
  ] as const) {
    await cards.nth(i).click()
    await expect(page.locator('#chooseCenter option:checked')).toContainText(name)
    await expect(page.locator('#centerSample image')).toHaveAttribute(
      'href',
      './stamps/stamp_img' + String(code).padStart(2, '0') + '.png',
    )
    await expect(page.locator('#visitCenter')).toBeInViewport()
    expect(
      await page.evaluate(() => [window.trip.browsing, window.trip.earned, window.trip.collected]),
    ).toEqual([false, 25, 25])
  }
  await page.click('#collectionView')
  await expect(page.locator('#northStamp .seal')).toHaveCSS('opacity', '0.32')
  await expect(page.locator('.stamp.got .seal').first()).toHaveCSS('opacity', '1')
  await expect(page.locator('#collection')).toHaveAttribute('value', '25')
  expect(await position(page)).toBeCloseTo(603670.42)
})

test('27개였던 옛 수첩은 센터별 날짜와 두 경유 기록을 따로 보존한다', async ({ page }) => {
  const dates = Array.from({ length: 27 }, (_, i) => new Date(Date.UTC(2026, 7, i + 1, 3)).toISOString())
  await page.evaluate((dates) => {
    localStorage.setItem(
      'realtour.v1.full',
      JSON.stringify({
        routeVersion: 7,
        position: window.route.total,
        elapsed: 127,
        travelled: 603670.42,
        stamps: dates,
      }),
    )
    window.trip.resume()
    window.trip.save()
    window.trip.resume()
  }, dates)
  await page.reload()
  await loaded(page)
  const saved = await page.evaluate(() => {
    const t = window.trip
    return {
      version: JSON.parse(localStorage.getItem('realtour.v1.full')!).routeVersion,
      position: t.position,
      earned: t.earned,
      done: t.done,
      dates: window.route.stamps.map((_, i) => t.got(i)),
      waypoints: t.previousWaypoints,
    }
  })
  expect(saved).toEqual({
    version: 8,
    position: 603670.42,
    earned: 25,
    done: true,
    dates: dates.filter((_, i) => i !== 4 && i !== 13),
    waypoints: { 팔당대교: dates[4], 행촌교차로: dates[13] },
  })
  await page.click('#book')
  await expect(page.locator('.stamp.got')).toHaveCount(25)
  await expect(page.locator('#waypoints small')).toHaveCount(2)
  await expect(page.locator('#waypoints small').first()).toContainText('이전 경유 기록')
})

test('옛 경로의 스탬프와 중간 진행률, 도착 기록을 새 좌표로 옮긴다', async ({ page }) => {
  const saved = await page.evaluate(() => {
    const t = window.trip,
      route = window.route
    return [
      [1, 37413.56, 3],
      [2, 103600.86, 7],
      [1, 598122.62, 27],
      [1, (37413.56 + 57049.74) / 2, 3],
      [3, 408800.265, 22],
      [3, 458272.05, 24],
      [3, 603088.39, 27],
      [2, 425374.09, 23],
      [3, 408120, 22],
      [4, 243000, 13],
      [4, 247925, 14],
      [5, 224880, 12],
      [5, 225350, 12],
      [5, 225735, 12],
      [5, 603164.97, 27],
      [6, 271387, 16],
      [6, 273102.956, 16],
      [6, 274705.067, 16],
      [6, 300890.11, 17],
      [6, 603439.29, 27],
    ].map(([routeVersion, position, count]) => {
      const stamps = route.stations.slice(0, count).map(() => new Date(0).toISOString())
      localStorage.setItem(
        'realtour.v1.full',
        JSON.stringify({ routeVersion, position, elapsed: 42, travelled: 28, stamps }),
      )
      t.resume()
      return [t.position, t.earned, t.count, t.elapsed, t.travelled, +t.done]
    })
  })
  expect(saved[0]).toEqual([33718.93, 3, 3, 42, 28, 0])
  expect(saved[1]).toEqual([103629.22, 6, 6, 42, 28, 0])
  expect(saved[2]).toEqual([603670.42, 25, 25, 42, 28, 1])
  const middle = await page.evaluate(() => (window.route.stations[2].at + window.route.stations[3].at) / 2)
  expect(saved[3][0]).toBeCloseTo(middle)
  expect(saved[3][1]).toBe(3)
  expect(saved[4]).toEqual([409382.296, 20, 20, 42, 28, 0])
  expect(saved[5]).toEqual([458854.08, 22, 22, 42, 28, 0])
  expect(saved[6]).toEqual([603670.42, 25, 25, 42, 28, 1])
  expect(saved[7]).toEqual([425956.13, 21, 21, 42, 28, 0])
  expect(saved[8][0]).toBeCloseTo(408625.454)
  expect(saved[9]).toEqual([243274.325, 12, 12, 42, 28, 0])
  expect(saved[10]).toEqual([248199.325, 13, 13, 42, 28, 0])
  expect(saved[11]).toEqual([224880, 11, 11, 42, 28, 0])
  expect(saved[12][0]).toBeCloseTo(225350 + (274.325 * (225350 - 225017.395)) / 705.558)
  expect(saved[13]).toEqual([226009.325, 11, 11, 42, 28, 0])
  expect(saved[14]).toEqual([603670.42, 25, 25, 42, 28, 1])
  expect(saved[15]).toEqual([271387, 14, 14, 42, 28, 0])
  expect(saved[16][0]).toBeCloseTo((271500.845 + 274936.196) / 2)
  expect(saved[17]).toEqual([274936.196, 14, 14, 42, 28, 0])
  expect(saved[18]).toEqual([301121.23, 15, 15, 42, 28, 0])
  expect(saved[19]).toEqual([603670.42, 25, 25, 42, 28, 1])
})

test('공식 구간 경계와 중심선을 왕복 변환하고 표시 설정을 저장한다', async ({ page }) => {
  const result = await page.evaluate(() => {
    const r = window.route
    let error = 0
    for (let i = 0; i < 6330; i++) {
      const k = i * 0.1
      error = Math.max(error, Math.abs(r.guide(r.fromGuide(k)) - k))
    }
    return { error, edges: [-1, 0, 21, 77, 209, 309, 633, 640].map((k) => r.fromGuide(k)) }
  })
  expect(result.error).toBeLessThan(0.000001)
  expect(result.edges).toEqual([0, 0, 20545.82, 74165.4, 202875.06, 301121.23, 603670.42, 603670.42])
  await expect(page.locator('#distanceTotal')).toHaveText('안내 633 km')
  await page.click('#settings')
  await page.click('#centreline')
  await page.keyboard.press('Escape')
  await expect(page.locator('#distanceTotal')).toHaveText('중심선 603.670 km')
  await page.reload()
  await loaded(page)
  await expect(page.locator('#distanceTotal')).toHaveText('중심선 603.670 km')
  await page.click('#course')
  await expect(page.locator('#accuracy')).toHaveAttribute('href', './accuracy.html?m=0.00&offline')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 320, height: 625 })
  await page.evaluate(() => window.trip.browse(590805.031))
  await expect(page.locator('#km')).toHaveText('590.805')
  expect(await page.locator('.km').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
})

test('강변대로의 차량은 카메라에 보이는 차로에서 움직이고 움직임 줄이기에 반응한다', async ({ page }) => {
  await page.evaluate(() => {
    window.trip.browse(388671.129)
    window.world.setView(0)
    window.world.look(1.09, 0.15)
  })
  await page.waitForFunction(() => window.world['vehicles'].count > 0)
  const cars = await page.evaluate(() => {
    const cars = window.world['vehicles']
    return cars['pool'].slice(0, cars.count).map((p) => [p.id, p.metres])
  })
  expect(cars.length).toBeLessThanOrEqual(15)
  await page.waitForFunction((snapshot) => {
    const cars = window.world['vehicles']
    return cars['pool']
      .slice(0, cars.count)
      .some((p) => snapshot.some(([id, m]) => id === p.id && p.metres > m + 0.3))
  }, cars)
  await page.click('#settings')
  await page.click('#quality')
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () =>
      !window.world['quality'] && window.world['vehicles'].count > 0 && window.world['vehicles'].count <= 5,
  )
  await page.click('#settings')
  await page.click('#still')
  await page.keyboard.press('Escape')
  await page.waitForFunction(
    () => !window.world['vehicles'].root.visible && window.world['vehicles'].count === 0,
  )
  await page.click('#settings')
  await page.click('#still')
  await page.keyboard.press('Escape')
  await page.waitForFunction(() => window.world['vehicles'].count > 0)
  expect(await position(page)).toBe(388671.129)
})

test('구포역의 고가 아래에서는 버드뷰 카메라도 상판 밑으로 내려간다', async ({ page }) => {
  await page.evaluate(() => {
    window.trip.browse(590805.031)
    window.world.setView(2)
  })
  await page.waitForFunction(() => window.world['prev'] === 590805.031)
  const { ceiling, eye } = await page.evaluate(() => {
    const w = window.world,
      m = window.trip.position
    return {
      ceiling: w['scenery']!.ground.headroom(m),
      eye: w['camera'].position.y - w['local'].position.y - window.route.frame(m).p.y,
    }
  })
  expect(ceiling).toBeGreaterThan(6)
  expect(ceiling).toBeLessThan(12)
  expect(eye).toBeGreaterThan(2.2)
  expect(eye).toBeLessThanOrEqual(ceiling + 0.04)
})

test('입체 교차 8곳 모두 상판과 아래 길이 함께 보이고 버드뷰가 내려온다', async ({ page }) => {
  await page.click('#book')
  const layers = await page.evaluate(async () => {
    const { world: w, route: r } = window
    const results = []
    w.setView(2)
    for (const [over, under] of r.overpasses) {
      const p = r.pos(under)
      await r.atlas.prepare(p.x, p.z)
      w.render(under, true, 0, 0, 2.7, 0, false)
      const g = w['scenery']!.ground
      const seen = (s: number) => w['chunks'].has(Math.floor(s / 64))
      const eye = w['camera'].position.y - w['local'].position.y - p.y
      results.push({
        over,
        under,
        eye,
        roof: g.headroom(under),
        wet: g.shelter(under),
        count: w['chunks'].size,
        both: seen(under) && seen(over),
        rise: r.pos(over).y - p.y,
        clearPier: r.pierClear(over),
      })
      await new Promise(requestAnimationFrame)
    }
    return results
  })
  expect(layers).toHaveLength(8)
  for (const p of layers) {
    const context = JSON.stringify(p)
    expect(p.both, context).toBe(true)
    expect(p.clearPier, context).toBe(false)
    expect(p.rise, context).toBeGreaterThan(5)
    expect(p.wet, context).toBeGreaterThan(0.43)
    expect(p.roof, context).toBeLessThan(p.rise - 1)
    expect(p.eye, context).toBeGreaterThan(2.2)
    expect(p.eye, context).toBeLessThanOrEqual(p.rise - 1.2)
    expect(p.count, context).toBeLessThan(19)
  }
})
test.describe('휴대폰', () => {
  test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })
  test('세로 화면에서 아라뱃길을 옆으로 봐도 자전거가 시야 안에 있다', async ({ page }) => {
    await page.evaluate(() => window.trip.browse(4484))
    await page.waitForFunction(() => window.world['prev'] === 4484)
    const limits = await page.evaluate(() => {
      const w = window.world
      const positions = []
      const m = 4484,
        frame = window.route.frame(m)
      for (const view of [1, 2]) {
        w.setView(view)
        for (const angle of [-1.52, -1.15, 0, 1.15, 1.52]) {
          w.look(angle, 0)
          w.render(m, true, 0, 0, 3, 1, false)
          for (const along of [-1.02, 0, 1.02]) {
            const p = w['rider'].root.position.clone().addScaledVector(frame.f, along)
            p.y += along === 0 ? 1.73 : 0.33
            const point = p.add(w['local'].position).project(w['camera'])
            positions.push(Math.max(Math.abs(point.x), Math.abs(point.y)))
          }
        }
      }
      return Math.max(...positions)
    })
    expect(limits).toBeLessThan(0.96)
  })

  test('아래로 번갈아 당겨서 걷고, 회전 후 자전거 타기', async ({ page }) => {
    const cdp = await page.context().newCDPSession(page)
    const swipe = async (side: number, down = true) => {
      const pad = await page.locator('.pad[data-step="' + side + '"]').boundingBox()
      if (!pad) throw new Error('Touch target missing')
      const x = pad.x + pad.width * 0.5
      const touch = async (type: 'touchStart' | 'touchMove' | 'touchEnd', fraction: number) => {
        const y = pad.y + pad.height * (down ? fraction : 1 - fraction)
        await cdp.send('Input.dispatchTouchEvent', {
          type,
          touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }],
        })
      }
      await touch('touchStart', 0.1)
      await touch('touchMove', 0.54)
      await touch('touchMove', 0.94)
      await touch('touchEnd', 0.94)
    }
    await expect(page.locator('#target')).toBeVisible()
    await page.tap('#walk')
    await swipe(-1, false)
    expect(await position(page)).toBe(0)
    await swipe(-1)
    await swipe(-1)
    await page.waitForFunction(() => window.trip.position > 0 && window.trip.speed === 0)
    expect(await position(page)).toBeLessThan(1.11)
    expect(await page.evaluate(() => window.trip.last)).toBe(-1)
    await swipe(1)
    await page.waitForFunction(() => window.trip.last === 1)
    await page.setViewportSize({ width: 844, height: 390 })
    await page.tap('#bike')
    const before = await position(page)
    await swipe(-1)
    await swipe(1)
    await page.waitForFunction((saved) => window.trip.position > saved + 4, before)
    await page.tap('#view')
    await page.tap('#sights')
    await page.locator('[data-place]').last().tap()
    await expect(page.locator('#leave')).toBeVisible()
    await page.tap('#leave')
    expect(await position(page)).toBeLessThan(20)
  })
})

test('스탬프 진입로와 지도상의 부스, 보행로, 주차 구획이 보이고 도로와 겹치지 않는다', async ({ page }) => {
  for (const i of [4, 13, 14, 23, 2, 3, 16]) {
    await page.evaluate((i) => window.trip.browse(window.route.stations[i].at - 13), i)
    await page.waitForFunction(
      (i) => Math.abs(window.world['prev'] - (window.route.stations[i].at - 13)) < 0.05,
      i,
    )
    const details = await page.evaluate((i) => {
      const { at, name, pos } = window.route.stations[i]
      const { root, ground: g } = window.world['scenery']!
      const booth = root.getObjectByName('booth:' + name)
      const sign = root.getObjectByName('stamp-sign:' + name)
      const areas = root.getObjectByName('야외 구역')
      const p = booth?.position.clone().add(root.position)
      return {
        sign: !!sign,
        booth: !!p,
        occupied: p && g.connections.occupies(p.x, p.z, 1.25),
        shift: p && Math.hypot(p.x - pos[0], p.z - pos[1]),
        height: p && p.y - window.route.elevation(at),
        polygons: areas?.userData.areas,
        cars: areas?.userData.cars,
        trail: !!root.getObjectByName('주변 보행로·자전거길'),
      }
    }, i)
    expect(details.sign).toBe([4, 13, 14, 23].includes(i))
    expect(details.booth).toBe(i !== 4)
    if (i === 4) continue
    expect(details.occupied).toBe(false)
    expect(details.shift).toBeLessThan(i === 16 ? 6.4 : 0.05)
    if (i === 14) expect(Math.abs(details.height!)).toBeLessThan(1)
    if (i === 2 || i === 3) {
      expect(details.polygons).toBeGreaterThan(0)
      expect(details.trail).toBe(true)
      expect(details.cars).toBeLessThanOrEqual(168)
    }
  }
})

test('여의도 대형 주차장은 구획을 유지하고 시야와 거리에 맞는 차체만 그린다', async ({ page }) => {
  const visits = []
  for (const m of [36500, 36632, 36500]) {
    await page.evaluate((m) => window.trip.browse(m), m)
    await page.waitForFunction((m) => window.world['prev'] === m, m)
    visits.push(
      await page.evaluate(() => {
        const w = window.world,
          { root, ground } = w['scenery']!
        const camera = w['camera'],
          p = root.position.clone(),
          matrix = camera.matrixWorld.clone()
        const near: string[] = [],
          far: string[] = []
        let visible = 0,
          wheels = 0,
          gap = 0,
          occupies = 0
        root.traverse((o) => {
          const obj = o as import('three').InstancedMesh
          if (!obj.isInstancedMesh || !obj.geometry.hasAttribute('axle')) return
          const low = obj.geometry.index!.count < 600
          for (let i = 0; i < obj.instanceMatrix.count; i++) {
            obj.getMatrixAt(i, matrix)
            p.setFromMatrixPosition(matrix).add(root.position)
            const key = [p.x, p.z].map((v) => v.toFixed(2)).join('/')
            ;(low ? far : near).push(key)
            if (!low) continue
            const q = ground.near(p.x, p.z)
            if (q.closest && q.distance < window.route.half(q.closest.station) + 2.6) occupies++
            const center = p.clone().add(w['local'].position)
            if (i < obj.count && center.distanceTo(camera.position) < 53.99)
              throw Error('Far car in near layer')
            center.y += 0.85
            center.project(camera)
            if (i < obj.count && center.z < 1 && Math.abs(center.x) < 1 && Math.abs(center.y) < 1) visible++
            for (const side of [-0.8, 0.8])
              for (const z of obj.geometry.index!.count === 158 * 3 ? [-1.38, 1.67] : [-1.19, 1.35]) {
                const wheel = p.clone().set(side, 0, z).applyMatrix4(matrix).add(root.position)
                gap = Math.max(gap, Math.abs(wheel.y - 0.032 - ground.onMesh(wheel.x, wheel.z)))
                wheels++
              }
          }
        })
        return { near: near.sort(), far: far.sort(), occupies, visible, wheels, gap }
      }),
    )
  }
  for (const p of visits) {
    expect(p.near).toEqual(p.far)
    expect(p.occupies).toBe(0)
    expect(p.gap).toBeLessThan(0.085)
    expect(p.wheels).toBeGreaterThan(100)
    expect(new Set(p.near).size).toBe(p.near.length)
  }
  expect(visits[0].visible).toBeGreaterThan(6)
  expect(visits[0].near).toEqual(visits[2].near)
  expect(visits[0].near.filter((k) => visits[1].near.includes(k)).length).toBeGreaterThan(20)
})

test('지도상의 쉼터와 지하통로가 길에 맞고 건물별 재질 정보가 보존된다', async ({ page }) => {
  const markers = [
    25242, 25834, 26751, 28138, 29007, 31099, 32822, 36246, 42122, 43172, 44633, 48001, 53399, 57811, 58630,
  ]
  const visited: number[] = []
  for (const m of markers) {
    await page.evaluate((m) => window.trip.browse(m), m)
    await page.waitForFunction((m) => Math.abs(window.world['prev'] - m) < 0.05, m)
    const stats = await page.evaluate(() => {
      const s = window.world['scenery']!
      const tunnels = s.ground.passages['sites'].map(({ way, x, z, r, dx, dz, base }) => {
        let obstruction = -Infinity
        for (let d = -0.38; d <= 4.86; d += 0.16)
          for (let u = -r; u <= r; u += 0.17) {
            const y = s.ground.onMesh(x + dx * d + dz * u, z + dz * d - dx * u)
            obstruction = Math.max(obstruction, y - base)
          }
        return { way, visible: !!s.root.getObjectByName('나들목:' + way), obstruction }
      })
      const seats = window.world['local'].getObjectByName('한강 전망쉼터')?.userData.seats
      return { tunnels, seats }
    })
    expect(stats.tunnels.length).toBeGreaterThan(0)
    for (const t of stats.tunnels) {
      expect(t.visible).toBe(true)
      expect(t.obstruction).toBeLessThan(-0.04)
      visited.push(t.way)
    }
    if (m === 28138 || m === 29007) expect(stats.seats).toBe(8)
  }
  expect(new Set(visited).size).toBe(15)
  await page.evaluate(() => window.trip.browse(103840))
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 103840) < 0.05)
  const panels = await page.evaluate(() => {
    const out: number[][] = []
    window.world['scenery']!.root.traverse((o) => {
      const a = (o as import('three').Mesh).geometry?.attributes
      if (a?.shell)
        out.push([
          a.position.count,
          a.shell.count,
          a.normal.count,
          a.color.count,
          a.shell.itemSize,
          a.shell.array.BYTES_PER_ELEMENT,
          a.normal.array.BYTES_PER_ELEMENT,
        ])
    })
    return out
  })
  expect(panels.length).toBeGreaterThan(1)
  for (const a of panels) expect(a).toEqual([a[0], a[0], a[0], a[0], 4, 2, 1])
})

test('가로수와 지형을 가까운 타일에 한정하고 마른 노면에서 반사 버퍼를 해제한다', async ({ page }) => {
  await page.evaluate(() => {
    window.trip.browse(54274)
    window.world.pavement.enabled = true
  })
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 54274) < 0.05)
  const details = await page.evaluate(() => {
    const w = window.world,
      g = w['scenery']!.ground,
      stems = g.planted
    let selected = 0,
      duplicates = 0,
      geometry: Record<string, number | boolean> = {}
    for (const tile of window.route.atlas.local) {
      if (!tile.treeSurvey) continue
      for (const tree of tile.treeSurvey.near(g.origin.x, g.origin.z, 375)) {
        if (stems.near(tree.x, tree.z, 0.12)) selected++
        if (stems.near(tree.x, tree.z, 0.12) && g.connections.occupies(tree.x, tree.z, 0.46)) duplicates++
      }
    }
    w['scenery']!.root.traverse((o) => {
      const obj = o as import('three').BatchedMesh
      const a = obj.geometry?.attributes
      if (!a?.groundData) return
      if (
        a.normal.array.BYTES_PER_ELEMENT !== 1 ||
        !a.normal.normalized ||
        a.color.array.BYTES_PER_ELEMENT !== 1 ||
        !a.color.normalized
      )
        throw Error('Unpacked terrain ' + o.name)
      if (o.name !== 'terrain') return
      geometry = {
        size: a.position.count,
        normal: a.normal.array.BYTES_PER_ELEMENT,
        norm: a.normal.normalized,
        uv: !!a.uv,
        batched: !!obj.isBatchedMesh,
        frustum: !!obj.perObjectFrustumCulled,
        patches: obj.instanceCount ?? 0,
      }
    })
    // The two mapped plane trees near the turn once put branches at
    // eye level. Check the actual instanced meshes of both detail levels.
    const center = window.route.pos(54284)
    const point = center.clone(),
      matrix = w['camera'].matrixWorld.clone()
    let hits = 0,
      minClearance = Infinity
    w['local'].traverse((o) => {
      const tree = o as import('three').InstancedMesh<
        import('three').BufferGeometry,
        import('three').MeshStandardMaterial
      >
      if (!tree.isInstancedMesh || !tree.material.alphaTest || !tree.material.name.startsWith('plane_'))
        return
      const position = tree.geometry.attributes.position
      for (let i = 0; i < tree.instanceMatrix.count; i++) {
        tree.getMatrixAt(i, matrix)
        point.setFromMatrixPosition(matrix).add(tree.parent!.position)
        if (Math.hypot(point.x - center.x, point.z - center.z) > 16) continue
        for (let j = 0; j < position.count; j++) {
          point.fromBufferAttribute(position, j).applyMatrix4(matrix).add(tree.parent!.position)
          if (Math.hypot(point.x - center.x, point.z - center.z) < 2.1) {
            hits++
            minClearance = Math.min(minClearance, point.y - center.y)
          }
        }
      }
    })
    return {
      hits,
      minClearance,
      selected,
      count: stems.count,
      duplicates,
      geometry,
      multi: w['multiDraw'],
      high: w.lights.high,
      allocated: w.pavement['mirror']['allocated'],
    }
  })
  expect(details.selected).toBeGreaterThan(60)
  expect(details.selected).toBe(details.count)
  expect(details.duplicates).toBe(0)
  expect(details.hits).toBeGreaterThan(0)
  expect(details.minClearance).toBeGreaterThan(3)
  expect(details.geometry).toMatchObject({
    normal: 1,
    norm: true,
    uv: false,
    batched: details.multi,
    frustum: details.multi,
  })
  if (details.multi) expect(details.geometry.patches).toBeGreaterThan(70)
  expect(details.allocated).toBe(details.high)
  await page.evaluate(() => {
    window.world.pavement.enabled = false
    window.trip.browse(0)
  })
  await page.waitForFunction(() => window.world['prev'] === 0)
  expect(
    await page.evaluate(() => [
      window.world.pavement['mirror']['allocated'],
      window.world['scenery']!.ground.planted.count,
    ]),
  ).toEqual([false, 0])
})

test('근거리 공공시설과 원거리 수목은 각각 진입로와 그림자 지도를 고려한다', async ({ page }) => {
  await page.evaluate(() => window.trip.browse(45320))
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 45320) < 0.05)
  const found = await page.evaluate(() => {
    const w = window.world,
      g = w['scenery']!.ground,
      lights = w.lights.surfaceSun.uniforms
    const m = w['motes'].material,
      water = w['water']
    let apron = 0,
      groups = 0,
      cast = 0
    const keys = new Set<number>()
    w['scenery']!.root.traverse((o) => {
      if (o.name === '공공자전거 거치대 바닥') apron++
      const mesh = o as import('three').Mesh
      const geo = mesh.geometry as import('three').InstancedBufferGeometry | undefined
      if (!geo?.attributes.stem) return
      groups++
      const { stem, crown } = geo.attributes
      keys.add((stem.array.byteLength + crown.array.byteLength) / geo.instanceCount)
      if (
        mesh.castShadow &&
        mesh.customDepthMaterial &&
        !Array.isArray(mesh.material) &&
        mesh.material.shadowSide === 2
      )
        cast++
    })
    const site = g.city.find((x) => x.id === 4940)!
    return {
      apron,
      groups,
      cast,
      bytes: [...keys],
      kind: site.kind,
      reserved: g.reserved(site.x, site.z, 0),
      road: g.connections.occupies(site.x, site.z, site.radius),
      shadow:
        !!lights.innerDepth.value &&
        !!lights.outerDepth.value &&
        m.uniforms.innerDepth === water.uniforms.innerDepth &&
        m.uniforms.outerDepth === lights.outerDepth,
    }
  })
  expect(found).toMatchObject({
    apron: 1,
    bytes: [12],
    kind: 'rental',
    reserved: true,
    road: false,
    shadow: true,
  })
  expect(found.groups).toBeGreaterThan(2)
  expect(found.cast).toBeGreaterThan(0)
  await page.evaluate(() => window.trip.browse(52898))
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 52898) < 0.05)
  expect(await page.evaluate(() => window.world['scenery']!.ground.city.map((x) => x.id))).toContain(292569)
})

test('봉안터널 점등 시 같은 재질 셰이더를 재사용하고 터널 밖에서 소등한다', async ({ page }) => {
  const results = await page.evaluate(async () => {
    const { world: w, route, trip } = window
    const r = w['renderer'],
      entry = route.pos(78690)
    await route.atlas.neighbourhood(entry.x, entry.z)
    w.setView(0)
    const sample = (m: number) => {
      trip.browse(m)
      w.render(m, true, 0, 0.016, 2.7, trip.count, false)
      const counts: number[] = []
      w.lights['csm'].shaders.forEach((shader) => {
        if (shader?.uniforms.boreCount) counts.push(shader.uniforms.boreCount.value)
      })
      return { programs: r.info.programs?.length ?? 0, count: Math.max(-1, ...counts) }
    }
    // The tunnel fixtures are already in view. Only the live illumination
    // changes when crossing these samples, so no new family of shaders.
    return [78690, 78705, 78729, 78789, 79022].map(sample)
  })
  expect(results[0].programs).toBeGreaterThan(0)
  expect(results[0].count).toBe(0)
  expect(results[2].count).toBeGreaterThan(0)
  expect(results[3].count).toBeGreaterThanOrEqual(3)
  expect(results[4].count).toBe(0)
  expect(Math.max(...results.slice(1, 4).map((r) => r.programs)) - results[0].programs).toBeLessThan(7)
})

test('을숙도 광장의 두 건물과 수면, 마지막 76 m의 시야가 유지된다', async ({ page }) => {
  await page.evaluate(() => window.trip.browse(603625.129))
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 603625.129) < 0.05)
  const site = await page.evaluate(async () => {
    const { world: w, route } = window
    const src =
      performance.getEntriesByType('resource').find((e) => /\/three\.js\?/.test(e.name))?.name ??
      '/node_modules/.vite/deps/three.js'
    const T: typeof import('three') = await import(src)
    const { ground: g, root } = w['scenery']!
    const end = route.elevation(route.total)
    const pond = g.basins.pools.find((x) => x.area[0] === 554852766)!
    const layer = root.getObjectByName('pond:554852766') as import('three').Mesh
    const roofs = ['낙동강물문화관', '낙동강하구둑 전망대 A동'].map((key) => {
      const face = root.getObjectByName(key) as import('three').Mesh
      return +(face.geometry.getAttribute('position').getY(0) + root.position.y - end + 0.117).toFixed(2)
    })
    const trees: import('three').InstancedMesh[] = []
    w['local'].traverseVisible((o) => {
      const mesh = o as import('three').InstancedMesh
      if (mesh.isInstancedMesh && mesh.geometry.hasAttribute('_wind')) trees.push(mesh)
    })
    const ray = new T.Raycaster()
    const up = new T.Vector3(0, 1, 0)
    let samples = 0,
      hits = 0
    for (let m = 603594.129; m < 603670.129; m += 0.225) {
      const f = route.frame(m)
      for (const x of [0, route.rideOffset(m), -1.14, 1.14, -0.74, 0.74]) {
        ray.set(f.offset(x, 0.45).add(w['local'].position), up)
        ray.far = 2.03
        if (ray.intersectObjects(trees, false).length) hits++
        samples++
      }
    }
    const anchor = g.stampAnchors.get(route.total)!
    const booth = w['local']
      .getObjectByName('booth:낙동강하굿둑')!
      .getWorldPosition(new T.Vector3())
      .sub(w['local'].position)
    const [x, z] = route.stations.at(-1)!.pos
    const dx = Math.hypot(x - booth.x, z - booth.z) + Math.hypot(x - anchor.x, z - anchor.z)
    const wet = layer.geometry.getAttribute('position')
    return {
      roofs,
      hits,
      samples,
      trees: trees.length,
      dx,
      plane: wet.getY(0) + root.position.y - end,
      level: pond.level - end,
      bed: g.onMesh(211134, 271081) - end,
    }
  })
  expect(site.roofs).toEqual([10.3, 13.6])
  expect(site.trees).toBeGreaterThan(0)
  expect(site.samples).toBeGreaterThan(2000)
  expect(site.hits).toBe(0)
  expect(site.dx).toBeLessThan(0.002)
  expect(site.level).toBeCloseTo(-0.21, 3)
  expect(site.plane).toBeCloseTo(-0.21, 3)
  expect(site.bed).toBeGreaterThan(-0.65)
})

test('절전 전환과 리사이즈 뒤 그림자 깊이, 수면과 후처리 버퍼를 재사용한다', async ({ page }) => {
  test.skip(!(await page.evaluate(() => window.world.lights.high)), '부동소수점 렌더 타깃 전용 검사')
  for (const high of [true, false, true]) {
    await page.setViewportSize({ width: high ? 1120 : 920, height: high ? 761 : 708 })
    await page.evaluate((quality) => window.world.setQuality(quality), high)
    await page.waitForFunction((quality) => {
      const w = window.world
      return (
        w.lights.high === quality &&
        w['scenery']?.quality === quality &&
        !w['stale'].size &&
        w.lights['csm'].lights.every(
          (s) => s.shadow.map?.depthTexture?.image.width === s.shadow.mapSize.width,
        )
      )
    }, high)
    const result = await page.evaluate(() => {
      const l = window.world.lights
      const targets = l['csm'].lights.map((x) => x.shadow.map!)
      const fx = l['composer']
      const ao = fx?.passes[1] as import('n8ao').N8AOPostPass | undefined
      return {
        clear: window.world['renderer'].autoClear,
        depth: targets.every(
          (target, i) =>
            target.depthTexture === l['sunDepth'].value[i] && target.depthTexture?.isDepthTexture,
        ),
        surface: l.surfaceSun.uniforms.innerDepth.value === targets.at(-2)!.depthTexture,
        channels: targets.map((t) => t.texture.format),
        widths: targets.map((t) => t.width),
        compose: fx
          ? !!ao &&
            fx.outputBuffer === ao.outputTargetInternal &&
            !fx.outputBuffer.depthBuffer &&
            !ao.depthDownsampleTarget?.depthBuffer
          : null,
      }
    })
    expect(result).toEqual({
      clear: !high,
      depth: true,
      surface: true,
      channels: [1028, 1028, 1028],
      widths: high ? [2048, 1536, 1024] : [1152, 896, 640],
      compose: high ? true : null,
    })
  }
})

test('낙동강변의 두 역사에는 대장 높이와 지도 윤곽에 맞춘 역별 외벽이 있다', async ({ page }) => {
  for (const [m, label, h] of [
    [583170, '금곡역', 13.8],
    [584249, '동원역', 16.7],
  ] as const) {
    await page.evaluate((m) => {
      window.trip.browse(m)
      window.world.setView(0)
      window.world.look(1.3, 0.25)
    }, m)
    await page.waitForFunction((m) => window.world['prev'] === m, m)
    const data = await page.evaluate((label) => {
      const w = window.world,
        { root } = w['scenery']!
      const hits = root.children.filter((o) => o.name === label)
      const glazing = root.children.find(
        (o) =>
          (o as import('three').InstancedMesh).isInstancedMesh &&
          ((o as import('three').InstancedMesh).material as import('three').Material).userData.glazing ===
            'station',
      ) as import('three').InstancedMesh
      const rows = Array.from(window.route.atlas.local)
        .flatMap((t) => t.buildings)
        .filter((b) => b[9]?.[0] === '운수시설' && b[9]?.[5])
      return { boards: hits.length, glass: glazing.instanceMatrix.count, records: rows.map((r) => r[1] / 10) }
    }, label)
    expect(data.boards).toBe(6)
    expect(data.glass).toBeGreaterThanOrEqual(4)
    expect(data.records).toContain(h)
  }
})

test('아라마루와 폭포가 해당 구간에만 생기고 벗어나면 그래픽 자원을 반환한다', async ({ page }) => {
  await page.evaluate(() => {
    window.trip.browse(10308)
    window.world.setView(1)
    window.world.look(1.48, 0.08)
  })
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 10308) < 0.1)
  const mesh = await page.evaluate(() => {
    const { route, world } = window
    const group = world['scenery']!.root,
      water = world['water']
    const ring = group.getObjectByName('아라마루 유리 난간')
    const p = world['camera'].position.clone().sub(world['local'].position)
    const frame = route.frame(10308)
    const side = p.sub(frame.p).dot(frame.right)
    const bank = route.frame(10432).offset(-124)
    const tier = route.atlas.sample(bank.x, bank.z)
    document.body.dataset.released = '0'
    const count = () => {
      document.body.dataset.released = String(Number(document.body.dataset.released) + 1)
    }
    const buffers = ['아라폭포 물줄기', '아라폭포 물보라'].map((name) => {
      const q = group.getObjectByName(name) as import('three').Mesh<
        import('three').BufferGeometry,
        import('three').ShaderMaterial
      >
      q.material.addEventListener('dispose', count)
      q.geometry.addEventListener('dispose', count)
      const a = q.geometry.attributes.position
      return {
        vertices: a.count,
        linked: q.material.uniforms.seconds === water.uniforms.seconds,
        finite: Array.from(a.array).every(Number.isFinite),
        maximum: Math.max(...q.geometry.getIndex()!.array),
      }
    })
    return { ring: !!ring, buffers, side, tier }
  })
  expect(mesh.ring).toBe(true)
  expect(mesh.side).toBeLessThan(2.42)
  expect(mesh.tier.bank).toBeGreaterThan(27)
  expect(mesh.tier.bed).toBeGreaterThan(21)
  for (const a of mesh.buffers) {
    expect(a.vertices).toBeGreaterThan(100)
    expect(a.linked && a.finite).toBeTruthy()
    expect(a.maximum).toBeLessThan(a.vertices)
  }
  const animation = await page.evaluate(() => {
    const { route, world } = window
    const gl = world['renderer'].getContext()
    world.setView(0)
    world.look(1.41, 0.127)
    const render = (t: number, reduced: boolean) => world.render(10416, true, 0, 0, t, 0, reduced)
    render(0.95, false)
    const frame = route.frame(10445).offset(-106, 7).add(world['local'].position).project(world['camera'])
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight
    const x = Math.floor(((1 + frame.x) * w) / 2) - 80,
      y = Math.floor(((1 + frame.y) * h) / 2) - 25
    const sample = (time: number, reduced = false) => {
      render(time, reduced)
      const pixels = new Uint8Array(4 * 160 * 53)
      gl.readPixels(x, y, 160, 53, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const diff = (a: Uint8Array, b: Uint8Array) => a.filter((v, i) => Math.abs(v - b[i]) > 5).length
    const moving = diff(sample(1), sample(1.33))
    const still = diff(sample(2, true), sample(2.33, true))
    return { moving, still }
  })
  expect(animation.moving).toBeGreaterThan(1700)
  expect(animation.still).toBeLessThan(220)
  await page.evaluate(() => window.trip.browse(65225))
  await page.waitForFunction(() => Math.abs(window.world['prev'] - 65225) < 0.1)
  await expect(page.locator('body')).toHaveAttribute('data-released', '4')
  expect(await page.evaluate(() => !!window.world['scenery']!.root.getObjectByName('아라폭포 물보라'))).toBe(
    false,
  )
})
