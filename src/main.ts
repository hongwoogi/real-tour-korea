import './style.css'
import './controls.css'
import './radio.css'
import './boost.css'
import './direction.css'
import './hall-entry.css'
import { compact } from './budget'
import { Route } from './route'
import { prepareHighEffects } from './light'
import { World } from './world'
import { Trip, preferences } from './trip'
import { attachUI } from './ui'
import { scenic } from './scenic'

const loading = document.querySelector<HTMLElement>('#loading')!
const label = loading.querySelector('span')!
const progress = loading.querySelector('progress')!
import { vistas } from './center-vistas'
import { CenterFocus } from './center-focus'

const canvas = document.querySelector<HTMLCanvasElement>('#world')!
let stopped = false
let activeTrip: Trip | undefined
const load = async (path: string) => {
  const r = await fetch(
    path,
    path === './route.json' || path === './ttukseom.json' ? { cache: 'no-cache' } : undefined,
  )
  if (!r.ok) throw new Error(path + ' not found')
  return r.json()
}
async function start() {
  const o = preferences()
  const params = new URLSearchParams(location.search)
  if (params.has('reverse')) o.reverse = params.get('reverse') !== '0'
  const entry = Number(params.get('center'))
  const requestedCenter = Number.isInteger(entry) && entry >= 1 && entry <= 26
  const north = requestedCenter ? entry === 4 : params.has('ttukseom')
  const [geo, context, ways, high] = await Promise.all([
    load(north ? './ttukseom.json' : './route.json'),
    load('./context.json'),
    north ? null : load('./ways.json'),
    o.high && prepareHighEffects(),
  ])
  o.high = high
  const route = new Route(geo, context, ways ?? geo.ways)
  route.atlas.setOnline(o.online)
  const trip = await Trip.load(route, o)
  const spot = north ? undefined : scenic.find((s) => s.id === params.get('spot'))
  const requested = north ? null : params.get('tour')
  if (spot) trip.browse(spot.metres)
  else if (requested?.trim() && Number.isFinite(Number(requested))) trip.browse(Number(requested))
  activeTrip = trip
  const world = new World(route, canvas, high)
  world.setDirection(trip.direction)
  const selected = requestedCenter ? route.stamps.find((s) => s.stamp === entry) : undefined
  if (selected) {
    const focus = (world.centerFocus = new CenterFocus(selected))
    const angle = params.get('angle')
    if (angle === 'door' || angle === 'high' || (angle === 'landmark' && vistas[entry])) focus.reset(angle)
  }
  const first = world.centerFocus?.at ?? trip.position
  world.lights.intensity(o.intensity)
  world.lights.uniforms.distanceSoftness.value = o.softness
  await Promise.all([
    world.initialize(
      spot?.sun ?? o.weather,
      first,
      (p) => {
        if (stopped) return
        progress.value = Math.round(90 * p)
        label.textContent = '지형과 재질을 준비하고 있어요'
      },
      o.condition,
    ),
    document.fonts.ready,
  ])
  if (stopped) return
  world.zoom = spot ? 0 : o.zoom
  world.setView(spot?.view ?? o.view)
  if (spot) world.look(spot.pan, spot.tilt)
  world.pavement.enabled = o.condition === 'rain' || (spot?.rain ?? o.wet)
  world.lights.exposure(o.ev)
  const ui = attachUI(trip, world, spot)
  progress.value = 94
  label.textContent = '첫 풍경을 그리는 중이에요'
  await world.precompile(first)
  if (stopped) return
  progress.value = 98
  await new Promise(requestAnimationFrame)
  if (stopped) return
  let completed = false
  let now = 0,
    last = performance.now(),
    lastDraw = 0
  const draw = (dt: number) =>
    world.render(
      trip.position,
      o.bike,
      trip.pace,
      dt,
      now,
      trip.next ? route.stamps.indexOf(trip.next) : -1,
      o.reduced,
      trip.crank,
      trip.cadence,
      trip.motionDistance,
    )
  if (selected && world.centerFocus) ui.lens.open(selected, params.has('passport'), world.centerFocus.mode)
  ui.update(0)
  draw(0)
  progress.value = 100
  loading.hidden = true
  if (!selected && params.has('hall')) {
    ui.hall()
    const url = new URL(location.href)
    url.searchParams.delete('hall')
    history.replaceState(history.state, '', url)
  } else if (!selected && !north && params.has('passport')) {
    ui.passport(Number(params.get('passport')), params.get('passport') === 'art')
    const url = new URL(location.href)
    url.searchParams.delete('passport')
    history.replaceState(history.state, '', url)
  }
  if (import.meta.env.DEV && location.search.includes('inspect'))
    Object.assign(window, {
      world,
      route,
      trip,
      render: (m = trip.position) =>
        world.render(
          m,
          o.bike,
          0,
          0,
          2.7,
          route.stamps.indexOf(trip.stops.find((s) => trip.direction * (s.at - m) > 0)!),
          false,
        ),
    })
  function animate(ms: number) {
    if (stopped) return
    const dt = Math.max(0, Math.min(0.16, (ms - last) / 1000))
    last = ms
    if (!document.hidden) {
      const active = ui.update(dt)
      if (active || world.takingPhoto || (trip.done && !completed)) {
        completed = trip.done
        now += dt
        if (!active || trip.speed > 0 || world.takingPhoto || world.rotating || ms - lastDraw > 60) {
          const interval = Math.min(0.14, (ms - lastDraw) * 0.001)
          world.adjustResolution(interval, active && trip.speed > 0.1, o.adaptive)
          draw(interval)
          lastDraw = ms
        }
      }
    }
    requestAnimationFrame(animate)
  }
  document.addEventListener('visibilitychange', () => (last = performance.now()))
  last = performance.now()
  requestAnimationFrame(animate)
}

// The CPU mipmaps are released as textures upload. A restored GL context
// needs a fresh asset load, not a draw with partially populated textures.
function failure(error: unknown, lost = false) {
  if (stopped) return
  stopped = true
  const trip = activeTrip
  if (lost) {
    trip?.mode(trip.options.bike, false)
    trip?.save()
  } else console.error(error)
  document.querySelector<HTMLDialogElement>('#modal')?.close()
  document.querySelector<HTMLDialogElement>('#centerLens')?.close()
  document.getElementById('hud')!.inert = true
  canvas.inert = true
  loading.hidden = false
  progress.hidden = true
  label.setAttribute('role', 'alert')
  label.textContent = lost
    ? '3D 화면 연결이 끊겼습니다. ' +
      (!trip
        ? '다시 시도해 주세요.'
        : trip.browsing
          ? '미리보기 위치에서 다시 열 수 있습니다.'
          : trip.canSave
            ? '현재 여행 위치를 저장했습니다.'
            : '저장소에 접근할 수 없어 이번 위치를 저장하지 못했습니다.')
    : '3D 장면을 열지 못했습니다. 네트워크 연결과 WebGL 2, 하드웨어 가속을 확인하세요.'
  function addRetry(title: string, small: boolean) {
    const button = document.createElement('button')
    button.className = 'alt'
    button.textContent = title
    button.onclick = () => {
      const url = new URL(location.href)
      if (trip?.browsing) {
        const spot = scenic.find((s) => s.id === url.searchParams.get('spot'))
        if (spot?.metres !== trip.position) {
          url.searchParams.delete('spot')
          url.searchParams.set('tour', String(trip.position))
        }
      }
      if (trip && small) {
        trip.options.high = false
        trip.settings()
        url.searchParams.set('compact', '1')
      }
      if (url.href === location.href) location.reload()
      else location.replace(url)
    }
    loading.firstElementChild!.append(button)
    return button
  }
  const retry = addRetry('다시 시도', false)
  if (trip && (!compact || trip.options.high)) addRetry('저용량으로 다시 열기', true)
  retry.focus()
}
canvas.addEventListener('webglcontextlost', (e) => failure(e, true))
start().catch((error) => failure(error))
