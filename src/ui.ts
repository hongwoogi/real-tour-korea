import { conditions, conditionsKo, type Condition } from './weather'
import {
  createElement,
  Route as RouteIcon,
  Trophy,
  Stamp,
  MoveRight,
  ChevronDown,
  Maximize,
  Minimize,
  Settings,
  Radio,
  Volume2,
  VolumeX,
  Sun,
  Sunset,
  Sunrise,
  CloudSun,
  Cloudy,
  CloudRainWind,
  CloudFog,
  Snowflake,
  Bike,
  Footprints,
  ChevronsUpDown,
  Play,
  Pause,
  CircleStop,
  ChevronsDown,
  Timer,
  Expand,
  ScanEye,
  View,
  Map as MapIcon,
  MapPinned,
  Undo2,
  X,
  MountainSnow,
  Flag,
  Lock,
  RotateCcw,
  Eye,
  Check,
  Camera,
  Navigation,
  Zap,
} from 'lucide'
import { stampArt } from './passport'
import { centerPhoto } from './center-photos'
import { centerLens } from './center-view'
import { type World } from './world'
import { Trip, distance, duration } from './trip'
import { type Weather, lightLabel, prepareHighEffects } from './light'
import { regions, guides, sections, clamp, type Stamp as Stop } from './route'
import { scenic, type ScenicView } from './scenic'
import { elevationChart } from './chart'
import { minimap, overview } from './maps'
import { attachRadio } from './radio'
import { RideAudio } from './ride-audio'
import { footSurfaces, walkingGround } from './ride-mix'

const icons = {
  Trophy,
  Route: RouteIcon,
  Stamp,
  MoveRight,
  ChevronDown,
  Maximize,
  Minimize,
  Settings,
  Radio,
  Volume2,
  VolumeX,
  Sun,
  Sunset,
  Sunrise,
  CloudSun,
  Cloudy,
  CloudRainWind,
  CloudFog,
  Snowflake,
  Bike,
  Footprints,
  ChevronsUpDown,
  Play,
  Pause,
  CircleStop,
  ChevronsDown,
  Timer,
  Expand,
  ScanEye,
  View,
  Map: MapIcon,
  MapPinned,
  Undo2,
  X,
  MountainSnow,
  Flag,
  Lock,
  RotateCcw,
  Eye,
  Check,
  Camera,
  Navigation,
  Zap,
}
type Icon = keyof typeof icons
const icon = (name: Icon) => createElement(icons[name], { 'aria-hidden': 'true' }).outerHTML
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!
const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector))
const cameraNames = ['1인칭', '3인칭', '버드뷰']
const cameraIcons: Icon[] = ['ScanEye', 'View', 'Map']
const conditionIcons = {
  fair: 'Sun',
  cloudy: 'Cloudy',
  rain: 'CloudRainWind',
  mist: 'CloudFog',
  snow: 'Snowflake',
} as const
const weatherIcons: Record<Weather, Icon> = {
  morning: 'Sunrise',
  day: 'CloudSun',
  afternoon: 'Sun',
  golden: 'Sunset',
  dusk: 'Sunset',
}

export function attachUI(t: Trip, w: World, spot?: ScenicView) {
  const { options: o, route } = t
  const excursion = route.excursion
  const passportSize = excursion ? 26 : route.catalog.length
  const origin = () => (o.reverse ? '부산 을숙도' : '인천 아라뱃길')
  const destination = () => (o.reverse ? '인천 아라뱃길' : '부산 을숙도')
  const journey = () => origin() + ' → ' + destination()
  const kilometres = (m: number) => (o.centreline ? t.metresAt(m) / 1000 : t.guideAt(m))
  const modal = $('#modal') as HTMLDialogElement
  const hud = $('#hud'),
    toast = $('#toast'),
    light = $('#lighting'),
    booster = $('#booster'),
    boostPanel = $('#boostPanel'),
    views = $('#views')
  const lens = centerLens(t, w, (n) => passport(n))
  const pads = all('[data-step]')
  let timer = 0,
    previousPosition = -5,
    lastSecond = -1,
    menuOpen = false
  let mapsAt = -200,
    mapVersion = -1
  let view = spot?.view ?? o.view,
    weather = spot?.sun ?? o.weather
  let request = 0
  let condition = o.condition
  let wetGround = spot?.rain ?? o.wet
  function lightingState() {
    const raining = condition === 'rain'
    w.pavement.enabled = raining || wetGround
    const wet = $('#wet') as HTMLInputElement | null
    if (wet) {
      wet.checked = w.pavement.enabled
      wet.disabled = raining
      $('#wet-copy').textContent = raining ? '비가 내리는 동안 노면이 젖습니다' : '비 온 뒤 젖은 노면'
      $('#amount-row').hidden = condition === 'fair'
      $('#kind').textContent = {
        fair: '강도',
        rain: '빗줄기',
        snow: '눈발',
        cloudy: '구름양',
        mist: '안개 농도',
      }[condition]
      for (const el of all('[data-weather],[data-time]')) {
        const current = el.dataset.weather === condition || el.dataset.time === weather
        el.classList.toggle('active', current)
        el.setAttribute('aria-pressed', String(current))
      }
    }
    const button = $('#sun')
    const symbol = condition === 'fair' ? weatherIcons[weather] : conditionIcons[condition]
    if (button.dataset.symbol !== symbol) {
      button.dataset.symbol = symbol
      button.innerHTML = icon(symbol)
    }
    button.title = '날씨와 시간대 · ' + conditionsKo[condition] + ' · ' + lightLabel(weather)
  }
  let rememberTime = false
  async function illuminate(value: Weather, save = false, next = condition) {
    const id = ++request
    if (save) rememberTime = true
    else if (value !== weather) rememberTime = false
    condition = next
    weather = value
    lightingState()
    light.setAttribute('aria-busy', 'true')
    try {
      await w.lights.time(value, next)
      if (id === request) {
        if (rememberTime) o.weather = value
        if (rememberTime || condition !== o.condition) {
          o.condition = condition
          t.settings()
        }
        rememberTime = false
      }
    } catch {
      if (id === request) {
        rememberTime = false
        condition = o.condition
        weather = o.weather
        notify('하늘 자료를 불러오지 못했어요', 'Sun')
      }
    } finally {
      if (id === request) {
        lightingState()
        light.removeAttribute('aria-busy')
      }
    }
  }
  lightingState()
  function previewAddress(item?: ScenicView) {
    const url = new URL(location.href)
    url.searchParams.delete('tour')
    url.searchParams.delete('spot')
    if (item) url.searchParams.set('spot', item.id)
    else if (t.browsing) url.searchParams.set('tour', String(t.position))
    if (url.href !== location.href) history.replaceState(history.state, '', url)
  }
  function resetScenic() {
    previewAddress()
    w.zoom = o.zoom
    w.setView((view = o.view))
    if (weather !== o.weather) void illuminate(o.weather)
    wetGround = o.wet
    lightingState()
  }
  function visitSpot(item: ScenicView) {
    t.browse(item.metres)
    previewAddress(item)
    w.zoom = 0
    w.setView((view = item.view))
    w.look(item.pan, item.tilt)
    wetGround = item.rain
    lightingState()
    if (weather !== item.sun) void illuminate(item.sun)
    modal.close()
    sync()
    notify(item.name + ' · ' + lightLabel(item.sun), 'Eye')
  }
  function gallery() {
    const routes = ['전체', '아라', '한강', '남한강', '새재', '낙동강']
    const scenes = o.reverse ? scenic.slice().reverse() : scenic
    const filters = [-1, ...(o.reverse ? [4, 3, 2, 1, 0] : [0, 1, 2, 3, 4])]
    dialog(
      '풍경 둘러보기',
      '<p>사진을 누르면 그 장소의 빛과 시점으로 이동합니다. 여행 기록은 그대로 유지됩니다.</p>' +
        '<div class="sightNav"><div role="group" aria-label="자전거길 선택">' +
        filters
          .map(
            (k) =>
              '<button data-sights="' +
              k +
              '" aria-pressed="' +
              (k === -1) +
              '">' +
              routes[k + 1] +
              '</button>',
          )
          .join('') +
        '</div><div class="sightSummary" aria-live="polite"></div></div>' +
        '<div class="scenic">' +
        scenes
          .map((item, i) => {
            const km = kilometres(item.metres)
            const altitude = Math.round(route.elevation(item.metres))
            return (
              '<button data-place="' +
              i +
              '" aria-label="' +
              item.name +
              ' · ' +
              cameraNames[item.view] +
              ' · ' +
              (o.centreline ? '중심선 ' : '안내 ') +
              km.toFixed(2) +
              ' km · 고도 ' +
              altitude +
              ' m">' +
              '<img alt="" decoding="async" data-thumb="' +
              item.id +
              '"><small>' +
              km.toFixed(2) +
              ' km</small><span>' +
              item.name +
              '</span></button>'
            )
          })
          .join('') +
        '</div>',
      'Camera',
      '<div class="footer"><button class="alt" id="courseBack">전체 지도</button></div>',
    )
    const items = all('#modal [data-place]')
    const buttons = all('#modal [data-sights]')
    const overview = $('.sightSummary')
    function select(k: number) {
      for (const btn of buttons) btn.setAttribute('aria-pressed', String(Number(btn.dataset.sights) === k))
      let count = 0
      items.forEach((el, i) => {
        el.hidden = k >= 0 && route.section(scenes[i].metres) !== k
        if (!el.hidden) count++
      })
      const guide = k < 0 ? guides[guides.length - 1] : guides[k + 1] - guides[k]
      const from = k <= 0 ? Math.min(t.departure, t.arrival) : route.stations[sections[k]].at
      const to =
        k < 0 || k === regions.length - 1
          ? Math.max(t.departure, t.arrival)
          : route.stations[sections[k + 1]].at
      overview.innerHTML =
        '<b>' +
        count +
        '곳</b><span>안내 ' +
        guide +
        ' km · 중심선 ' +
        ((to - from) / 1000).toFixed(3) +
        ' km</span>'
      modal.scrollTop = 0
    }
    buttons.forEach((btn) => (btn.onclick = () => select(Number(btn.dataset.sights))))
    select(-1)
    previews = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const img = entry.target as HTMLImageElement
          if (entry.isIntersecting) img.src = './views/' + img.dataset.thumb + '.webp'
          else img.removeAttribute('src')
        }
      },
      { root: modal, rootMargin: '175px 0px' },
    )
    for (const img of all('.scenic img')) previews.observe(img)
    items.forEach((el, i) => (el.onclick = () => visitSpot(scenes[i])))
    press('#courseBack', itinerary)
  }
  async function photo() {
    closePanels()
    if (!w.ready(t.position) || w.takingPhoto) return
    const km = kilometres(t.position).toFixed(o.centreline ? 3 : 2)
    const image = await w.photograph()
    if (!image) {
      notify('사진을 저장할 수 없어요', 'Camera')
      return
    }
    const url = URL.createObjectURL(image)
    const link = document.createElement('a')
    link.href = url
    link.download = '국토종주_' + km + 'km.png'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 30000)
    notify('여행 사진을 저장했어요', 'Camera')
  }
  all('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon as Icon)))
  const press = (sel: string, fn: () => void) => {
    $(sel).onclick = fn
  }
  const seal = (i: number) => stampArt(t.stops[i].stamp)
  function hideToast() {
    clearTimeout(timer)
    toast.hidden = true
    if (modal.contains(toast)) hud.append(toast)
  }
  function notify(message: string, type: Icon = 'Stamp', collected?: number, hint?: string) {
    hideToast()
    const stamped = collected !== undefined
    toast.classList.toggle('collected', stamped)
    toast.classList.toggle('stamp-note', !!hint)
    toast.innerHTML = stamped ? seal(collected) : icon(type)
    const label = document.createElement('span')
    label.textContent = message
    if (hint) {
      const detail = document.createElement('small')
      detail.textContent = hint
      label.append(detail)
      // A modal makes the HUD inert. Show the last notice inside the arrival card.
      if (modal.open) modal.querySelector('.arrival-note')?.append(toast)
    }
    toast.append(label)
    toast.hidden = false
    if (stamped && !o.reduced)
      toast
        .querySelector('.seal')
        ?.animate(
          [
            { transform: 'rotate(-12deg) scale(1.7)', opacity: 0 },
            { transform: 'rotate(-4deg) scale(.91)', opacity: 1, offset: 0.62 },
            { transform: 'rotate(-6deg) scale(1)' },
          ],
          { duration: 340, easing: 'ease-out' },
        )
    timer = window.setTimeout(hideToast, hint ? 4800 : stamped ? 3200 : 2700)
  }
  function previewStamp(index: number) {
    const got = t.got(index)
    notify(
      t.stops[index].name + (got ? ' · 이미 받은 스탬프' : ' · 스탬프 미획득'),
      got ? 'Eye' : 'Lock',
      undefined,
      got
        ? '둘러보기 중에는 기존 획득 기록이 유지돼요.'
        : t.missed(t.stops[index])
          ? '둘러보기 중엔 도장이 찍히지 않아요.\n수첩에서 놓친 도장을 눌러 다시 도전하세요.'
          : '둘러보기 중엔 도장이 찍히지 않아요.\n‘여행으로 복귀’ 후 이곳을 지나세요.',
    )
  }
  function closePanels() {
    light.hidden = views.hidden = boostPanel.hidden = true
    booster.setAttribute('aria-expanded', 'false')
    radio.close()
    $('#view').setAttribute('aria-expanded', 'false')
    $('#sun').setAttribute('aria-expanded', 'false')
  }
  const radio = attachRadio(t.position, closePanels)
  const rideAudio = new RideAudio(t, () => {
    drawRideVolume()
    if (rideAudio.failed && !modal.open && toast.hidden)
      notify('효과음 재생 실패 · 설정에서 다시 시도', 'VolumeX')
  })
  function drawRideVolume() {
    const button = $('#ride-mute')
    if (!button) return
    const muted = rideAudio.muted
    button.innerHTML = icon(muted ? 'VolumeX' : 'Volume2')
    button.classList.toggle('active', !muted)
    button.setAttribute('aria-pressed', String(muted))
    button.title = (muted ? '효과음 켜기' : '효과음 끄기') + ' (M)'
    const volume = $('#ride-volume') as HTMLInputElement
    volume.value = String(Math.round(o.rideVolume * 100))
    $('#ride-level').textContent = muted ? '꺼짐' : volume.value + '%'
    const listen = $('#ride-listen') as HTMLButtonElement
    listen.disabled = muted || rideAudio.failed
    listen.setAttribute('aria-pressed', String(rideAudio.previewing))
    listen.innerHTML = rideAudio.previewing
      ? icon('CircleStop') + (rideAudio.pending ? '준비 중' : '듣기 중지')
      : icon('Play') + '미리 듣기'
    $('#ride-retry').hidden = !rideAudio.failed
  }
  function toggleRideSound() {
    const wasMuted = rideAudio.muted
    o.rideMuted = !wasMuted
    if (!o.rideVolume) o.rideVolume = 0.7
    if (wasMuted && (t.speed > 0 || t.auto)) rideAudio.unlock()
    if (!wasMuted) rideAudio.silence()
    t.settings()
    drawRideVolume()
    if (!modal.open && (toast.hidden || !toast.classList.contains('stamp-note')))
      notify(wasMuted ? '이동 효과음 켜짐' : '이동 효과음 꺼짐', wasMuted ? 'Volume2' : 'VolumeX')
  }
  let previews: IntersectionObserver | undefined
  modal.addEventListener('close', () => {
    if (modal.open) return
    if (rideAudio.previewing) rideAudio.silence()
    if (modal.contains(toast)) hideToast()
    previews?.disconnect()
    previews = undefined
    modal.replaceChildren()
    // Dismissing a receipt by the close button, backdrop or Escape is
    // equivalent to returning to the saved ride.
    if (t.revisiting && t.done) leave()
  })
  function dialog(title: string, body: string, symbol: Icon, action = '') {
    previews?.disconnect()
    previews = undefined
    closePanels()
    rideAudio.silence()
    hideToast()
    modal.innerHTML =
      '<header><h2>' +
      icon(symbol) +
      title +
      '</h2><button id="close" aria-label="닫기">' +
      icon('X') +
      '</button></header>' +
      body +
      action
    modal.setAttribute('aria-label', title)
    press('#close', () => modal.close())
    if (!modal.open) modal.showModal()
    modal.scrollTop = 0
  }
  function hallEntry() {
    if (t.collected !== 26) return ''
    return '<button class="hall-entry" data-hall>' + icon('Trophy') +
      '<span>26개 수집 완료<small>명예의 전당에 내 기록 올리기</small></span>' + icon('MoveRight') + '</button>'
  }
  function hall() {
    t.refreshPassport()
    if (t.done && !t.browsing && !t.revisiting) t.save()
    dialog('명예의 전당', '<div class="hall"><p role="status">완주 기록을 불러오는 중…</p></div>', 'Trophy')
    const body = $('.hall')
    void import('./hall').then(({ mountHall }) => {
      if (body.isConnected && modal.open) mountHall(body, t, passport)
    }).catch(() => {
      body.innerHTML = '<p role="alert">명예의 전당을 열지 못했어요.</p><button data-hall>다시 시도</button>'
    })
  }
  modal.addEventListener('click', (e) => {
    if ((e.target as Element).closest('[data-hall]')) return hall()
    const box = modal.getBoundingClientRect()
    if (
      e.target === modal &&
      (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom)
    )
      modal.close()
  })
  document.addEventListener('pointerdown', (e) => {
    if (
      !(e.target as HTMLElement).closest(
        '#lighting,#views,#view,#sun,#radio,#radio-panel,#radio-mini,#boostControl,#boostPanel',
      )
    )
      closePanels()
  })
  // The north bank has its own OSM path, coordinate system and save.
  // Switching pages releases the existing WebGL scene before loading it.
  function switchBank() {
    if (!t.browsing) t.pause()
    if (!t.canSave) {
      if (excursion) {
        dialog(
          '저장 공간을 확인하세요',
          '<p>북단 기록을 저장하지 못했습니다. 본선으로 돌아가면 이번 북단 기록을 잃게 됩니다.</p>',
          'MapPinned',
          '<div class="footer"><button id="retryNorth" class="primary">다시 저장</button><button id="abandonNorth" class="alt">저장 없이 복귀</button></div>',
        )
        press('#retryNorth', switchBank)
        press('#abandonNorth', navigateBank)
        return
      }
      dialog(
        '저장 공간을 확인하세요',
        '<p>본선 기록을 저장하지 못해 북단 구간으로 이동하지 않았습니다.</p>',
        'MapPinned',
      )
      return
    }
    navigateBank()
  }
  function navigateBank() {
    const url = new URL(location.href)
    for (const param of ['spot', 'tour', 'passport', 'ttukseom']) url.searchParams.delete(param)
    if (excursion) url.searchParams.set('passport', '4')
    else url.searchParams.set('ttukseom', '1')
    // The building-layer choice is already saved. Keep an explicit offline
    // URL, but don't disable checkpoint receipts when only buildings are off.
    location.replace(url)
  }
  function northInfo() {
    const station = route.stamps[0]
    const covered = Math.round(t.metresAt(t.position))
    const missed = t.done && !t.browsing && !t.got(0)
    const message = !t.done
      ? '한강 북단 · 뚝섬'
      : t.browsing
        ? '다시 방문했어요'
        : missed
          ? '뚝섬에 도착했어요'
          : '뚝섬 스탬프 획득'
    dialog(
      message,
      '<div class="award northAward' +
        (t.got(0) ? ' inked' : '') +
        '">' +
        (missed ? icon('Lock') : seal(0)) +
        '<h3>' +
        station.name +
        '</h3><p>' +
        station.center.address +
        ' · 무인</p>' +
        '<p>한강북자전거길 ' +
        covered +
        ' / ' +
        excursion!.distance +
        ' m · 수집 ' +
        t.collected +
        ' / ' +
        passportSize +
        '</p></div>' +
        (missed
          ? '<div class="arrival-note"><p>부스터를 끄고 북단 320 m를 다시 달리면 도장을 받을 수 있어요.</p></div>'
          : '') +
        '<p class="bookNote">' +
        (t.browsing
          ? '다시 방문해도 도장을 받은 날짜와 개수는 유지됩니다. '
          : !t.canSave
            ? '북단 기록을 저장하지 못했습니다. 본선으로 돌아갈 때 다시 시도합니다. '
            : t.done
              ? '본선 기록은 그대로 유지됩니다. '
              : '부스터를 끄고 부스를 지나면 도장이 찍힙니다. 도중에 돌아가도 이 구간의 위치가 저장됩니다. ') +
        '광나루와 뚝섬은 한 곳의 도장만 받아도 종주 요건을 충족합니다.</p>' +
        '<button id="viewNorth">' +
        icon('View') +
        '뚝섬 3D로 보기</button>' + hallEntry(),
      'Stamp',
      '<div class="footer">' +
        (missed
          ? '<button id="retryRide" class="alt">다시 도전</button>'
          : t.done
            ? ''
            : '<button id="continueNorth" class="alt">계속 이동</button>') +
        '<button class="primary" id="final">본선 수첩으로</button></div>',
    )
    press('#viewNorth', () => {
      modal.close()
      lens.open(station)
    })
    if (!t.done) press('#continueNorth', () => modal.close())
    if (missed)
      press('#retryRide', () => {
        t.resume()
        modal.close()
        sync()
      })
    press('#final', switchBank)
  }
  function startRevisit(stop: Stop) {
    if (stop.north) {
      if (t.browsing || t.revisiting) t.resume()
      return switchBank()
    }
    if (!t.revisit(stop)) return
    resetScenic()
    modal.close()
    sync()
    notify(
      stop.name + ' 재방문 · ' + distance(Math.abs(stop.at - t.position)) + ' 앞',
      'RotateCcw',
      undefined,
      '부스터를 끄고 지나면 도장을 받을 수 있어요.',
    )
  }
  function finishRevisit() {
    const stop = t.revisitStop
    const received = t.dateFor(stop)
    const complete = received && t.credited === t.stops.length
    const title = complete
      ? o.short
        ? '요약 여행 완주'
        : '국토종주 완주'
      : received
        ? '스탬프 획득'
        : '스탬프 미획득'
    dialog(
      title,
      `<div class="award revisitAward">
        ${received ? stampArt(stop.stamp) : icon('Lock')}
        <h3>${stop.name}</h3>
        <p>종주 인증 ${t.credited} / ${t.stops.length} · 도장 수집 ${t.collected} / ${passportSize}</p>
        ${
          received
            ? '<p>' +
              (t.canSave
                ? '수첩에 도장을 찍었어요. 본선 위치와 이동 기록은 그대로예요.'
                : '도장을 받았지만 저장하지 못했어요. 저장 공간을 확인하세요.') +
              '</p>'
            : '<div class="arrival-note"><p>부스터를 끄고 다시 지나면 도장을 받을 수 있어요.</p></div>'
        }
      </div>` + hallEntry(),
      complete ? 'Flag' : 'Stamp',
      '<div class="footer">' +
        (received
          ? '<button id="revisitBook" class="alt">스탬프 수첩</button>'
          : '<button id="retryRide" class="alt">다시 도전</button>') +
        '<button id="final" class="primary">여행으로 복귀</button></div>',
    )
    if (received)
      press('#revisitBook', () => {
        t.resume()
        resetScenic()
        sync()
        passport()
      })
    else press('#retryRide', () => startRevisit(stop))
    press('#final', leave)
  }
  function finish() {
    if (t.revisiting) return finishRevisit()
    if (excursion) return northInfo()
    const complete = !t.browsing && t.credited === route.stamps.length
    const last = route.stamps.length - 1
    const result = t.browsing
      ? icon('MapPinned') +
        '<div class="arrival-note"><p>둘러보기 중에는 스탬프가 저장되지 않아요.<br>저장된 여행에서 수집을 이어가세요.</p></div>'
      : (t.got(last) ? seal(last) : icon('MapPinned')) +
        '<h3>' +
        journey() +
        '</h3><p>종주 인증 ' +
        t.credited +
        ' / ' +
        route.stamps.length +
        ' · 스탬프 ' +
        t.collected +
        ' / ' +
        passportSize +
        '개 · 이동 ' +
        distance(t.travelled) +
        ' · ' +
        duration(t.elapsed) +
        '</p>' +
        (complete
          ? ''
          : '<div class="arrival-note"><p>받지 못한 도장이 있어요.<br>스탬프 수첩에서 놓친 인증센터를 다시 방문하세요.</p></div>')
    dialog(
      !complete
        ? o.reverse
          ? '아라서해갑문에 도착했어요'
          : '을숙도에 도착했어요'
        : o.short
          ? '요약 여행 완주'
          : '국토종주 완주',
      '<div class="award">' + result + '</div>' + hallEntry(),
      'Flag',
      '<div class="footer"><button id="final" class="primary">' +
        (t.browsing ? '여행으로 복귀' : '스탬프 수첩') +
        '</button></div>',
    )
    press('#final', () => {
      if (t.browsing) leave()
      else passport()
    })
  }
  function directionOptions() {
    return `<div class="rideDirection">
      <div role="group" aria-label="여행 방향">
        <button data-direction="forward" aria-pressed="${!o.reverse}" aria-label="인천에서 부산으로">인천${icon('MoveRight')}부산</button>
        <button data-direction="reverse" aria-pressed="${o.reverse}" aria-label="부산에서 인천으로">부산${icon('MoveRight')}인천</button>
      </div>
      <p>방향별로 위치와 스탬프를 따로 저장해요.</p>
    </div>`
  }
  function bindDirections() {
    for (const button of all('[data-direction]'))
      button.onclick = () => {
        const reverse = button.dataset.direction === 'reverse'
        if (o.reverse === reverse) return
        t.setDirection(reverse)
        const url = new URL(location.href)
        if (reverse) url.searchParams.set('reverse', '1')
        else url.searchParams.delete('reverse')
        history.replaceState(history.state, '', url)
        resetScenic()
        modal.close()
        sync()
        notify(journey(), 'Route')
      }
  }
  function travelOptions() {
    return (
      '<div class="row"><div><b>여행 방식</b><p>' +
      (o.short
        ? '본선 인증센터 ' + route.stamps.length + '곳을 이어 달려요.'
        : (o.reverse ? '부산부터 인천까지' : '인천부터 부산까지') + ' 전 구간을 이동해요.') +
      '</p></div><button id="style">' +
      (o.short ? '전 구간으로' : '요약 여행으로') +
      '</button></div>'
    )
  }
  function changeLength() {
    dialog(
      '여행 방식 전환',
      '<p>' +
        (o.short
          ? '전체 경로를 따라 움직이는 전 구간 여행으로 전환합니다.'
          : '인증센터를 지난 뒤 35m 지점에서 다음 인증센터 90m 전으로 이동합니다. 자전거 자동 주행으로 약 9분이 걸립니다.') +
        ' 두 방식의 위치와 스탬프를 따로 저장하므로 언제든 돌아올 수 있습니다.</p>',
      'Route',
      '<div class="footer"><button class="alt" id="cancel">취소</button><button class="primary" id="change">전환하기</button></div>',
    )
    press('#cancel', () => modal.close())
    press('#change', () => {
      t.toggleLength()
      resetScenic()
      modal.close()
      sync()
      notify(o.short ? '요약 여행' : '전 구간 여행', 'Route')
    })
  }
  function itinerary() {
    if (excursion) return northInfo()
    const n = route.section(t.position - (o.reverse ? 0.001 : 0))
    const anchors = [...sections, route.stations.length - 1]
    const stage = route.stations[anchors[n + Number(o.reverse)]]
    const guide = t.guideAt(t.position)
    const dest = t.next
    dialog(
      '국토종주 자전거길',
      directionOptions() +
        '<div class="routeSummary"><span>' +
        regions[n] +
        '</span><span>안내 ' +
        guide.toFixed(2) +
        ' / 633 km</span></div>' +
        '<canvas id="allRoute" width="840" height="530" aria-label="' +
        journey() +
        ' 경로"></canvas>' +
        '<p>' +
        (t.browsing ? '둘러보기 중 · ' : t.revisiting ? '재방문 중 · ' : '') +
        (dest
          ? (t.boost ? '다음 인증센터　' : '다음 스탬프　') +
            dest.name +
            '까지 ' +
            distance(Math.abs(dest.at - t.position))
          : destination() + ' 도착') +
        '</p>' +
        '<a class="verify" id="accuracy" href="./accuracy.html?m=' +
        Math.min(route.total, t.position).toFixed(2) +
        (o.centreline ? '' : '&basis=guide') +
        (o.online ? '' : '&offline') +
        '" target="_blank" rel="noopener">' +
        icon('MapPinned') +
        '도로와 고도 검증 지도' +
        icon('MoveRight') +
        '</a>' +
        '<button id="gallery" class="scenicOpen">' +
        icon('Camera') +
        '풍경 둘러보기<span>' +
        scenic.length +
        '곳 ' +
        icon('MoveRight') +
        '</span></button>' +
        '<h3>고도 단면</h3><canvas id="elevation" aria-label="전 구간 고도와 현재 위치"></canvas>' +
        '<p>중심선 ' +
        (t.metresAt(t.position) / 1000).toFixed(3) +
        ' km · 고도 ' +
        route.elevation(t.position).toFixed(1) +
        ' m · 경사 ' +
        t.grade.toFixed(1) +
        '%</p>' +
        '<p>전체 누적 상승 약 ' +
        Math.round(t.ascent).toLocaleString('ko-KR') +
        ' m</p>' +
        '<h3>이동 기록</h3><p>이동 거리 ' +
        distance(t.travelled) +
        ' · ' +
        duration(t.elapsed) +
        '</p>' +
        '<p>공식 안내는 633 km, 지도 중심선은 ' +
        (t.length / 1000).toFixed(3) +
        ' km입니다. 여행 설정에서 진행 거리의 표시 기준을 선택할 수 있습니다.</p>' +
        '<button id="mapNorth" class="scenicOpen">' +
        icon('Stamp') +
        '한강 북단 · 뚝섬<span>' +
        (t.northDate ? '수집 완료' : '선택 320 m') +
        ' ' +
        icon('MoveRight') +
        '</span></button>' +
        travelOptions() +
        '<h3>구간 둘러보기</h3><p>미리 보기에서는 여행 기록이 바뀌지 않습니다.</p>' +
        (o.reverse ? anchors.reverse() : anchors)
          .map(
            (idx, i) =>
              '<div class="row"><div><b>' +
              (regions[o.reverse ? regions.length - 1 - i : i] ?? destination()) +
              '</b><p>' +
              route.stations[idx].name +
              '</p></div>' +
              '<button class="jump ' +
              (route.stations[idx] === stage ? 'active' : '') +
              '" data-stop="' +
              idx +
              '">둘러보기</button></div>',
          )
          .join('') +
        '<h3>지도와 데이터</h3><p><a href="./sources.html" target="_blank" rel="noopener">자료 출처와 재현 범위</a> · 게임 전용 경로입니다.</p>',
      'Map',
    )
    overview($('#allRoute') as HTMLCanvasElement, route, t.position, t.direction)
    elevationChart($('#elevation') as HTMLCanvasElement, route, t.position, false, undefined, o.reverse)
    bindDirections()
    press('#style', changeLength)
    press('#gallery', gallery)
    press('#mapNorth', () => passport(4))
    bindStops()
  }
  function visitStop(i: number) {
    t.tour(i)
    resetScenic()
    modal.close()
    sync()
    notify(route.stations[i].name + ' 둘러보기', 'Eye')
  }
  function bindStops(selector = '#modal [data-stop]') {
    all(selector).forEach((el) => (el.onclick = () => visitStop(Number(el.dataset.stop))))
  }
  function leave() {
    if (excursion) return switchBank()
    modal.close()
    t.resume()
    resetScenic()
    sync()
    notify('저장된 여행으로 돌아왔어요', 'Undo2')
  }
  function passport(requestedStamp?: number, designs = false) {
    if (excursion) return northInfo()
    t.refreshPassport()
    const stamps = o.reverse ? route.catalog.slice().reverse() : route.catalog
    const missed = stamps.filter((s) => t.missed(s))
    const staffed = stamps.filter((s) => s.center.kind === '유인').length
    const day = (date?: string) =>
      !date
        ? ''
        : date === 'relocated'
          ? '경로 갱신'
          : new Date(date).toLocaleDateString('ko-KR', { year: '2-digit', month: '2-digit', day: '2-digit' })
    const km = kilometres
    const basis = o.centreline ? '지도 중심선' : '안내 633 km 환산'
    const suffix = o.online ? '' : '&offline'
    const northLink = '<button id="northLink">04 뚝섬</button>'
    const northHint = t.northDate
      ? northLink +
        (t.dateFor(route.catalog[4])
          ? '과 광나루를 모두 수집했어요.'
          : '은 수집했어요. 광나루는 남단 본선에서 모을 수 있어요.')
      : t.northProgress > 0
        ? northLink + '에서 남은 ' + Math.ceil(route.north!.distance - t.northProgress) + ' m를 이어 가세요.'
        : '두 도장을 모두 모으려면 ' + northLink + '에서 북단 구간을 시작하세요.'
    const cards = stamps
      .map((s) => {
        const got = t.dateFor(s)
        const sub = s.north ? '서울 · 한강 북단' : s.center.town + ' · ' + Math.round(km(s.at)) + ' km'
        const desc = s.name + (got ? ' 수집 ' + day(got) + ' ' : ' 미수집 ') + sub + ' ' + s.center.kind
        const target = s.north
          ? 'id="northStamp" aria-controls="centerGuide"'
          : 'data-stop="' + route.stations.indexOf(s) + '"'
        const retry = t.missed(s)
        const note = retry
          ? '통과 · 미획득'
          : s.north
            ? '북단 320 m'
            : s.access
              ? '분기점에서 수집'
              : s.center.kind + ' 인증센터'
        return `<button class="stamp${got ? ' got' : retry ? ' missed' : ''}" ${target} data-description="${desc}">
        <em class="stampNumber">${String(s.stamp).padStart(2, '0')}</em>
        <span>${stampArt(s.stamp)}${got ? '' : icon(retry ? 'RotateCcw' : 'Lock')}</span>
        <b>${s.name}</b><small>${sub}</small>
        <small class="stamp-meta">${got ? day(got) : note}</small>
      </button>`
      })
      .join('')
    const places = (o.reverse ? route.waypoints.slice().reverse() : route.waypoints)
      .map((s) => {
        const date = day(t.previousWaypoints[s.name])
        const note = s.center ? '오천자전거길 인증센터로 가는 분기점' : '한강과 남한강 구간 경계'
        return `<div class="row"><div><b>${s.name}</b><p>${note}</p>
        ${date ? '<small>이전 경유 기록 · ' + date + '</small>' : ''}</div>
        <button data-stop="${route.stations.indexOf(s)}">둘러보기</button></div>`
      })
      .join('')
    dialog(
      '스탬프 수첩',
      `<div class="bookHeading">${o.short ? '요약 여행' : '전 구간 여행'} · ${journey()}</div>
      <div class="routeSummary bookSummary"><span id="mission">종주 인증 <b>${t.credited} / ${route.stamps.length}</b></span>
        <span>도장 수집 <b>${t.collected} / ${stamps.length}</b></span></div>
      <progress id="collection" aria-label="스탬프 수집" value="${t.collected}" max="${stamps.length}"></progress>
      ${hallEntry()}
      ${missed.length ? `<button id="revisitNext">${icon('RotateCcw')}<span>놓친 도장 ${missed.length}개<small>${missed[0].name}</small></span><b>다시 받기${icon('MoveRight')}</b></button>` : ''}
      ${t.boost && !t.browsing && !t.done ? '<p class="bookNote">부스터가 켜져 있어요. 도장을 받으려면 인증센터를 지나기 전에 꺼 주세요.</p>' : ''}
      <p class="bookNote">뚝섬과 광나루는 한 곳의 도장만 받아도 종주 인증 1곳으로 인정해요. ${northHint}</p>
      <details id="centerGuide">
        <summary>${icon('MapPinned')}인증센터 정보 <small>유인 ${staffed} · 무인 ${stamps.length - staffed}</small>${icon('ChevronDown')}</summary>
        <div class="centerBody">
          <div class="chooseCenter"><select id="chooseCenter" aria-label="인증센터 선택">
            ${stamps.map((s) => '<option value="' + (s.stamp - 1) + '">' + String(s.stamp).padStart(2, '0') + '　' + s.name + '</option>').join('')}
          </select>${icon('ChevronDown')}</div>
          <div class="stampFocus"><div id="centerSample"></div>
          <div><strong id="centerDistance"></strong><p id="centerPickup"></p>
          <small id="centerOffset"></small></div></div>
          <p id="registration"></p>
          <small>한국수자원공사 등록 주소 · 2026년 9월 기준</small>
          <small id="centerNote"></small>
          <a id="serviceHours" href="https://www.kwateromc.co.kr/www/contents.do?key=755" target="_blank" rel="noopener">창구 운영시간과 휴무일 ${icon('MoveRight')}</a>
          <div class="centerActions">
            <button id="visitCenter">${icon('Eye')}둘러보기</button>
            <a id="centerMap" target="_blank" rel="noopener">${icon('MapPinned')}위치 비교</a>
          </div>
          <div class="siteActions">
            <button id="viewCenter">${icon('View')}3D로 보기</button>
            <a id="centerField" target="_blank" rel="noopener noreferrer">현장 사진</a>
          </div>
          <p>본선은 한강 남단 광나루를 지납니다. 게임 도장은 실제 수첩 인증에 쓰이지 않습니다.</p>
          <a class="registryLink" target="_blank" rel="noopener" href="./accuracy.html?directory${suffix}">인증센터 ${stamps.length}곳과 선정 기준 ${icon('MoveRight')}</a>
        </div>
      </details>
      <div class="bookTabs" role="group" aria-label="수첩 보기 방식">
        <button id="collectionView" aria-pressed="true">${icon('Stamp')}내 수첩</button>
        <button id="patternView" aria-pressed="false">${icon('ScanEye')}전체 도안</button>
      </div>
      <p class="bookHint"></p>
      <div class="stamps">${cards}</div>
      <a id="shortList" target="_blank" rel="noopener" href="./stamps.html">도안과 등록 주소 26곳 한눈에 보기 ${icon('MoveRight')}</a><br>
      <a id="centerGallery" target="_blank" rel="noopener" href="./stamps.html#scenes">인증센터 3D 전경 26곳 둘러보기</a><br>
      <a id="artCredit" href="https://www.bike.go.kr/content.do?key=2006176999884" target="_blank" rel="noopener">도장 원본 · 행정안전부 자전거행복나눔 ${icon('MoveRight')}</a>
      <h3>경유지</h3><p class="bookNote">아래 두 곳은 본선 스탬프 수에 포함되지 않습니다.</p>
      <div id="waypoints">${places}</div>`,
      'Stamp',
    )
    if (missed.length) press('#revisitNext', () => startRevisit(missed[0]))
    const select = $('#chooseCenter') as HTMLSelectElement
    const showCenter = () => {
      const s = stamps[select.selectedIndex]
      const got = t.dateFor(s)
      $('#centerSample').innerHTML =
        stampArt(s.stamp) + '<small>' + (got ? day(got) : '도안 미리보기') + '</small>'
      $('#centerDistance').textContent =
        s.center.kind +
        ' · ' +
        (s.north ? '북단 ' + route.north!.distance + ' m' : basis + ' ' + km(s.at).toFixed(2) + ' km')
      $('#visitCenter').innerHTML = t.missed(s)
        ? icon('RotateCcw') + '다시 받기'
        : s.north
          ? icon('MapPinned') +
            (t.browsing
              ? '여행 복귀'
              : got
                ? '북단 다시 타기'
                : t.northProgress > 0
                  ? '북단 이어가기'
                  : '북단 출발')
          : icon('Eye') + '둘러보기'
      const photo = centerPhoto(s.stamp)
      const source = $('#centerField') as HTMLAnchorElement
      source.href = photo.field
      source.title = s.name + ' 현장 사진 · ' + photo.publisher + ' (새 창)'
      source.setAttribute('aria-label', source.title)
      $('#viewCenter').title = photo.feature
      $('#registration').textContent = s.center.address
      const hasDesk = s.center.kind === '유인'
      $('#serviceHours').hidden = !hasDesk
      $('#centerNote').textContent = hasDesk
        ? '유인 창구와 야외 부스가 따로 있어도 도장은 하나입니다. 두 위치가 다를 수 있습니다.'
        : s.name === '양평자전거쉼터'
          ? '코스도에 양평군립미술관으로 적힌 곳과 같은 인증 항목입니다.'
          : '등록 주소와 실제 무인 부스 위치가 다를 수 있습니다.'
      const marker = { mois: '행정안전부', bike: '자전거행복나눔 지도', osm: 'OSM' }[s.center.reference]
      $('#centerOffset').textContent =
        marker + ' 표지와 수집 지점 사이 직선거리 ' + s.center.offset.toFixed(1) + '\u00A0m'
      $('#centerPickup').textContent = t.missed(s)
        ? '다시 받기를 누르고 부스터를 끈 채 통과하세요. 본선 위치는 그대로 유지돼요.'
        : s.north
          ? t.browsing
            ? '둘러보기를 끝내면 북단으로 출발할 수 있어요.'
            : '한강북자전거길에서 부스를 지나면 수집합니다. 본선 위치는 그대로 저장됩니다.'
          : s.access
            ? '본선 분기점에서 수집합니다. 지도상 진입로는 약 ' +
              Math.round(s.access.metres) +
              '\u00A0m입니다.'
            : '본선에서 이 지점을 지나면 수집합니다.'
      ;($('#centerMap') as HTMLAnchorElement).href =
        './accuracy.html?' + (s.north ? 'directory&ttukseom' : 'm=' + s.at.toFixed(2)) + suffix
    }
    const guide = $('#centerGuide') as HTMLDetailsElement
    const northIndex = stamps.findIndex((s) => s.north)
    const openCenter = (index: number) => {
      select.selectedIndex = index
      showCenter()
      guide.open = true
      guide.scrollIntoView({ block: 'start' })
      select.focus({ preventScroll: true })
    }
    press('#northLink', () => openCenter(northIndex))
    const selected = stamps.findIndex((s) => s.stamp === requestedStamp)
    select.selectedIndex =
      selected >= 0
        ? selected
        : t.done && !t.northDate
          ? northIndex
          : stamps.findIndex((s) => s.stamp === (t.next ?? t.stops.at(-1)!).stamp)
    if (selected >= 0) guide.open = true
    press('#viewCenter', () => {
      const s = stamps[select.selectedIndex]
      if (s.north && !t.canSave) return switchBank()
      modal.close()
      if (s.north) lens.move(s.stamp)
      else lens.open(s)
    })
    press('#visitCenter', () => {
      const s = stamps[select.selectedIndex]
      if (t.missed(s)) return startRevisit(s)
      if (!s.north) return visitStop(route.stations.indexOf(s))
      if (t.browsing) {
        leave()
        passport(s.stamp)
      } else switchBank()
    })
    select.onchange = showCenter
    showCenter()
    bindStops('#waypoints [data-stop]')
    const showcase = (enabled: boolean) => {
      $('#collectionView').setAttribute('aria-pressed', String(!enabled))
      $('#patternView').setAttribute('aria-pressed', String(enabled))
      $('.stamps').classList.toggle('designs', enabled)
      $('.bookHint').textContent = enabled
        ? '도안을 누르면 인증센터 정보가 열려요. 수집 기록은 그대로 유지돼요.'
        : missed.length
          ? '놓친 도장을 누르면 다시 도전해요. 본선 위치와 이동 기록은 유지돼요.'
          : '본선 도장을 누르면 해당 위치로 이동해요. 둘러보기 중에는 수집되지 않아요.'
      all('.stamps .stamp').forEach((el, i) => {
        const s = stamps[i]
        const retry = !enabled && t.missed(s)
        el.onclick = () =>
          retry ? startRevisit(s) : enabled || s.north ? openCenter(i) : visitStop(route.stations.indexOf(s))
        if (!retry && (enabled || s.north)) el.setAttribute('aria-controls', 'centerGuide')
        else el.removeAttribute('aria-controls')
        el.setAttribute(
          'aria-label',
          el.dataset.description +
            (enabled
              ? ' 도안 정보'
              : retry
                ? ' 다시 방문해 스탬프 받기'
                : s.north
                  ? ' 방문 안내'
                  : ' 둘러보기'),
        )
      })
    }
    press('#collectionView', () => showcase(false))
    press('#patternView', () => showcase(true))
    showcase(designs)
  }
  function coverage() {
    const layer = route.atlas.online
    const hint = document.querySelector('#coverage')
    if (hint)
      hint.textContent =
        layer.state === 'off'
          ? '내장 지도 사용'
          : layer.state === 'loading'
            ? '주변 건물 조회 중'
            : layer.state === 'unavailable'
              ? '서비스에 연결하지 못해 내장 지도를 사용합니다.'
              : '행정안전부 · Esri Korea 주변 도형 ' + layer.count + '개'
  }
  route.atlas.onBuildings = coverage
  let loadingEffects = false
  let effectsFailed = false
  function qualitySwitch() {
    const button = document.querySelector<HTMLButtonElement>('#quality')
    if (!button) return
    button.disabled = loadingEffects
    button.textContent = loadingEffects ? '준비 중' : o.high ? '켜짐' : '꺼짐'
    button.classList.toggle('active', o.high)
    button.setAttribute('aria-pressed', String(o.high))
    $('#qualityInfo').textContent = effectsFailed
      ? '효과를 불러오지 못했습니다. 연결 후 다시 시도해 주세요.'
      : '접촉 그림자와 빛 번짐 효과'
    button.onclick = async () => {
      if (!o.high) {
        loadingEffects = true
        effectsFailed = false
        qualitySwitch()
        effectsFailed = !(await prepareHighEffects())
        if (!$('#loading').hidden || w.centerFocus) return
        loadingEffects = false
      }
      if (!effectsFailed) {
        o.high = !o.high
        w.setQuality(o.high)
        t.settings()
      }
      // A download can outlive the dialog. Refresh the current button only.
      qualitySwitch()
    }
  }
  function settings() {
    dialog(
      '여행 설정',
      travelOptions() +
        '<div class="row ride-sound"><div><label for="ride-volume">이동 효과음</label><p>' +
        (o.bike
          ? '체인 · 타이어 · 바람'
          : '발걸음 · ' + footSurfaces[walkingGround(t, w.pavement.enabled).material]) +
        '</p></div><button id="ride-listen" title="이동 효과음 6초 미리 듣기"></button>' +
        '<div class="ride-gain"><button id="ride-mute" aria-label="이동 효과음 음소거"></button>' +
        '<input id="ride-volume" type="range" min="0" max="100" step="1">' +
        '<output id="ride-level" for="ride-volume"></output></div>' +
        '<button id="ride-retry" hidden>효과음 재생 실패 · 다시 시도</button></div>' +
        directionOptions() +
        '<div class="row"><div><b>중심선 거리 표시</b><p>기본은 안내 633 km입니다. 켜면 지도에서 잰 ' +
        (t.length / 1000).toFixed(3) +
        ' km를 표시합니다.</p></div><button id="centreline" aria-label="중심선 거리 표시"></button></div>' +
        '<div class="row"><div><b>고화질</b><p id="qualityInfo">접촉 그림자와 빛 번짐 효과</p></div><button id="quality" aria-label="고화질"></button></div>' +
        '<div class="row"><div><b>해상도 자동 조절</b><p>이동이 끊길 때만 3D 해상도를 낮춥니다. 사진은 원래 해상도로 저장합니다.</p></div><button id="adaptive" aria-label="해상도 자동 조절"></button></div>' +
        '<div class="row"><div><b>온라인 건물</b><p id="coverage"></p></div><button id="online" aria-label="온라인 건물 표시"></button></div>' +
        '<div class="row"><div><b>움직임 줄이기</b><p>시점 흔들림과 배경 애니메이션 최소화</p></div><button id="still"></button></div>' +
        '<h3>조작 방법</h3><p>휴대폰에서는 왼쪽과 오른쪽 영역을 번갈아 아래로 당기세요. 컴퓨터에서는 A와 D 또는 좌우 방향키를 번갈아 누르세요. 자전거는 페달을 쉬면 관성으로 달립니다. S, ↓ 또는 브레이크를 짧게 누르면 정차하고 길게 누르면 누르는 동안만 감속합니다. M으로 발걸음과 자전거 소리만 켜고 끕니다. 라디오 음량은 라디오에서 조절하세요.</p>' +
        '<h3>부스터</h3><p>속도계의 번개 버튼이나 숫자키 1·2·3으로 2배·4배·8배를 선택하세요. 자동 주행과 자동 걷기에도 적용됩니다. 도장을 받으려면 인증센터를 지나기 전에 × 또는 0을 눌러 해제하세요.</p>' +
        '<h3>놓친 도장 다시 받기</h3><p>수첩에서 부스터로 놓친 도장을 누른 뒤 부스터를 끄고 인증센터를 다시 지나세요. 자동 이동으로도 받을 수 있어요. 재방문을 마치면 원래 위치에서 이어 갑니다.</p>' +
        '<h3>풍경 감상</h3><p>화면을 드래그하면 주변을 볼 수 있습니다. 두 번 누르면 정면으로 돌아옵니다. C로 시점을 바꾸고 스페이스바로 자동 이동을 시작하거나 멈춥니다. H로 조작 화면을 숨기거나 표시합니다. P로 풍경 사진을 저장할 수 있습니다.</p>' +
        '<div class="row"><b>조작 화면</b><button id="focus">풍경만 보기</button></div>' +
        '<div class="row"><div><b>여행 기록</b><p>' +
        (t.canSave ? '이 브라우저에 자동 저장됩니다.' : '저장소에 접근할 수 없습니다.') +
        '</p></div>' +
        '<button id="clear" class="danger">기록 초기화</button></div>' +
        '<h3>데이터</h3><p><a href="./sources.html" target="_blank" rel="noopener">지도와 3D 자료 출처</a> · 실제 인증과 별개인 가상 여행입니다.</p>',
      'Settings',
    )
    drawRideVolume()
    press('#ride-mute', toggleRideSound)
    press('#ride-listen', () => rideAudio.preview())
    press('#ride-retry', () => rideAudio.retry())
    const volume = $('#ride-volume') as HTMLInputElement
    volume.oninput = () => {
      o.rideVolume = volume.valueAsNumber / 100
      o.rideMuted = false
      if (o.rideVolume && (t.speed > 0 || t.auto) && !rideAudio.previewing) rideAudio.unlock()
      if (!o.rideVolume) rideAudio.silence()
      drawRideVolume()
      t.settings()
    }
    const setSwitch = (id: string, value: boolean, fn: () => void) => {
      const el = $(id)
      el.textContent = value ? '켜짐' : '꺼짐'
      el.classList.toggle('active', value)
      el.setAttribute('aria-pressed', String(value))
      el.onclick = () => {
        fn()
        t.settings()
        setSwitch(id, !value, fn)
      }
    }
    setSwitch('#centreline', o.centreline, () => {
      o.centreline = !o.centreline
      previousPosition = -1
    })
    qualitySwitch()
    setSwitch('#adaptive', o.adaptive, () => (o.adaptive = !o.adaptive))
    setSwitch('#online', o.online, () => {
      o.online = !o.online
      route.atlas.setOnline(o.online)
      coverage()
    })
    coverage()
    setSwitch('#still', o.reduced, () => (o.reduced = !o.reduced))
    bindDirections()
    press('#style', changeLength)
    if (excursion) {
      for (const sel of ['#style', '#clear', '#centreline'])
        $(sel).closest<HTMLElement>('.row')!.hidden = true
    }
    press('#focus', () => {
      modal.close()
      focus()
    })
    press('#clear', () => {
      dialog(
        '현재 기록을 지울까요?',
        '<p>' +
          (o.short ? '요약 여행' : '전 구간 여행') +
          ' ' +
          journey() +
          '의 본선과 뚝섬 북단 이동 기록, 도장을 모두 지우고 ' +
          (o.reverse ? '부산' : '인천') +
          '에서 다시 시작합니다. 반대 방향의 기록은 유지됩니다.</p>',
        'RotateCcw',
        '<div class="footer"><button id="back" class="alt">취소</button><button id="confirm" class="primary">초기화</button></div>',
      )
      press('#back', settings)
      press('#confirm', () => {
        modal.close()
        t.reset()
        resetScenic()
        sync()
      })
    })
  }
  function focus() {
    menuOpen = !menuOpen
    document.body.classList.toggle('clean', menuOpen)
    closePanels()
  }
  document.addEventListener('click', (e) => {
    if (menuOpen && e.target === $('#world') && !w.dragged) focus()
  })
  press('#hall', hall)
  press('#book', () => passport())
  press('#course', itinerary)
  press('#map', itinerary)
  press('#settings', settings)
  press('#leave', leave)
  function setCamera(i: number) {
    view = i
    closePanels()
    w.setView(i)
    if (!t.browsing) {
      o.view = i
      t.settings()
    }
    sync()
  }
  press('#view', () => {
    const open = views.hidden
    closePanels()
    if (open) {
      views.hidden = false
      $('#view').setAttribute('aria-expanded', 'true')
      views.innerHTML = cameraNames
        .map(
          (name, i) =>
            '<button class="' +
            (i === view ? 'active' : '') +
            '">' +
            icon(cameraIcons[i]) +
            name +
            (i === view ? icon('Check') : '') +
            '</button>',
        )
        .join('')
      all('#views button').forEach((el, i) => (el.onclick = () => setCamera(i)))
      views.insertAdjacentHTML(
        'beforeend',
        '<button id="photo">' +
          icon('Camera') +
          '사진 저장</button>' +
          '<button id="sights">' +
          icon('MountainSnow') +
          '풍경 둘러보기</button>',
      )
      if (view === 1) {
        const current = Math.round(w.zoom * 100)
        $('#photo').insertAdjacentHTML(
          'beforebegin',
          `<label for="follow-zoom" id="zoom-label">인물 확대 <span>${current}%</span><input id="follow-zoom" type="range" min="0" max="100" step="5" value="${current}"></label>`,
        )
        const zoom = $('#follow-zoom') as HTMLInputElement
        zoom.oninput = () => {
          w.zoom = zoom.valueAsNumber / 100
          $('#zoom-label span').textContent = zoom.value + '%'
          if (!t.browsing) {
            o.zoom = w.zoom
            t.settings()
          }
        }
      }
      press('#photo', photo)
      if (excursion) $('#sights').hidden = true
      else press('#sights', gallery)
    }
  })
  press('#sun', () => {
    const open = light.hidden
    closePanels()
    if (!open) return
    light.hidden = false
    $('#sun').setAttribute('aria-expanded', 'true')
    const choices: Weather[] = ['morning', 'day', 'afternoon', 'golden', 'dusk']
    const buttons = (
      type: string,
      entries: string[],
      symbols: Record<string, Icon>,
      title: (v: string) => string,
    ) =>
      entries
        .map(
          (key) =>
            `<button type="button" data-${type}="${key}" aria-label="${title(key)}" title="${title(key)}">${icon(symbols[key])}${title(key)}</button>`,
        )
        .join('')
    light.innerHTML = `
      <h3>날씨</h3>
      <div role="group" aria-label="날씨">${buttons('weather', [...conditions], conditionIcons, (x) => conditionsKo[x as Condition])}</div>
      <label id="amount-row" for="amount"><span id="kind"></span>
        <input id="amount" type="range" min="15" max="100" step="5" value="${Math.round(o.intensity * 100)}">
        <span id="amount-value" class="reading">${Math.round(o.intensity * 100)}%</span>
      </label>
      <h3>시간대</h3>
      <div role="group" aria-label="시간대">${buttons('time', choices, weatherIcons, (x) => lightLabel(x as Weather))}</div>
      <label for="ev">노출
        <input id="ev" type="range" min="-1" max="1" step="0.1" value="${o.ev}">
        <output>${o.ev.toFixed(1)} EV</output>
      </label>
      <label for="focus">먼 곳 흐림
        <input id="focus" type="range" min="0" max="150" step="5" value="${Math.round(o.softness * 100)}">
        <span id="focus-value" class="reading">${Math.round(o.softness * 100)}%</span>
      </label>
      <label for="wet"><input id="wet" type="checkbox"><span id="wet-copy"></span></label>`
    lightingState()
    light.scrollTop = 0
    const wet = $('#wet') as HTMLInputElement
    wet.onchange = () => {
      wetGround = o.wet = wet.checked
      lightingState()
      t.settings()
    }
    for (const el of all('[data-weather]'))
      el.onclick = () => {
        void illuminate(weather, false, el.dataset.weather as Condition)
      }
    for (const el of all('[data-time]'))
      el.onclick = () => {
        void illuminate(el.dataset.time as Weather, true)
      }
    const slider = (key: string, update: (n: number) => void) => {
      const range = $('#' + key) as HTMLInputElement
      range.oninput = () => {
        update(range.valueAsNumber / 100)
        $('#' + key + '-value').textContent = range.value + '%'
        t.settings()
      }
    }
    slider('amount', (n) => w.lights.intensity((o.intensity = n)))
    slider('focus', (n) => (w.lights.uniforms.distanceSoftness.value = o.softness = n))
    const exposure = $('#ev') as HTMLInputElement
    exposure.oninput = () => {
      o.ev = Number(exposure.value)
      w.lights.exposure(o.ev)
      $('#lighting output').textContent = o.ev.toFixed(1) + ' EV'
      t.settings()
    }
  })
  if (!document.fullscreenEnabled) $('#expand').hidden = true
  press('#expand', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    } catch {
      notify('이 창에서는 전체 화면을 사용할 수 없어요.', 'Expand')
    }
  })
  document.onfullscreenchange = () => {
    const el = $('#expand'),
      on = !!document.fullscreenElement
    el.innerHTML = icon(on ? 'Minimize' : 'Maximize')
    el.title = on ? '전체 화면 종료' : '전체 화면'
    el.setAttribute('aria-label', el.title)
  }
  const brake = $('#brake') as HTMLButtonElement
  let hold: { input: string; started: number } | undefined
  function pressBrake(input: string) {
    if (hold || modal.open || !o.bike || t.done) return
    if (t.braking) {
      t.brake(false)
    } else if (t.speed > 0 || t.auto) {
      t.brake(true)
      hold = { input, started: performance.now() }
    }
    sync()
  }
  function liftBrake(input: string, abort = false) {
    if (input !== hold?.input) return
    // A tap latches the brakes until stopped. A long pull modulates speed.
    if (t.braking && (abort || performance.now() - hold.started >= 240)) t.brake(false)
    hold = undefined
    brakeState()
  }
  function brakeState() {
    const active = t.braking
    const show = o.bike && !t.done && (t.speed > 0 || active || !!hold)
    if (brake.hidden === show) {
      brake.hidden = !show
      $('#gesture').hidden = show
    }
    if (active !== brake.classList.contains('applied')) {
      brake.classList.toggle('applied', active)
      brake.setAttribute('aria-pressed', String(active))
      brake.querySelector('span')!.textContent = active ? '제동 중' : '브레이크'
    }
  }
  brake.onpointerdown = (e) => {
    if (e.button !== 0) return
    brake.setPointerCapture(e.pointerId)
    pressBrake('p' + e.pointerId)
  }
  brake.onpointerup = (e) => liftBrake('p' + e.pointerId)
  brake.onlostpointercapture = brake.onpointercancel = (e) => liftBrake('p' + e.pointerId, true)
  brake.onclick = (e) => {
    if (e.detail === 0) {
      pressBrake('assist')
      liftBrake('assist')
    }
  }
  brake.oncontextmenu = (e) => e.preventDefault()
  window.addEventListener('keyup', (e) => liftBrake(e.code))
  window.addEventListener('blur', () => {
    if (hold) liftBrake(hold.input, true)
  })
  const automatic = () => {
    if (t.done) {
      finish()
      return
    }
    if (t.auto) {
      t.pause()
      rideAudio.silence()
    } else {
      rideAudio.unlock()
      t.mode(o.bike, true)
    }
    sync()
  }
  press('#auto', automatic)
  const boostChoices = all('[data-boost]')
  function showBoost() {
    const level = t.boost
    const label = level ? 2 ** level + '배' : '부스터'
    const name = level ? '부스터 ' + level + '단 ' + label + ' · 스탬프 미획득' : '부스터'
    $('#boostControl').classList.toggle('active', !!level)
    $('#boostOff').hidden = !level
    $('#booster span').textContent = label
    booster.title = name + ' (0–3)'
    booster.setAttribute('aria-label', name)
    for (const button of boostChoices)
      button.setAttribute('aria-pressed', String(Number(button.dataset.boost) === level))
    for (const el of [$('#book'), $('#target')]) {
      if (el.classList.contains('boosted') === !!level) continue
      el.classList.toggle('boosted', !!level)
      el.querySelector('svg')!.outerHTML = icon(level ? 'Lock' : 'Stamp')
    }
  }
  function chooseBoost(level: number) {
    const hadFocus = boostPanel.contains(document.activeElement) || document.activeElement === $('#boostOff')
    const previous = t.boost
    t.setBoost(level)
    boostPanel.hidden = true
    booster.setAttribute('aria-expanded', 'false')
    showBoost()
    if (hadFocus) booster.focus({ preventScroll: true })
    if (
      previous !== level &&
      !t.browsing &&
      !t.done &&
      (toast.hidden || !toast.matches('.stamp-note,.collected'))
    ) {
      if (level && !previous) notify('부스터 사용 중 · 스탬프 수집 불가', 'Lock')
      else if (!level) notify('부스터 해제 · 스탬프 수집 가능', 'Stamp')
    }
  }
  booster.onclick = (event) => {
    const show = boostPanel.hidden
    closePanels()
    if (!show) return
    boostPanel.hidden = false
    booster.setAttribute('aria-expanded', 'true')
    if (event.detail === 0 && booster.matches(':focus-visible'))
      boostChoices[t.boost].focus({ preventScroll: true })
  }
  for (const button of boostChoices) button.onclick = () => chooseBoost(Number(button.dataset.boost))
  press('#boostOff', () => chooseBoost(0))
  function travelMode(bike: boolean) {
    if (o.bike === bike) return
    t.mode(bike, t.auto)
    rideAudio.changeMode()
    sync()
  }
  press('#walk', () => travelMode(false))
  press('#bike', () => travelMode(true))
  function nextKey() {
    for (const el of pads) el.classList.toggle('next', !t.auto && Number(el.dataset.step) === -t.last)
  }
  function impulse(side: number, force = 1) {
    if (t.done) {
      finish()
      return
    }
    if (modal.open) return
    const wasAuto = t.auto
    if (t.step(side, force)) {
      rideAudio.unlock()
      if (wasAuto) sync()
      nextKey()
      for (const btn of pads.filter((b) => Number(b.dataset.step) === side)) {
        btn.classList.add('on')
        window.setTimeout(() => btn.classList.remove('on'), 156)
      }
    } else {
      for (const btn of pads.filter((b) => Number(b.dataset.step) !== side)) {
        if (!o.reduced)
          btn.animate(
            [
              { transform: 'translateY(0)' },
              { transform: 'translateY(5px)' },
              { transform: 'translateY(0)' },
            ],
            { duration: 210 },
          )
      }
    }
  }
  // Some touch browsers suppress the compatibility click right after
  // rotating or completing a swipe. This includes the first tap on the
  // receipt that opens while the last footstep is finishing.
  // Cancelling touchend consumes the subsequent emulated mouse events.
  // Native pointer gestures, scrolling the panels, and keyboard clicks
  // continue through their original paths.
  for (const controls of [hud, modal]) {
    let tap: { button: HTMLButtonElement; x: number; y: number; id: number; start: number } | undefined
    controls.addEventListener(
      'touchstart',
      (e) => {
        const button = (e.target as Element).closest<HTMLButtonElement>('button:not([data-step]):not(#brake)')
        tap = undefined
        if (!button || e.touches.length !== 1) return
        const touch = e.changedTouches[0]
        tap = { button, x: touch.clientX, y: touch.clientY, id: touch.identifier, start: e.timeStamp }
      },
      { passive: true },
    )
    const moved = (touch: Touch) =>
      !tap || touch.identifier !== tap.id || Math.hypot(touch.clientX - tap.x, touch.clientY - tap.y) > 12
    controls.addEventListener(
      'touchmove',
      (e) => {
        if (tap && moved(e.changedTouches[0])) tap = undefined
      },
      { passive: true },
    )
    controls.addEventListener('touchcancel', () => (tap = undefined), { passive: true })
    controls.addEventListener(
      'touchend',
      (e) => {
        if (!tap) return
        const touch = e.changedTouches[0]
        const { button, start } = tap
        const click =
          e.cancelable &&
          !e.touches.length &&
          !moved(touch) &&
          e.timeStamp - start < 700 &&
          button.contains(document.elementFromPoint(touch.clientX, touch.clientY))
        tap = undefined
        if (click) {
          e.preventDefault()
          button.click()
        }
      },
      { passive: false },
    )
  }
  const drags = new Map<number, { y: number; hit: boolean }>()
  for (const pad of pads) {
    const side = Number(pad.dataset.step)
    pad.onpointerdown = (e) => {
      if (e.button !== 0) return
      pad.setPointerCapture(e.pointerId)
      drags.set(e.pointerId, { y: e.clientY, hit: false })
    }
    const drag = (e: PointerEvent) => {
      const data = drags.get(e.pointerId)
      if (!data || data.hit) return
      const dy = e.clientY - data.y
      if (dy >= clamp(pad.clientHeight * 0.29, 23, 42)) {
        data.hit = true
        impulse(side, clamp(dy / 42, 0.84, 1.22))
      }
    }
    pad.onpointermove = drag
    pad.onpointerup = (e) => {
      drag(e)
      const data = drags.get(e.pointerId)
      if (data?.hit && !t.done) rideAudio.unlock()
      if (
        data &&
        !data.hit &&
        Math.abs(e.clientY - data.y) < 9 &&
        (!pad.classList.contains('pad') || e.pointerType === 'mouse')
      )
        impulse(side)
      drags.delete(e.pointerId)
    }
    pad.onlostpointercapture = (e) => drags.delete(e.pointerId)
    pad.onclick = (e) => {
      if (e.detail === 0) impulse(side)
    }
  }
  window.addEventListener('keydown', (e) => {
    if (!$('#loading').hidden || w.centerFocus) return
    if (e.ctrlKey || e.altKey || e.metaKey) return
    if (e.code === 'KeyM' && (!modal.open || $('#ride-mute'))) {
      if (!e.repeat) toggleRideSound()
      e.preventDefault()
      return
    }
    if (modal.open) return
    if (e.code === 'Escape' && radio.open) {
      radio.close(true)
      e.preventDefault()
      return
    }
    if (e.code === 'KeyR' && !menuOpen) {
      if (!e.repeat) radio.toggle()
      e.preventDefault()
      return
    }
    if (e.code === 'Space' && (e.target as Element).closest?.('#radio,#radio-panel,#radio-mini')) return
    if (e.code === 'Escape' && (!light.hidden || !views.hidden || !boostPanel.hidden)) {
      const button = !boostPanel.hidden ? booster : light.hidden ? $('#view') : $('#sun')
      closePanels()
      button.focus({ preventScroll: true })
      e.preventDefault()
      return
    }
    if (
      e.target instanceof HTMLInputElement &&
      !['KeyS', 'KeyA', 'KeyD', 'KeyP', 'KeyH', 'KeyC'].includes(e.code)
    )
      return
    if (e.target === brake && e.code === 'Space') return
    if (e.code === 'Space' && boostPanel.contains(e.target as Node)) return
    if (/^(Digit|Numpad)[0-3]$/.test(e.code) && !e.shiftKey && !radio.open) {
      e.preventDefault()
      if (!e.repeat) chooseBoost(Number(e.code.slice(-1)))
      return
    }
    if ((e.code === 'KeyS' || e.code === 'ArrowDown') && o.bike) {
      e.preventDefault()
      if (!e.repeat) pressBrake(e.code)
      return
    }
    if (e.code === 'Escape') {
      closePanels()
      if (menuOpen) focus()
      else if (t.browsing || t.revisiting || excursion) leave()
      return
    }
    if (!['KeyA', 'KeyD', 'KeyC', 'KeyH', 'KeyP', 'Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) return
    e.preventDefault()
    if (e.repeat) return
    if (e.code === 'Space') automatic()
    else if (e.code === 'KeyC') setCamera((view + 1) % 3)
    else if (e.code === 'KeyP') void photo()
    else if (e.code === 'KeyH') focus()
    else impulse(['KeyA', 'ArrowLeft'].includes(e.code) ? -1 : 1)
  })
  function sync() {
    previousPosition = -5
    lastSecond = -1
    mapsAt = -200
    w.setDirection(t.direction)
    if (!excursion) {
      $('#course .cities').innerHTML = origin() + icon('MoveRight') + destination()
      $('#leave').innerHTML = icon('Undo2') + (t.revisiting ? '재방문 종료' : '여행으로 복귀')
    } else {
      $('#course .cities').textContent = t.browsing ? '뚝섬 재방문' : '뚝섬 선택 구간'
    }
    for (const [mode, active] of [
      ['bike', o.bike],
      ['walk', !o.bike],
    ] as const) {
      $('#' + mode).classList.toggle('active', active)
      $('#' + mode).setAttribute('aria-pressed', String(active))
    }
    showBoost()
    brakeState()
    const auto = $('#auto')
    auto.classList.toggle('active', t.auto)
    auto.setAttribute('aria-pressed', String(t.auto))
    auto.innerHTML =
      icon(t.auto ? 'Pause' : 'Play') +
      '<span>' +
      (t.auto ? '일시 정지' : o.bike ? '자동 주행' : '자동 걷기') +
      '</span>'
    $('#help').textContent = t.auto ? '직접 이동하기' : o.bike ? '번갈아 눌러 페달 밟기' : '번갈아 눌러 걷기'
    $('#gesture').textContent = t.auto ? '자동 이동 중' : '좌우를 번갈아 아래로 당기세요'
    $('#view').innerHTML =
      icon(cameraIcons[view]) + '<span>' + cameraNames[view] + '</span>' + icon('ChevronsUpDown')
    $('#short').hidden = !!excursion || !o.short || t.browsing || t.revisiting
    $('#leave').hidden = !excursion && !t.browsing && !t.revisiting
    $('#count').textContent = String(t.collected)
    $('#hall').classList.toggle('complete', t.collected === 26)
    $('#book .total').textContent = '/ ' + passportSize
    nextKey()
  }
  if (excursion) {
    $('#course').setAttribute('aria-label', '한강 북단 구간 안내')
    $('#course .headline').innerHTML = icon('Route') + '한강북자전거길' + icon('ChevronDown')
    $('#leave').innerHTML = icon('Undo2') + '본선으로'
    $('#book').setAttribute('aria-label', '뚝섬 스탬프')
  }
  sync()
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      t.refreshPassport()
      sync()
    }
  })
  window.addEventListener('storage', (event) => {
    if (event.key !== null && !event.key.startsWith('realtour.v1.')) return
    if (event.key?.endsWith('.options')) return
    const before = t.collected
    t.refreshPassport()
    if (before === t.collected) return
    sync()
    if (modal.open && $('#chooseCenter')) {
      const selected = ($('#centerGuide') as HTMLDetailsElement).open
        ? Number(($('#chooseCenter') as HTMLSelectElement).value) + 1
        : undefined
      passport(selected, $('#patternView').getAttribute('aria-pressed') === 'true')
    }
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      rideAudio.silence(true)
      t.save()
    }
  })
  window.addEventListener('pagehide', (event) => {
    if (event.persisted) rideAudio.silence(true)
    else rideAudio.dispose()
    t.save()
  })
  $('#world').addEventListener('webglcontextlost', () => rideAudio.dispose())
  let walkWarning = false
  function update(dt: number) {
    if (w.centerFocus) {
      lens.tile()
      return true
    }
    const ready = w.ready(t.position)
    $('#loadingTile').hidden = ready
    if (!modal.open && ready) {
      const before = t.position
      const { skipped, reached, awarded } = t.tick(dt)
      if (!skipped && !reached && t.position !== before) {
        for (const s of route.waypoints)
          if ((s.at - before) * t.direction > 0 && (t.position - s.at) * t.direction >= 0)
            notify(
              s.name + ' · 본선 스탬프 없음',
              'MapPinned',
              undefined,
              s.center
                ? '오천자전거길 인증센터로 가는 분기점입니다.'
                : '한강과 남한강 구간이 만나는 경유지입니다.',
            )
      }
      if (skipped && t.next) {
        if (!o.reduced) $('#world').animate([{ opacity: 0.1 }, { opacity: 1 }], { duration: 600 })
        if (toast.hidden || !toast.classList.contains('stamp-note'))
          notify(t.next.name + ' 90m 앞', 'Navigation')
      }
      if (reached) {
        if (awarded) {
          const stamp = t.stops[t.count - 1]
          notify(stamp.name + ' 스탬프 획득', 'Stamp', t.count - 1)
          $('#count').textContent = String(t.collected)
          $('#hall').classList.toggle('complete', t.collected === 26)
          if (!o.reduced)
            $('#book').animate(
              [{ transform: 'scale(1)' }, { transform: 'scale(1.09)' }, { transform: 'scale(1)' }],
              { duration: 480 },
            )
        }
        if (t.done) {
          sync()
          finish()
        }
        if (t.browsing && !excursion) previewStamp(t.count - 1)
        else if (!t.browsing && !awarded) {
          notify(
            t.stops[t.count - 1].name + ' · 스탬프 미획득',
            'Lock',
            undefined,
            t.done
              ? '부스터를 켠 채 인증센터를 지났어요.'
              : '부스터를 켠 채 통과했어요.\n수첩에서 다시 방문해 받을 수 있어요.',
          )
        }
      }
      if (t.auto !== $('#auto').classList.contains('active')) sync()
    }
    const m = t.position
    rideAudio.update(ready && !modal.open, w.pavement.enabled, view, radio.audible)
    const restricted = !o.bike && route.link(m).noFoot
    if (!restricted) walkWarning = false
    else if (!walkWarning && (toast.hidden || !toast.classList.contains('stamp-note'))) {
      notify('실제 지도에 보행 금지로 표시된 구간입니다', 'Footprints')
      walkWarning = true
    }
    if (previousPosition !== m || mapVersion !== route.atlas.version) {
      radio.move(excursion ? 49139 : m)
      previousPosition = m
      const guide = t.guideAt(m)
      $('#km').textContent = excursion
        ? guide.toFixed(3)
        : o.centreline
          ? (t.metresAt(m) / 1000).toFixed(3)
          : guide.toFixed(2)
      const total = excursion
        ? '북단 ' + excursion.distance + ' m'
        : o.centreline
          ? '중심선 ' + (t.length / 1000).toFixed(3) + ' km'
          : '안내 633 km'
      if ($('#distanceTotal').textContent !== total) $('#distanceTotal').textContent = total
      const slope = t.grade
      $('#altitude').textContent = '고도 ' + Math.round(route.elevation(m)) + ' m'
      $('#incline').textContent =
        '경사 ' + (slope >= 0.05 ? '+' : '') + (Math.abs(slope) < 0.05 ? '0.0' : slope.toFixed(1)) + '%'
      $('#progress').style.width =
        (excursion || o.centreline ? t.metresAt(m) / t.length : guide / 633) * 100 + '%'
      if (Math.abs(m - mapsAt) > 1.6 || mapVersion !== route.atlas.version) {
        minimap($('#map canvas') as HTMLCanvasElement, route, m, t.direction)
        mapsAt = m
        mapVersion = route.atlas.version
      }
    }
    const seconds = Math.floor(t.elapsed)
    if (seconds !== lastSecond) {
      lastSecond = seconds
      $('#clock').textContent = duration(seconds)
    }
    brakeState()
    const kph = (t.speed * 3.6).toFixed(1)
    if ($('#speed').textContent !== kph) $('#speed').textContent = kph
    return !modal.open
  }
  return { update, modal, passport, hall, lens }
}
