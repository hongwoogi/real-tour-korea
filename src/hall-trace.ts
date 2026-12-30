// Keep anonymous checkpoint receipts separate from the v8 passport. Losing
// the network must never interrupt riding or alter the player's earned stamps.
const prefix = 'realtour.hall.trace.'
export const northSuffix = '.ttukseom'
const active = new Map<string, Trace>()
const keyName = 'realtour.hall.owner'

export function randomKey() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(
    '',
  )
}

export function ownerKey(create = false) {
  try {
    const value = localStorage.getItem(keyName)
    if (value && /^[a-f0-9]{32}$/.test(value)) return value
    if (create) {
      const key = randomKey()
      localStorage.setItem(keyName, key)
      if (localStorage.getItem(keyName) === key) return key
    }
  } catch {
    /* Private browsing may block storage. Visitors can still read the board. */
  }
  if (create) throw Error('device')
}

export async function hallRequest<T>(path: string, payload?: object, owner?: string): Promise<T> {
  const res = await fetch('./api/hall' + path, {
    method: payload ? 'POST' : 'GET',
    body: payload ? JSON.stringify(payload) : undefined,
    headers: {
      ...(payload && { 'Content-Type': 'application/json' }),
      ...(owner && { 'X-Ride-Key': owner }),
    },
    cache: 'no-store',
    mode: 'same-origin',
    credentials: 'same-origin',
    signal: AbortSignal.timeout(12000),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'unavailable')
  return data
}

type Gate = {
  index: number
  ms: number
  dm: number
  earned: boolean
  boost: boolean
  modes: number
  revisit?: true
}
type State = {
  run: string
  ticket?: string
  failed?: boolean
  pending: Gate[]
  boost: boolean
  modes: number
  ms: number
  dm: number
}

function stored(leg: string): State | undefined {
  try {
    const s = JSON.parse(localStorage.getItem(prefix + leg) || 'null')
    if (s && /^[a-f0-9]{32}$/.test(s.run) && Array.isArray(s.pending)) return s
  } catch {
    /* No saved receipt. */
  }
}

class Trace {
  private sending?: Promise<void>
  constructor(
    readonly leg: string,
    readonly state: State,
  ) {}
  persist() {
    if (active.get(this.leg) !== this) return
    try {
      localStorage.setItem(prefix + this.leg, JSON.stringify(this.state))
    } catch {
      /* Save the game independently even when this receipt cannot be persisted. */
    }
  }
  motion(bike: boolean, auto: boolean, boost: boolean) {
    const s = this.state
    const modes = s.modes | (bike ? 1 : 2) | (auto ? 4 : 0)
    if ((s.boost || !boost) && modes === s.modes) return
    s.boost ||= boost
    s.modes = modes
    this.persist()
  }
  gate(index: number, ms: number, dm: number, earned: boolean, revisit: boolean) {
    const s = this.state
    if (s.failed || (revisit && !earned)) return
    if (!revisit) {
      s.ms = ms
      s.dm = dm
    }
    s.pending.push({
      index,
      ms,
      dm,
      earned,
      boost: s.boost,
      modes: s.modes,
      ...(revisit && { revisit: true }),
    })
    this.persist()
    void this.flush()
  }
  flush() {
    return (this.sending ??= this.send().finally(() => {
      this.sending = undefined
    }))
  }
  private async send() {
    const s = this.state
    while (active.get(this.leg) === this && !s.failed && (!s.ticket || s.pending.length)) {
      const starting = !s.ticket
      const payload = starting
        ? { action: 'start', leg: this.leg, run: s.run }
        : { action: 'gate', ticket: s.ticket, event: s.pending[0] }
      try {
        const response = await hallRequest<{ ticket: string }>('', payload)
        if (typeof response.ticket !== 'string') return
        s.ticket = response.ticket
        if (!starting) s.pending.shift()
        this.persist()
      } catch (err) {
        // A disconnected device can retry at the next gate or on opening the
        // board. An invalid chain stays eligible only for the saved category.
        if (
          err instanceof Error &&
          ['invalid', 'sequence', 'time', 'distance', 'ticket'].includes(err.message)
        ) {
          s.failed = true
          s.pending = []
          this.persist()
        }
        return
      }
    }
  }
}

function offline() {
  return new URLSearchParams(location.search).has('offline')
}

export function rideTrace(leg: string, fresh = false) {
  if (offline()) {
    // Called only on the first actual movement. An offline revisit can change
    // a receipt without changing the original time or odometer.
    resetTrace(leg)
    return
  }
  const current = active.get(leg)
  if (current && !fresh) return current
  let s = stored(leg)
  if (fresh) {
    const other = leg.endsWith(northSuffix) ? leg.slice(0, -northSuffix.length) : leg + northSuffix
    const run = (active.get(other)?.state ?? stored(other))?.run ?? randomKey()
    s = { run, pending: [], boost: false, modes: 0, ms: 0, dm: 0 }
  }
  if (!s) return
  const trace = new Trace(leg, s)
  active.set(leg, trace)
  if (fresh) trace.persist()
  if (!s.ticket || s.pending.length) void trace.flush()
  return trace
}

export async function finishReceipt(leg: string, counters: { ms: number; dm: number }) {
  // Reading a finished passport via an offline URL doesn't erase proof
  // obtained online or move an already registered ride to the saved board.
  const trace = offline() ? undefined : rideTrace(leg)
  if (trace) await trace.flush()
  const s = trace?.state ?? stored(leg)
  if (!s?.ticket || s.failed || s.pending.length || s.dm !== counters.dm || s.ms !== counters.ms) return
  return { run: s.run, ticket: s.ticket, boost: s.boost }
}

export function resetTrace(leg: string) {
  active.delete(leg)
  try {
    localStorage.removeItem(prefix + leg)
  } catch {
    /* Storage disabled. */
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', ({ key }) => {
    if (key === null) active.clear()
    else if (key.startsWith(prefix)) active.delete(key.slice(prefix.length))
  })
}
