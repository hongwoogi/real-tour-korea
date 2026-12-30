import './hall.css'
import {
  createElement,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Trophy,
  Stamp,
  Check,
  Flag,
} from 'lucide'
import { type Trip, duration, distance } from './trip'
import { personalResult, type Group, type Result } from './hall-record'
import { hallRequest, ownerKey } from './hall-trace'
import { medal } from './hall-art'

type Row = {
  name: string
  rank: number
  seconds: number
  dm: number
  day: string
  modes: number
  mine: boolean
}
type List = { total: number; rows: Row[]; mine: Row | null }
type Action = 'register' | 'rename' | 'withdraw'
const groups = { normal: '일반 주행', boost: '부스터', saved: '저장 기록' }
const descriptions = {
  normal: '출발과 각 인증센터 통과를 서버에서 확인한 일반 주행이에요.',
  boost: '부스터를 한 번이라도 사용하고 26개를 모두 모은 기록이에요.',
  saved: '과거 또는 오프라인 기록으로, 서버가 전 구간을 확인하지 못했어요.',
}
const messages: Record<string, string> = {
  device: '이 브라우저에 관리 키를 저장할 수 없어요. 사이트 저장을 허용해 주세요.',
  name: '닉네임은 한글 또는 영문을 포함해 2~12자로 입력해 주세요. 숫자, 밑줄, 붙임표도 쓸 수 있어요.',
  stamps: '본선 25개와 뚝섬 1개의 완주 기록을 확인해 주세요.',
  distance: '저장된 이동 거리와 이 코스의 주행 거리가 맞지 않아요.',
  time: '저장된 이동 시간을 확인할 수 없어요.',
  ticket: '완주 확인 정보가 일치하지 않아요. 게임을 다시 열어 주세요.',
  taken: '이 순위표에서 이미 쓰는 닉네임이에요. 다른 이름을 입력해 주세요.',
  duplicate: '이미 등록된 주행 기록이에요. 등록한 브라우저에서 관리할 수 있어요.',
  slower: '같은 조건에 더 빠르거나 같은 기록이 있어요. 기존 기록을 유지합니다.',
  missing: '등록한 기록이 없어요. 순위표를 새로고침해 주세요.',
  rate: '요청이 많아요. 잠시 후 다시 시도해 주세요.',
}
const icon = (value: typeof Trophy) => createElement(value, { 'aria-hidden': 'true' }).outerHTML
const escape = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
const way = (reverse: boolean) => (reverse ? '부산 → 인천' : '인천 → 부산')
const length = (short: boolean) => (short ? '요약 여행' : '전 구간')
const avg = (row: Pick<Row, 'dm' | 'seconds'>) => ((row.dm * 0.36) / row.seconds).toFixed(1) + ' km/h'
const boardOf = (course: string, group: Group) => course + '.' + group

function mode(m: number) {
  if (!m) return ''
  const activity = (m & 3) === 3 ? '혼합' : m & 1 ? '자전거' : '도보'
  return ' · ' + activity + (m & 4 ? ' · 자동' : '')
}
function rowHtml(row: Row) {
  return `<li class="hf-row${row.mine ? ' own' : ''}">
    <strong class="hf-place" data-medal="${Math.min(4, row.rank)}" aria-label="${row.rank}위">${row.rank}</strong>
    <span class="hf-name"><b>${escape(row.name)}${row.mine ? '<i>나</i>' : ''}</b>
      <small>${escape(row.day.replaceAll('-', '.'))}${mode(row.modes)}</small></span>
    <span class="hf-time"><b>${duration(row.seconds)}</b><small>${distance(row.dm / 10)} · ${avg(row)}</small></span>
  </li>`
}

export function mountHall(root: HTMLElement, trip: Trip, openBook: (stamp?: number) => void) {
  const count = trip.collected
  const remaining = count === 25 ? trip.route.catalog.find((stop) => !trip.dateFor(stop)) : undefined
  const current = trip.mainKey
  const { short, reverse } = trip.options
  const query = <T extends HTMLElement = HTMLElement>(selector: string) => root.querySelector<T>(selector)!
  let group: Group = 'normal'
  let result: Result | undefined
  let list: List | undefined
  let page = 1,
    generation = 0
  let writing = false
  const isComplete = count === 26
  root.innerHTML = `<section class="hf-summary">
    ${medal}
    <div class="hf-intro">
      <span>내 여행 · ${length(short)} · ${way(reverse)}</span>
      <div class="hf-count"><strong>${count}</strong><b> / 26</b> 스탬프</div>
      <div class="hf-track" aria-hidden="true">${Array.from({ length: 26 }, (_, i) => (i < count ? '<i class="ink"></i>' : '<i></i>')).join('')}</div>
      <button id="hallBook">${icon(Stamp)}스탬프 수첩${icon(ChevronRight)}</button>
    </div>
  </section>
  <section id="hallPersonal" aria-label="내 주행 기록"></section>
  <div id="hallEditor"></div>
  <div id="hallFeedback" role="status" hidden></div>
  <div class="hf-bar">
    <h3>완주 순위 <span id="hallTotal"></span></h3>
    <div class="hf-filters">
      <label><select id="hallLength" aria-label="순위표 여행 방식">
        <option value="full">전 구간</option><option value="summary">요약 여행</option>
      </select>${icon(ChevronDown)}</label>
      <label><select id="hallDirection" aria-label="순위표 방향">
        <option value="">${way(false)}</option><option value=".reverse">${way(true)}</option>
      </select>${icon(ChevronDown)}</label>
      <button id="hallRefresh" title="순위 새로고침" aria-label="순위 새로고침">${icon(RefreshCw)}</button>
    </div>
  </div>
  <div class="hf-groups" role="group" aria-label="기록 분류">
    ${Object.entries(groups)
      .map(([key, label]) => `<button data-group="${key}">${label}</button>`)
      .join('')}
  </div>
  <p id="hallDescription"></p>
  <div id="hallMine"></div>
  <section id="hallResults" aria-label="순위 목록" aria-live="polite"></section>
  <details id="hallRules">
    <summary>순위는 어떻게 정하나요?${icon(ChevronDown)}</summary>
    <p>같은 방향과 여행 방식에서 본선 25개와 뚝섬 1개를 모두 모으면 등록할 수 있어요. 부스터로 놓친 도장은 수첩에서 다시 받을 수 있습니다.</p>
    <p>본선과 뚝섬의 실제 이동 시간을 합산해 짧은 순으로 정해요. 초 단위로 같으면 공동 순위예요. 정지, 둘러보기, 본선 재방문은 제외하고 뚝섬 재도전은 포함해요.</p>
    <p>일반 주행과 부스터는 출발·통과 순서와 이동 기록을 서버에서 확인해요. 이전에 저장한 기록이나 확인이 끊긴 기록은 저장 기록에서 비교합니다. 도보와 자전거는 함께 집계하며 자동주행을 사용하면 표시해요.</p>
    <p>각 순위표에 이 브라우저의 최고 기록 한 건을 남길 수 있어요. 등록한 브라우저에서 이름을 바꾸거나 순위표에서 내릴 수 있어요. 사이트 데이터를 지우면 관리 권한도 사라져요.</p>
  </details>`

  const route = query<HTMLSelectElement>('#hallDirection')
  const span = query<HTMLSelectElement>('#hallLength')
  const personal = query('#hallPersonal')
  const results = query('#hallResults')
  const mine = query('#hallMine')
  const editor = query('#hallEditor')
  const feedback = query('#hallFeedback')
  const board = () => boardOf(span.value + route.value, group)
  const setCurrent = () => {
    route.value = reverse ? '.reverse' : ''
    span.value = short ? 'summary' : 'full'
    group = result?.group ?? 'normal'
  }
  function report(text = '', error = false) {
    feedback.hidden = !text
    feedback.classList.toggle('error', error)
    feedback.textContent = text
  }
  function showPersonal() {
    if (!isComplete) {
      const hint =
        count === 25
          ? '도장 한 개만 더 모으면 등록할 수 있어요.'
          : '뚝섬을 포함해 도장 26개를 모으면 등록할 수 있어요.'
      personal.innerHTML =
        `<p>${icon(Flag)}${hint}</p>` +
        (remaining
          ? `<button id="hallMissing">${escape(remaining.name)} 스탬프 안내 ${icon(ChevronRight)}</button>`
          : '')
      return
    }
    if (!result) {
      personal.innerHTML = '<p>완주 기록을 저장하지 못했어요. 브라우저의 저장 공간을 확인해 주세요.</p>'
      return
    }
    const onBoard = board() === boardOf(current, result.group)
    const best = onBoard ? list?.mine : null
    const hasBetter = best && best.seconds <= result.seconds
    const button = !onBoard
      ? '내 기록 보기'
      : hasBetter
        ? best.seconds < result.seconds
          ? '최고 기록 유지'
          : '등록 완료'
        : list?.mine
          ? '기록 갱신'
          : '내 기록 등록'
    personal.innerHTML = `<div class="hf-ready">
      <div><small>내 완주 기록 · ${groups[result.group]}</small><strong>${duration(result.seconds)}</strong>
      <small>${distance(result.dm / 10)} · ${avg(result)}</small></div>
      <button id="hallRegister" ${onBoard && (!list || hasBetter) ? 'disabled' : ''}>${hasBetter ? icon(Check) : ''}${button}${hasBetter ? '' : icon(ArrowRight)}</button>
    </div>`
  }
  function showResults(data: List) {
    query('#hallTotal').textContent = data.total.toLocaleString('ko-KR') + '명'
    const own = data.mine
    mine.innerHTML = own
      ? `<div><span>내 순위 <b>${own.rank}위</b></span>
      <span>${escape(own.name)} · ${duration(own.seconds)}</span></div>
      <div><button id="hallRename">이름 변경</button><button id="hallWithdraw">등록 취소</button></div>`
      : ''
    if (!data.total) {
      results.innerHTML = `<div class="hf-empty">${icon(Trophy)}
        <strong>첫 완주자를 기다리고 있어요</strong><p>이 순위표에 등록된 기록이 아직 없어요.</p></div>`
      return
    }
    const pages = Math.ceil(data.total / 10)
    results.innerHTML = `<div class="hf-cols"><span>순위</span><span>여행자</span><span>이동 시간 ↑</span></div>
      <ol class="hf-rows">${data.rows.map(rowHtml).join('')}</ol>
      ${
        pages > 1
          ? `<nav aria-label="순위 페이지">
        <button id="hallPrev" aria-label="이전 순위" ${page === 1 ? 'disabled' : ''}>${icon(ChevronLeft)}</button>
        ${page} / ${pages}
        <button id="hallNext" aria-label="다음 순위" ${page === pages ? 'disabled' : ''}>${icon(ChevronRight)}</button>
      </nav>`
          : ''
      }`
  }
  async function refresh(next = 1, message = ''): Promise<void> {
    const version = ++generation
    const selected = board()
    page = next
    list = undefined
    editor.replaceChildren()
    mine.replaceChildren()
    report(message)
    query('#hallTotal').textContent = ''
    query('#hallDescription').textContent = descriptions[group]
    for (const button of root.querySelectorAll<HTMLElement>('[data-group]'))
      button.setAttribute('aria-pressed', String(button.dataset.group === group))
    results.setAttribute('aria-busy', 'true')
    results.innerHTML = '<p class="hf-loading" role="status">순위를 불러오는 중…</p>'
    showPersonal()
    try {
      const data = await hallRequest<List>('?board=' + selected + '&page=' + page, undefined, ownerKey())
      if (version !== generation || !root.isConnected) return
      if (page !== 1 && !data.rows.length) return refresh(1, message)
      showResults(data)
      list = data
    } catch {
      if (version !== generation) return
      results.innerHTML =
        '<div class="hf-empty"><strong>순위에 연결할 수 없어요</strong><p>저장한 주행 기록과 스탬프는 그대로예요.</p><button id="hallRetry">다시 시도</button></div>'
    } finally {
      if (version === generation) {
        results.removeAttribute('aria-busy')
        showPersonal()
      }
    }
  }
  function edit(action: Action) {
    if (!list || (action !== 'register' && !list.mine)) return
    report()
    const title = {
      register: '닉네임으로 기록 등록',
      rename: '닉네임 변경',
      withdraw: '순위표에서 내릴까요?',
    }[action]
    const submit = { register: '공개 등록', rename: '저장', withdraw: '등록 취소하기' }[action]
    editor.innerHTML = `<form id="hallForm">
      <strong>${title}</strong>
      ${
        action === 'withdraw'
          ? '<p>이 순위표에서만 삭제됩니다. 내 스탬프와 주행 기록은 그대로예요.</p>'
          : `<input id="hallNickname" name="nickname" aria-label="닉네임" minlength="2" maxlength="12" required autocomplete="off"
          placeholder="닉네임 2~12자" autocapitalize="off" spellcheck="false">
          <p>한글 또는 영문을 포함해 숫자, 밑줄, 붙임표를 쓸 수 있어요.</p>`
      }
      ${action === 'register' ? `<p>닉네임, 이동 시간, 거리, 완주일과 확인된 이동 방식이 공개됩니다. 등록한 브라우저에서만 수정·삭제할 수 있어요.</p>` : ''}
      <div><button type="button" id="hallCancel">돌아가기</button>
      <button type="submit" id="hallSubmit" class="${action}">${submit}</button></div>
    </form>`
    const field = editor.querySelector('input')
    if (field) {
      field.value = list.mine?.name ?? ''
      field.focus({ preventScroll: true })
    } else query('#hallCancel').focus({ preventScroll: true })
    editor.scrollIntoView({ block: 'nearest' })
    query<HTMLFormElement>('#hallForm').onsubmit = (event) => {
      event.preventDefault()
      void submitEntry(action, field?.value.trim())
    }
  }
  async function submitEntry(action: Action, name?: string) {
    if (writing || !list || (action === 'register' && !result)) return
    writing = true
    report()
    const controls = root.querySelectorAll<HTMLInputElement | HTMLButtonElement | HTMLSelectElement>(
      'button:enabled,input,select',
    )
    controls.forEach((el) => {
      el.disabled = true
    })
    try {
      const owner = ownerKey(action === 'register')
      if (!owner) throw Error('device')
      const body =
        action === 'register' && result
          ? { action, name, course: current, main: result.main, north: result.north }
          : { action, board: board(), name }
      const reply = await hallRequest<{ board: string }>('', body, owner)
      if (!root.isConnected) return
      if (reply.board !== board() && result) {
        group = reply.board.split('.').at(-1) as Group
        result.group = group
      }
      const message = {
        register: '명예의 전당에 등록했어요.',
        rename: '닉네임을 바꿨어요.',
        withdraw: '순위표에서 기록을 내렸어요.',
      }[action]
      await refresh(1, message)
      feedback.scrollIntoView({ block: 'nearest' })
    } catch (err) {
      report(
        (err instanceof Error && messages[err.message]) ||
          '저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.',
        true,
      )
      feedback.scrollIntoView({ block: 'nearest' })
    } finally {
      writing = false
      controls.forEach((el) => {
        el.disabled = false
      })
    }
  }
  root.onclick = (e) => {
    const button = (e.target as Element).closest('button')
    if (!button || writing) return
    if (button.dataset.group) {
      group = button.dataset.group as Group
      void refresh()
      return
    }
    switch (button.id) {
      case 'hallBook':
      case 'hallMissing':
        openBook(remaining?.stamp)
        break
      case 'hallRetry':
      case 'hallRefresh':
        void refresh(page)
        break
      case 'hallPrev':
      case 'hallNext':
        void refresh(page + (button.id === 'hallPrev' ? -1 : 1))
        query('.hf-bar').scrollIntoView({ block: 'start' })
        break
      case 'hallRegister':
        if (result && board() !== boardOf(current, result.group)) {
          setCurrent()
          void refresh()
        } else edit('register')
        break
      case 'hallRename':
        edit('rename')
        break
      case 'hallWithdraw':
        edit('withdraw')
        break
      case 'hallCancel':
        editor.replaceChildren()
        report()
        break
    }
  }
  route.onchange = span.onchange = () => {
    void refresh()
  }
  setCurrent()
  if (!isComplete) void refresh()
  else {
    personal.innerHTML = '<p role="status">완주 기록 확인 중…</p>'
    personalResult(current, count).then((data) => {
      if (!root.isConnected) return
      result = data
      if (generation === 0) {
        setCurrent()
        void refresh()
      } else showPersonal()
    })
  }
}
