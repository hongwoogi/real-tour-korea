import {
  createElement,
  ExternalLink,
  MapPin,
  Pause,
  Play,
  Radio,
  RadioTower,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from 'lucide'
import {
  areaIndex,
  channels,
  radioAreas,
  sourceId,
  stationIds,
  stations,
  tune,
  type Station,
} from './radio-stations'
import { RadioPlayer, type PlayerState } from './radio-player'

const key = 'realtour.v1.radio'
const icon = (name: typeof Radio) => createElement(name, { 'aria-hidden': 'true' }).outerHTML
const states: Record<PlayerState, string> = {
  idle: '재생 대기',
  tuning: '연결 중',
  playing: '생방송',
  waiting: '버퍼링',
  blocked: '재생 대기',
  error: '연결 실패',
}
type Preferences = {
  station: Station
  channel: string
  // An explicit lock follows its original region even across a saved trip or a map jump.
  lock: number | null
  volume: number
  muted: boolean
}
function preferences(): Preferences {
  let raw: Partial<Preferences> = {}
  try {
    raw = JSON.parse(localStorage.getItem(key) ?? '{}') ?? {}
  } catch {
    /* A private session may not allow storage. */
  }
  const station = raw.station && stationIds.includes(raw.station) ? raw.station : 'local'
  const list = channels(station)
  const channel = list.find(([code]) => code === raw.channel)?.[0] ?? list[0][0]
  const lock = typeof raw.lock === 'number' && radioAreas[raw.lock] ? raw.lock : null
  const volume = typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1 ? raw.volume : 0.55
  return { station, channel, lock, volume, muted: raw.muted === true }
}

function stationCard(id: Station) {
  if (id === 'local')
    return `<button type="button" data-station="local">${icon(RadioTower)}지역 추천</button>`
  const ext = id === 'ifm' || id === 'tbs' ? 'png' : 'svg'
  return `<button type="button" data-station="${id}" aria-label="${stations[id].label}" title="${stations[id].label}">
    <span>${stations[id].label}</span>
    <img width="74" height="29" hidden alt="" fetchpriority="high" src="./radio/${id}.${ext}">
  </button>`
}

function controls() {
  return `<header>
    <h2>${icon(Radio)}여행 라디오</h2>
    <span class="radio-location">${icon(MapPin)}<span id="radio-city"></span></span>
    <button id="radio-close" aria-label="라디오 패널 닫기">${icon(X)}</button>
  </header>
  <div class="receiver">
    <div class="radio-transport">
      <button id="radio-play" aria-label="라디오 재생"></button>
      <div class="radio-reading" role="status">
        <div><span id="radio-state"></span><span id="radio-freq"></span></div>
        <strong id="radio-name"></strong>
      </div>
      <a id="radio-site" target="_blank" rel="noopener noreferrer">${icon(ExternalLink)}</a>
    </div>
    <div id="radio-notice" role="status" hidden></div>
    <div class="radio-volume">
      <button id="radio-mute"></button>
      <input id="radio-volume" type="range" min="0" max="100" step="1" aria-label="라디오 볼륨">
      <output for="radio-volume"></output>
    </div>
  </div>
  <div class="radio-dial" role="group" aria-label="방송사">${stationIds.map(stationCard).join('')}</div>
  <div id="radio-channels" role="group" aria-label="세부 채널"></div>
  <button id="radio-follow" role="switch" aria-label="지역 자동 전환">
    <span><b>지역 자동 전환</b><span id="radio-next"></span></span><i aria-hidden="true"></i>
  </button>`
}

export function attachRadio(initial: number, closePanels: () => void) {
  const button = document.querySelector<HTMLButtonElement>('#radio')!
  const panel = document.querySelector<HTMLElement>('#radio-panel')!
  const mini = document.querySelector<HTMLElement>('#radio-mini')!
  const now = mini.querySelector<HTMLButtonElement>('#radio-now')!
  const quick = mini.querySelector<HTMLButtonElement>('#radio-quick')!
  const find = <T extends HTMLElement = HTMLElement>(selector: string) => panel.querySelector<T>(selector)!
  const settings = preferences()
  let section = areaIndex(initial)
  let position = initial
  const area = () => radioAreas[settings.lock ?? section]
  const selection = () => tune(settings.station, settings.channel, area().market)
  let chosen = selection()
  const player = new RadioPlayer(draw)
  player.volume(settings.volume, settings.muted)
  let next: { at: number; name: string } | undefined
  let shownDistance = -1

  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(settings))
    } catch {
      /* Playback itself does not require storage. */
    }
  }

  function updateNext() {
    if (panel.hidden || !next) return
    const remaining = Math.max(0, next.at - position)
    const rounded = remaining > 1000 ? Math.round(remaining / 100) * 100 : Math.ceil(remaining / 10) * 10
    if (rounded === shownDistance) return
    shownDistance = rounded
    const distance = rounded >= 1000 ? (rounded / 1000).toFixed(1) + ' km' : rounded + ' m'
    find('#radio-next').textContent = distance + ' 후 · ' + next.name
  }

  function findNext() {
    next = undefined
    shownDistance = -1
    if (panel.hidden) return
    const follow = settings.lock === null
    find('#radio-city').textContent = radioAreas[section].city
    find('#radio-follow').setAttribute('aria-checked', String(follow))
    if (!follow) {
      find('#radio-next').textContent = area().city + '에서 고른 채널을 유지해요'
      return
    }
    for (let i = section + 1; i < radioAreas.length; i++) {
      const row = radioAreas[i]
      if (row.market === radioAreas[i - 1].market) continue
      const candidate = tune(settings.station, settings.channel, row.market)
      if (sourceId(candidate) !== sourceId(chosen)) {
        next = { at: row.at, name: candidate.name }
        break
      }
    }
    if (!next) find('#radio-next').textContent = '남은 구간은 같은 채널로 이어져요'
    else updateNext()
  }

  function drawVolume() {
    const muted = settings.muted || settings.volume === 0
    const control = find<HTMLInputElement>('#radio-volume')
    control.hidden = !player.canSetVolume
    control.value = String(Math.round(settings.volume * 100))
    const mute = find('#radio-mute')
    mute.setAttribute('aria-label', muted ? '음소거 해제' : '음소거')
    mute.setAttribute('aria-pressed', String(muted))
    mute.innerHTML = icon(muted ? VolumeX : Volume2)
    find('output').textContent = !player.canSetVolume
      ? '기기에서 볼륨 조절'
      : muted
        ? '음소거'
        : control.value + '%'
    button.classList.toggle('silenced', muted)
    mini.classList.toggle('silenced', muted)
  }

  function draw() {
    const active = player.active
    const state = player.state
    const actual = player.current ?? chosen
    const backup = sourceId(chosen) !== sourceId(actual)
    const status = states[state]
    const action = active ? '라디오 정지' : state === 'error' ? '다시 연결' : '라디오 재생'
    button.dataset.state = state
    button.title = active ? actual.name + ' · ' + status + ' (R)' : '여행 라디오 (R)'
    mini.dataset.state = state
    mini.hidden = !panel.hidden || state === 'idle'
    const miniText = state === 'playing' ? actual.name : status + ' · ' + actual.name
    if (now.querySelector('span')!.textContent !== miniText) now.querySelector('span')!.textContent = miniText
    now.title = '여행 라디오 열기 · ' + miniText
    quick.setAttribute('aria-label', action)
    quick.title = action
    quick.innerHTML = icon(active ? Pause : RotateCcw)
    if (panel.hidden) return
    panel.dataset.state = state
    const play = find('#radio-play')
    play.setAttribute('aria-label', action)
    play.title = action
    play.innerHTML = icon(active ? Pause : state === 'error' ? RotateCcw : Play)
    find('#radio-name').textContent = actual.name
    find('#radio-freq').textContent = actual.detail
    find('#radio-state').textContent = status
    const link = find<HTMLAnchorElement>('#radio-site')
    link.href = actual.site
    link.title = actual.name + ' 공식 사이트에서 듣기'
    link.setAttribute('aria-label', link.title)
    const notice = find('#radio-notice')
    notice.textContent =
      state === 'error'
        ? '연결하지 못했어요. 다시 시도하거나 공식 사이트에서 들어 보세요.'
        : state === 'blocked'
          ? '이 브라우저에서 재생을 한 번 더 눌러 주세요.'
          : backup
            ? '지역국 연결이 어려워 본사 방송으로 전환했어요.'
            : ''
    const region = chosen.localLink ?? (backup ? { ...chosen, note: '공식 사이트에서 청취' } : null)
    if (region) {
      const local = document.createElement('a')
      local.href = region.site
      local.target = '_blank'
      local.rel = 'noopener noreferrer'
      local.textContent = region.name + ' · ' + region.note + ' ↗'
      notice.append(local)
    }
    notice.hidden = !notice.textContent
    drawVolume()
  }

  function drawSelection() {
    panel.querySelectorAll<HTMLButtonElement>('[data-station]').forEach((btn) => {
      btn.setAttribute('aria-pressed', String(btn.dataset.station === settings.station))
    })
    const group = find('#radio-channels')
    const list = channels(settings.station)
    if (group.dataset.station !== settings.station) {
      group.dataset.station = settings.station
      group.hidden = list.length === 1
      group.innerHTML =
        list.length === 1
          ? ''
          : list.map(([code, name]) => `<button data-channel="${code}">${name}</button>`).join('')
      group.style.setProperty('--station-cols', String(Math.min(list.length, 3)))
    }
    group
      .querySelectorAll('button')
      .forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.channel === settings.channel)))
    findNext()
    draw()
  }

  function retune(start = false) {
    const before = chosen
    chosen = selection()
    const changed = sourceId(before) !== sourceId(chosen)
    if (start || (changed && player.active)) player.start(chosen)
    else if (changed && !player.active && player.state !== 'idle') player.stop()
    if (!panel.hidden) drawSelection()
    else if (changed) draw()
  }

  function close(focus = false) {
    if (panel.hidden) return
    panel.hidden = true
    mini.hidden = player.state === 'idle'
    button.setAttribute('aria-expanded', 'false')
    if (focus) button.focus({ preventScroll: true })
  }

  function setup() {
    panel.innerHTML = controls()
    find('#radio-close').onclick = () => close(true)
    find('#radio-play').onclick = () => (player.active ? player.stop() : player.start(chosen))
    find('#radio-mute').onclick = () => {
      if (!settings.volume) {
        settings.volume = 0.55
        settings.muted = false
      } else settings.muted = !settings.muted
      player.volume(settings.volume, settings.muted)
      drawVolume()
      save()
    }
    const volume = find<HTMLInputElement>('#radio-volume')
    volume.oninput = () => {
      settings.volume = volume.valueAsNumber / 100
      settings.muted = false
      player.volume(settings.volume, false)
      drawVolume()
    }
    volume.onchange = save
    find('#radio-follow').onclick = () => {
      settings.lock = settings.lock === null ? section : null
      retune()
      save()
    }
    panel.addEventListener('click', (event) => {
      const btn = (event.target as Element).closest<HTMLButtonElement>('[data-station], [data-channel]')
      if (!btn) return
      const id = btn.dataset.station as Station | undefined
      if (id) {
        if (id !== settings.station) {
          settings.station = id
          settings.channel = channels(id)[0][0]
          if (settings.lock !== null) settings.lock = section
        }
        if (id === 'local') settings.lock = null
      } else settings.channel = btn.dataset.channel!
      retune(true)
      save()
    })
    panel.querySelectorAll('img').forEach((img) => {
      const show = () => {
        img.hidden = false
        img.previousElementSibling!.remove()
      }
      if (img.naturalWidth) show()
      else img.onload = show
    })
  }

  function toggle() {
    if (!panel.hidden) return close(true)
    closePanels()
    if (!panel.firstElementChild) setup()
    panel.hidden = false
    panel.scrollTop = 0
    button.setAttribute('aria-expanded', 'true')
    drawSelection()
    find('#radio-play').focus({ preventScroll: true })
  }
  button.onclick = toggle
  now.onclick = toggle
  quick.onclick = () => {
    if (player.active) player.stop()
    else player.start(chosen)
  }
  window.addEventListener('pagehide', () => player.stop())

  function move(m: number) {
    position = m
    if (m < radioAreas[section].at || m >= (radioAreas[section + 1]?.at ?? Infinity)) {
      const before = section
      section = areaIndex(m)
      if (settings.lock === null && radioAreas[before].market !== radioAreas[section].market) retune()
      else if (!panel.hidden) findNext()
    } else updateNext()
  }
  return {
    get audible() {
      return player.state === 'playing' && !settings.muted && settings.volume > 0
    },
    get open() {
      return !panel.hidden
    },
    move,
    toggle,
    close,
  }
}
