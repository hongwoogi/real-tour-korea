import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHandler } from '../server/hall.js'
import { memoryStore } from '../server/hall-memory.js'

const map = JSON.parse(readFileSync('public/route.json'))
const stops = map.stations.filter((s) => s.stamp).map((s) => s.at)
const end = stops.at(-1)
const north = map.north.station.at
const url = 'https://ride.test/api/hall'
const id = 'a'.repeat(32)
const second = 'b'.repeat(32)
const stamp = (n) => new Date(1716000000000 + n * 60000).toISOString()
const saved = (offset = 0) => ({
  course: 'full',
  name: '여행자',
  main: {
    position: end,
    dm: Math.round(end * 10),
    ms: 90000000,
    stamps: stops.map((_, i) => stamp(i + offset)),
  },
  north: { position: north, dm: 3200, ms: 64000, stamps: [stamp(25 + offset)] },
})
function setup() {
  let time = 1780000000000
  const handle = createHandler({ store: memoryStore(), secret: 'test '.repeat(8), clock: () => time })
  const api = async (data, owner = id, origin = 'https://ride.test') => {
    const headers = { origin, 'content-type': 'application/json', ...(owner ? { 'x-ride-key': owner } : {}) }
    const req =
      typeof data === 'string'
        ? new Request(url + '?' + data, { headers })
        : new Request(url, { headers, method: 'POST', body: JSON.stringify(data) })
    const response = await handle(req)
    return { status: response.status, data: await response.json() }
  }
  return {
    api,
    advance: (ms) => {
      time += ms
    },
  }
}
test('26 receipts are mandatory, no typed result, impossible values and cross-origin writes fail', async () => {
  const { api } = setup()
  for (const change of [
    (v) => {
      v.main.stamps[4] = null
    },
    (v) => {
      v.north.stamps = []
    },
    (v) => {
      v.main.stamps.length = 24
    },
    (v) => {
      v.main.stamps[0] = 'not a date'
    },
    (v) => {
      v.main.ms = 1
    },
    (v) => {
      v.main.position = 12
    },
    (v) => {
      v.main.dm = 200
    },
    (v) => {
      v.course = 'summary'
    },
    (v) => {
      v.course = 'full.reverse'
    },
    (v) => {
      v.north.position = 0
    },
    (v) => {
      v.name = '<b>test</b>'
    },
    (v) => {
      v.north.ms = null
    },
    (v) => {
      v.north.stamps[0] = 'relocated'
    },
    (v) => {
      v.main.stamps[0] = 'relocated'
    },
  ]) {
    const data = saved()
    change(data)
    const r = await api({ ...data, action: 'register' })
    assert.equal(r.status, 400, JSON.stringify(r))
  }
  assert.equal((await api({ action: 'register', ...saved() }, null)).status, 401)
  assert.equal((await api({ action: 'register', ...saved() }, id, 'https://else.test')).status, 403)
  assert.equal((await api('board=full.saved')).data.total, 0)
})
test('saved lane is separate, personal best, ties, replay and private withdrawal', async () => {
  const { api } = setup()
  const post = { action: 'register', ...saved(), rank: 1, seconds: 1, tier: 'normal' }
  const r = await api(post)
  assert.equal(r.status, 200)
  assert.equal(r.data.board, 'full.saved')
  assert.equal((await api({ ...post, name: '복사본' }, second)).status, 409)
  assert.equal((await api({ ...post, ...saved(80), name: '걷는새' }, second)).status, 200)
  let list = (await api('board=full.saved')).data
  assert.equal(list.total, 2)
  assert.deepEqual(
    list.rows.map((r) => r.rank),
    [1, 1],
  )
  assert.equal(list.mine.name, '여행자')
  assert.equal(list.mine.seconds, 90064)
  assert.equal(list.mine.dm, 6039904)
  assert.equal((await api('board=full.normal')).data.total, 0)
  assert.equal((await api('board=full.reverse.saved')).data.total, 0)
  const other = (await api('board=full.saved', null)).data
  assert.equal(other.mine, null)
  assert(!/owner|runId|stamps|receipt|token/.test(JSON.stringify(other)))
  post.main.ms = 100000000
  assert.equal((await api(post)).status, 409)
  assert.equal((await api({ action: 'rename', board: 'full.saved', name: '걷는새' })).status, 409)
  assert.equal((await api({ action: 'rename', board: 'full.saved', name: '달빛' })).status, 200)
  assert.equal((await api({ action: 'withdraw', board: 'full.saved' }, 'c'.repeat(32))).status, 404)
  assert.equal((await api({ action: 'withdraw', board: 'full.saved' })).status, 200)
  list = (await api('board=full.saved')).data
  assert.equal(list.total, 1)
  assert.equal(list.mine, null)
  assert.equal(list.rows[0].name, '걷는새')
})
test('server receipt chain rejects instant travel, jumps, edits and unsigned checkpoint claims', async () => {
  const { api, advance } = setup()
  const r = await api({ action: 'start', leg: 'full', run: id })
  const gate = {
    action: 'gate',
    ticket: r.data.ticket,
    event: { index: 0, ms: 3000, dm: 111, boost: false, earned: true, modes: 1 },
  }
  assert.equal((await api({ ...gate, event: { ...gate.event, index: 2 } })).status, 400)
  assert.equal((await api({ ...gate, ticket: gate.ticket + 'x' })).status, 400)
  assert.equal((await api({ ...gate, event: { ...gate.event, ms: 100000 } })).status, 400)
  advance(4000)
  const passed = await api(gate)
  assert.equal(passed.status, 200)
  const data = saved()
  data.main.ticket = passed.data.ticket
  assert.equal((await api({ ...data, action: 'register' })).status, 400)
})
for (const reverse of [false, true])
  for (const short of [false, true]) {
    test('server derives ranks from both signed legs ' + JSON.stringify({ reverse, short }), async () => {
      const { api, advance } = setup()
      const course = (short ? 'summary' : 'full') + (reverse ? '.reverse' : '')
      const entry = { action: 'register', ...saved(), course }
      const run = id
      let ticket = (await api({ action: 'start', leg: course, run })).data.ticket
      const marks = reverse ? stops.slice().reverse() : stops
      let ms = 0,
        dm = 0,
        odometer = 0
      for (const [index, at] of marks.entries()) {
        const meters = short && index ? 125 : Math.abs(at - (marks[index - 1] ?? (reverse ? end + 5 : 0)))
        const dt = Math.ceil(meters * 170)
        // Rust adds unrounded deltas. Only the transmitted total is rounded.
        ms += dt
        odometer += meters
        dm = Math.round(odometer * 10)
        advance(dt)
        const res = await api({
          action: 'gate',
          ticket,
          event: { index, ms, dm, boost: reverse, earned: !reverse || index !== 1, modes: 5 },
        })
        assert.equal(res.status, 200, JSON.stringify(res.data))
        ticket = res.data.ticket
      }
      Object.assign(entry.main, { ms, dm, ticket, position: marks.at(-1) })
      const begin = await api({ action: 'start', leg: course + '.ttukseom', run })
      advance(64000)
      const n = await api({
        action: 'gate',
        ticket: begin.data.ticket,
        event: { index: 0, dm: 3200, ms: 64000, earned: true, boost: false, modes: 2 },
      })
      entry.north.ticket = n.data.ticket
      if (reverse) {
        assert.equal((await api(entry)).status, 400)
        advance(12000)
        const missed = await api({
          action: 'gate',
          ticket,
          event: { index: 1, revisit: true, ms: 12000, dm: 630, boost: false, earned: true, modes: 1 },
        })
        assert.equal(missed.status, 200)
        entry.main.ticket = missed.data.ticket
      }
      const forged = structuredClone(entry)
      forged.main.ms -= 500
      assert.equal((await api(forged)).status, 400)
      const valid = await api(entry)
      assert.equal(valid.status, 200, JSON.stringify(valid.data))
      assert.equal(valid.data.board, course + (reverse ? '.boost' : '.normal'))
      const list = (await api('board=' + valid.data.board)).data
      assert.equal(list.mine.rank, 1)
      assert.equal(list.mine.modes, 7)
      assert.equal(list.mine.seconds, Math.floor((ms + 64000) / 1000))
    })
  }

test('the shipped Rust engine can earn a signed result in each direction and length', async () => {
  const { instance } = await WebAssembly.instantiate(readFileSync('public/journey.wasm'))
  const core = instance.exports
  for (const reverse of [false, true])
    for (const short of [false, true]) {
      const { api, advance } = setup()
      const course = (short ? 'summary' : 'full') + (reverse ? '.reverse' : '')
      const dir = reverse ? -1 : 1
      const entry = { action: 'register', ...saved(), course }
      for (const side of [false, true]) {
        const leg = course + (side ? '.ttukseom' : '')
        const marks = side ? [north] : reverse ? stops.slice().reverse() : stops
        const begin = side ? north - dir * 320 : reverse ? end + 5 : 0
        core.init(begin * dir, 0, 0, 1, Number(short && !side))
        for (const mark of marks) core.checkpoint(mark * dir)
        core.configure(1, 1)
        let ticket = (await api({ action: 'start', leg, run: id })).data.ticket
        let ms = 0,
          dm = 0,
          boost = false
        for (const [index, mark] of marks.entries()) {
          for (let tries = 0; core.read(2) === index; tries++) {
            assert(tries < 150000)
            const remaining = dir * mark - core.read(0)
            const faster = reverse && remaining > 50
            boost ||= faster
            core.set_boost(faster ? 3 : 0)
            core.tick(0.25, index % 2 ? -0.12 : 0)
          }
          const elapsed = Math.round(core.read(3) * 1000)
          advance(elapsed - ms)
          ms = elapsed
          dm = Math.round(core.read(4) * 10)
          const event = { index, ms, dm, boost, earned: core.read(11) === 0, modes: 5 }
          const result = await api({ action: 'gate', ticket, event })
          assert.equal(result.status, 200, JSON.stringify({ leg, event, error: result.data.error }))
          ticket = result.data.ticket
        }
        Object.assign(side ? entry.north : entry.main, { ms, dm, position: core.read(0) * dir, ticket })
      }
      const r = await api(entry)
      assert.equal(r.status, 200, JSON.stringify(r.data))
      assert.equal(r.data.board, course + (reverse ? '.boost' : '.normal'))
    }
})

test('a boosted miss on the north bank must be ridden again and keeps both distances', async () => {
  const { api, advance } = setup()
  const start = (await api({ action: 'start', leg: 'full.ttukseom', run: id })).data.ticket
  const event = { index: 0, ms: 9000, dm: 3200, boost: true, earned: false, modes: 5 }
  advance(9000)
  const {
    data: { ticket },
  } = await api({ action: 'gate', ticket: start, event })
  assert(ticket)
  advance(54000)
  const retry = { ...event, ms: 63000, earned: true }
  assert.equal((await api({ action: 'gate', ticket, event: retry })).status, 400)
  const result = await api({ action: 'gate', ticket, event: { ...retry, dm: 6400 } })
  assert.equal(result.status, 200)
  assert.equal(
    (await api({ action: 'gate', ticket: result.data.ticket, event: { ...retry, ms: 79000, dm: 9600 } }))
      .status,
    400,
  )
})

test('paged standings expose personal rank outside the page and keep only a better run', async () => {
  const { api } = setup()
  for (let i = 0; i < 13; i++) {
    const entry = saved(50 * i)
    entry.name = '라이더' + i
    entry.main.ms += (i === 1 ? 0 : i) * 1000
    const owner = i === 12 ? id : (i + 1).toString(16).padStart(32, '0')
    assert.equal((await api({ ...entry, action: 'register' }, owner)).status, 200)
  }
  const first = (await api('board=full.saved')).data
  assert.equal(first.total, 13)
  assert.equal(first.rows.length, 10)
  assert.deepEqual(
    first.rows.slice(0, 3).map((r) => r.rank),
    [1, 1, 3],
  )
  assert.equal(first.mine.rank, 13)
  assert(first.rows.every((r) => !r.mine))
  const last = (await api('board=full.saved&page=2')).data
  assert.equal(last.rows.length, 3)
  assert(last.rows[2].mine)
  const entry = saved(1000)
  entry.main.ms -= 9000
  assert.equal((await api({ ...entry, action: 'register' })).status, 200)
  const updated = (await api('board=full.saved')).data
  assert.equal(updated.mine.rank, 1)
  assert.equal(updated.total, 13)
  assert.equal((await api('board=full.saved&page=0')).status, 400)
  assert.equal((await api('board=other')).status, 400)
  assert.equal((await api({ action: 'start', extra: 'a'.repeat(8192) })).status, 413)
})

test('legacy route migrations accept the original odometer and just the moved stamp', async () => {
  const { api } = setup()
  const entry = saved()
  entry.main.dm = 5981226
  entry.main.stamps[12] = 'relocated'
  const r = await api({ ...entry, action: 'register' })
  assert.equal(r.status, 200)
  assert.equal(r.data.board, 'full.saved')
  assert.equal((await api('board=full.saved')).data.mine.dm, 5984426)
})
