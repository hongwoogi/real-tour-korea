import { CenterFocus, type FrameType } from './center-focus'
import { centerPhoto } from './center-photos'
import type { Stamp } from './route'
import type { Trip } from './trip'
import type { World } from './world'
import { landmarkNotes, landmarkPhotos, vistas } from './center-vistas'
import './center-view.css'

export function centerLens(trip: Trip, world: World, back: (stamp: number) => void) {
  const box = document.createElement('dialog')
  box.id = 'centerLens'
  box.setAttribute('aria-labelledby', 'lensTitle')
  box.innerHTML = `
    <div id="orbit" tabindex="-1" aria-label="드래그로 회전, 두 손가락이나 휠로 확대" role="group"></div>
    <header>
      <div class="location" aria-live="polite">
        <small><span id="siteIndex"></span>　인증센터</small>
        <h2 id="lensTitle"></h2>
        <p id="lensNote"></p>
      </div>
      <button id="exitLens" aria-label="인증센터 보기 닫기" title="닫기 (Esc)">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 5L19 19M5 19L19 5"/></svg>
      </button>
    </header>
    <div id="lensLoading" role="status" hidden>주변을 불러오는 중</div>
    <div class="lensZoom">
      <button data-enlarge="0.8" aria-label="확대" title="확대 (+)">+</button>
      <button data-enlarge="1.25" aria-label="축소" title="축소 (−)">−</button>
    </div>
    <footer>
      <div class="siteLinks">
        <button id="lensBook">인증수첩</button>
        <a id="siteSource" target="_blank" rel="noopener noreferrer">현장 사진</a>
      </div>
      <div class="lensModes" role="group" aria-label="관찰 시점">
        <button data-frame="site">전경</button>
        <button data-frame="door">부스</button>
        <button data-frame="high">위에서</button>
        <button data-frame="landmark" hidden></button>
      </div>
      <div class="lensMove">
        <button id="prevSite" title="이전 센터" aria-label="이전 인증센터">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M14 5L7 12L14 19"/></svg>
        </button>
        <button id="nextSite" title="다음 센터" aria-label="다음 인증센터">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M10 5L17 12L10 19"/></svg>
        </button>
      </div>
    </footer>`
  const $ = (selector: string) => box.querySelector<HTMLElement>(selector)!
  const orbit = $('#orbit')
  const pressed = new Map<number, [number, number]>()
  let returnToBook = false
  let previousFocus: HTMLElement | null
  let current: CenterFocus
  let lastRadius = 0
  const digits = (n: number) => String(n).padStart(2, '0')
  const link = (number?: number, mode?: FrameType) => {
    const url = new URL(location.href)
    for (const key of ['center', 'angle', 'passport']) url.searchParams.delete(key)
    if (number) url.searchParams.set('center', String(number))
    if (mode && mode !== 'site') url.searchParams.set('angle', mode)
    return url
  }
  function selectMode(mode: FrameType) {
    const n = current.stamp.stamp
    pressed.clear()
    current.dragging = false
    const place = vistas[n]?.[0]
    if (mode === 'landmark' && !place) mode = 'site'
    current.reset(mode)
    world.renderedCenter = undefined
    const model = $('[data-frame="landmark"]')
    model.hidden = !place
    model.textContent = place ?? ''
    for (const button of box.querySelectorAll<HTMLElement>('[data-frame]'))
      button.setAttribute('aria-pressed', String(button.dataset.frame === mode))
    const src = $('#siteSource') as HTMLAnchorElement
    const photo = centerPhoto(n)
    const landmark = mode === 'landmark'
    $('#lensNote').textContent = landmark ? landmarkNotes[n] : photo.feature
    src.href = landmark ? landmarkPhotos[n] : photo.field
    src.textContent = landmark ? '거점 사진' : '현장 사진'
    src.title = landmark
      ? place + ' 거점 사진 (새 창)'
      : current.stamp.name + ' 현장 사진 · ' + photo.publisher + ' (새 창)'
    src.setAttribute('aria-label', src.title)
    history.replaceState(history.state, '', link(n, mode))
  }
  function open(stamp: Stamp, book = true, mode: FrameType = 'site') {
    const n = stamp.stamp
    if (!box.open) {
      document.body.append(box)
      previousFocus = document.activeElement as HTMLElement | null
      returnToBook = book
    }
    current = world.centerFocus = new CenterFocus(stamp)
    $('#lensTitle').textContent = stamp.name
    $('#siteIndex').textContent = digits(n) + ' / 26'
    selectMode(mode)
    document.body.classList.add('observing')
    if (!box.open) {
      box.showModal()
      orbit.focus({ preventScroll: true })
    }
    tile()
  }
  function tile() {
    const busy = !world.ready(current.at) || world.renderedCenter !== current
    const info = $('#lensLoading')
    const missing = !busy && current.missing
    info.hidden = !busy && !missing
    const message = missing
      ? '이 위치의 3D 모델을 찾지 못했습니다. 사진 링크를 열어 보세요.'
      : '주변을 불러오는 중'
    if (info.textContent !== message) info.textContent = message
    info.classList.toggle('missing', missing)
    box.classList.toggle('loadingCenter', busy)
  }
  function move(number: number) {
    const next = trip.route.stamps.find((s) => s.stamp === number)
    if (next) {
      open(next, returnToBook, current?.mode ?? 'site')
      return
    }
    // The Seoul north bank uses a different route dataset. Take the same
    // transition as the passport, without ever seeking either Rust journey.
    trip.save()
    if (!trip.canSave) {
      $('#lensNote').textContent = '현재 위치를 저장할 수 없어 한강 구간 전환을 멈췄어요.'
      return
    }
    const url = link(number, box.open ? current.mode : undefined)
    if (!box.open || returnToBook) url.searchParams.set('passport', String(number))
    if (!trip.options.online) url.searchParams.set('offline', '')
    url.searchParams.delete('ttukseom')
    location.assign(url)
  }
  function close(book = returnToBook) {
    if (!box.open) return
    const n = current.stamp.stamp
    pressed.clear()
    box.close()
    box.remove()
    document.body.classList.remove('observing')
    world.centerFocus = undefined
    world.renderedCenter = undefined
    const url = link()
    if (trip.canSave && trip.route.excursion && !url.searchParams.has('ttukseom')) {
      url.searchParams.set('passport', '4')
      location.replace(url)
      return
    }
    history.replaceState(history.state, '', url)
    if (book) back(n)
    else previousFocus?.focus({ preventScroll: true })
  }
  const adjacent = (step: number) => move(1 + ((current.stamp.stamp - 1 + step * trip.direction + 26) % 26))
  const previous = () => adjacent(-1)
  const next = () => adjacent(1)
  $('#exitLens').onclick = () => close()
  $('#lensBook').onclick = () => close(true)
  $('#prevSite').onclick = previous
  $('#nextSite').onclick = next
  box.oncancel = (e) => {
    e.preventDefault()
    close()
  }
  for (const button of box.querySelectorAll<HTMLElement>('[data-frame]'))
    button.onclick = () => selectMode(button.dataset.frame as FrameType)
  for (const button of box.querySelectorAll<HTMLElement>('[data-enlarge]'))
    button.onclick = () => current.magnify(Number(button.dataset.enlarge))
  box.onkeydown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    e.stopPropagation()
    const action: Record<string, () => void> = {
      ArrowLeft: () => current.rotate(-0.134, 0),
      ArrowRight: () => current.rotate(0.134, 0),
      ArrowUp: () => current.rotate(0, 0.091),
      ArrowDown: () => current.rotate(0, -0.091),
      '+': () => current.magnify(0.814),
      '=': () => current.magnify(0.814),
      '-': () => current.magnify(1.232),
      '0': () => current.reset(current.mode),
      PageUp: previous,
      PageDown: next,
      Escape: () => close(),
    }
    if (Object.hasOwn(action, e.key)) {
      e.preventDefault()
      action[e.key]()
    }
  }
  const radius = () => {
    const [a, b] = [...pressed.values()]
    return b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 0
  }
  orbit.onpointerdown = (e) => {
    if (e.button !== 0) return
    orbit.setPointerCapture(e.pointerId)
    pressed.set(e.pointerId, [e.clientX, e.clientY])
    lastRadius = radius()
    current.dragging = true
  }
  orbit.onpointermove = (e) => {
    const from = pressed.get(e.pointerId)
    if (!from) return
    pressed.set(e.pointerId, [e.clientX, e.clientY])
    if (pressed.size === 1) current.rotate((from[0] - e.clientX) * 0.0068, (e.clientY - from[1]) * 0.0041)
    else {
      const next = radius()
      if (lastRadius > 8 && next > 8) current.magnify(lastRadius / next)
      lastRadius = next
    }
  }
  orbit.onlostpointercapture = orbit.onpointercancel = (e) => {
    pressed.delete(e.pointerId)
    current.dragging = pressed.size > 0
    lastRadius = radius()
  }
  orbit.ondblclick = () => current.reset(current.mode)
  orbit.onwheel = (e) => {
    e.preventDefault()
    current.magnify(Math.exp(Math.max(-0.34, Math.min(0.34, e.deltaY * 0.00123))))
  }
  return { open, move, tile }
}
