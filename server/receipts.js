import { createHmac, timingSafeEqual } from 'node:crypto'

// Metres on the surveyed line, in passport order without the separate north bank.
// The contract test checks these distances against the route shipped to riders.
const stops = [
  10.91, 20545.82, 33718.93, 57741.61, 80460.43, 103629.22, 118278.44, 131303.86, 141661.98, 171941.08,
  202875.06, 230569.69, 248192.51, 270077.1, 301121.23, 311802.03, 328954.21, 346829.3, 378478.73, 405036.99,
  425956.13, 458854.08, 513894.71, 575618.63, 603670.42,
]
const end = stops.at(-1)
const north = 3443.38
const legPattern = /^(?:full|summary)(?:\.reverse)?(?:\.ttukseom)?$/
const tripId = /^[a-f0-9]{32}$/
export class HallError extends Error {
  constructor(code, status = 400) {
    super(code)
    this.status = status
  }
}
export function need(ok, code = 'invalid', status = 400) {
  if (!ok) throw new HallError(code, status)
}
export function digest(secret, label, value) {
  return createHmac('sha256', secret)
    .update(label + ':' + value)
    .digest('hex')
}
function signed(secret, state) {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url')
  return payload + '.' + digest(secret, 'v1', payload)
}
function read(secret, ticket) {
  need(typeof ticket === 'string' && /^[\w-]{10,1200}\.[0-9a-f]{64}$/.test(ticket), 'ticket')
  const [payload, mac] = ticket.split('.')
  need(timingSafeEqual(Buffer.from(mac), Buffer.from(digest(secret, 'v1', payload))), 'ticket')
  return JSON.parse(Buffer.from(payload, 'base64url').toString())
}
function counters({ ms, dm }) {
  need(Number.isSafeInteger(ms) && ms > 0 && ms < 365 * 86400000, 'time')
  need(Number.isSafeInteger(dm) && dm > 0 && dm < 10000000, 'distance')
}
// Sign the cumulative counters only when the next physical gate is plausible.
// The server keeps no live trail, player name, device identifier or GPS coordinates.
export function issue(secret, body, now) {
  if (body.action === 'start') {
    need(
      typeof body.leg === 'string' &&
        legPattern.test(body.leg) &&
        typeof body.run === 'string' &&
        tripId.test(body.run),
    )
    return signed(secret, {
      leg: body.leg,
      run: body.run,
      start: now,
      at: now,
      ms: 0,
      dm: 0,
      count: 0,
      missed: 0,
      boost: false,
      modes: 0,
    })
  }
  const s = read(secret, body.ticket)
  const e = body.event
  need(
    e &&
      Number.isInteger(e.index) &&
      e.index >= 0 &&
      typeof e.boost === 'boolean' &&
      typeof e.earned === 'boolean' &&
      (e.revisit === undefined || e.revisit === true),
  )
  counters(e)
  need(Number.isInteger(e.modes) && e.modes > 0 && e.modes <= 7 && e.modes & 3, 'invalid')
  const northBank = s.leg.endsWith('.ttukseom')
  const short = s.leg.startsWith('summary') && !northBank
  const reverse = s.leg.includes('.reverse')
  const index = e.index
  const first = reverse ? end + 5 : 0
  const line = reverse ? [...stops].reverse() : stops
  const cap = e.boost ? 144 : 18 // Rust caps speed at 18 m/s before the 8x multiplier.
  need(index < (northBank ? 1 : stops.length), 'sequence')
  const bit = 1 << index
  need(e.earned || e.boost, 'sequence')
  if (e.revisit) {
    need(!northBank && e.earned && index < s.count && s.missed & bit, 'sequence')
    need(Math.abs(e.dm / 10 - Math.min(63, Math.abs(line[index] - first))) < 0.2, 'distance')
    need(e.ms + 5 >= (e.dm * 100) / cap && e.ms <= now - s.at + 5000, 'time')
    s.missed &= ~bit
  } else {
    // A missed 320 m excursion restarts from its own departure. Its odometer
    // keeps the first attempt, so only the increment is tested here.
    need(index === s.count || (northBank && s.count === 1 && s.missed === 1), 'sequence')
    const delta = (e.dm - s.dm) / 10
    const dt = e.ms - s.ms
    if (northBank) need(Math.abs(delta - 320) <= 0.2, 'distance')
    else if (short && index) {
      // 35 m after one stamp + 90 m before the next one. There can be a
      // partial tick at the stamp and at the start and end of the jump.
      const overshoot = s.boost || e.boost ? 36 : 4.5
      need(delta >= Math.max(90, 125 - overshoot) - 0.1 && delta <= 125 + overshoot * 2 + 0.1, 'distance')
    } else {
      const expected = Math.abs(line[index] - (index ? line[index - 1] : first))
      // A tick lasts at most 250 ms; a gate can fall inside the final tick.
      need(Math.abs(delta - expected) <= 36.2, 'distance')
      if (!short || index === 0) {
        const over = e.dm / 10 - Math.abs(line[index] - first)
        need(over >= -0.1 && over <= (e.earned ? 4.6 : 36.1), 'distance')
      }
    }
    need(dt > 0 && delta > 0 && (dt * cap) / 1000 + 0.25 >= delta, 'time')
    need(e.ms <= now - s.start + 5000 && dt <= now - s.at + 8000, 'time')
    s.count = index + 1
    s.missed = e.earned ? s.missed & ~bit : s.missed | bit
    s.dm = e.dm
    s.ms = e.ms
  }
  s.at = now
  s.boost ||= e.boost
  s.modes |= e.modes
  return signed(secret, s)
}

function receipts(part, count, now, reverse = false) {
  need(
    part && Number.isFinite(part.position) && Array.isArray(part.stamps) && part.stamps.length === count,
    'stamps',
  )
  counters(part)
  return part.stamps.map((d, i) => {
    // Only Ihwaryeong moved across the old save cursor during migration.
    if (d === 'relocated' && count === 25 && i === 12 && !reverse && !part.ticket) return 0
    const date = typeof d === 'string' && d.length === 24 ? Date.parse(d) : NaN
    need(
      Number.isFinite(date) && date > 0 && date <= now + 86400000 && new Date(date).toISOString() === d,
      'stamps',
    )
    return date
  })
}
function finish(secret, part, leg, count) {
  if (!part.ticket) return null
  const s = read(secret, part.ticket)
  need(s.leg === leg && s.count === count && s.missed === 0 && s.dm === part.dm && s.ms === part.ms, 'ticket')
  return s
}
export function evaluate(secret, body, now) {
  const { course, main, north: spur } = body
  need(typeof course === 'string' && legPattern.test(course) && !course.endsWith('.ttukseom'))
  const reverse = course.endsWith('.reverse')
  const dates = [...receipts(main, 25, now, reverse), ...receipts(spur, 1, now)]
  need(
    Math.abs(main.position - (reverse ? stops[0] : end)) < 1 && Math.abs(spur.position - north) < 1,
    'stamps',
  )
  // Older southbound odometers predate the realignment from 598.12 km.
  // Signed entries must additionally match every gate, down to the decimetre.
  need(
    course.startsWith('summary')
      ? main.dm >= 29500 && main.dm <= 39200
      : main.dm / 10 >= (reverse ? end + 4 - stops[0] : 598120) && main.dm / 10 <= end + 1,
    'distance',
  )
  need(spur.dm >= 3200 && spur.dm % 3200 === 0, 'distance')
  for (const part of [main, spur]) need(part.ms * 0.144 + 0.2 >= part.dm / 10, 'time')
  const m = finish(secret, main, course, 25)
  const n = finish(secret, spur, course + '.ttukseom', 1)
  if (m && n) need(m.run === n.run, 'ticket')
  const group = m && n ? (m.boost || n.boost ? 'boost' : 'normal') : 'saved'
  const latest = Math.max(...dates)
  need(latest > 0 && new Set(dates).size > 1, 'stamps')
  return {
    board: course + '.' + group,
    modes: m && n ? m.modes | n.modes : 0,
    dm: main.dm + spur.dm,
    seconds: Math.floor((main.ms + spur.ms) / 1000),
    day: new Date((group === 'saved' ? latest : Math.max(m.at, n.at)) + 9 * 3600000)
      .toISOString()
      .slice(0, 10),
    // A withdrawal removes the whole entry. No stamp timestamps go into the database.
    receipt: digest(secret, 'finish', course + ':' + (m && n ? m.run : dates.join(','))),
  }
}
