import { HallError, digest, evaluate, issue, need } from './receipts.js'

export const pageSize = 10
function board(value) {
  need(typeof value === 'string' && /^(full|summary)(\.reverse)?\.(normal|boost|saved)$/.test(value))
  return value
}
function name(value) {
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : ''
  need(/^[가-힣a-zA-Z0-9_-]{2,12}$/.test(text) && /[가-힣a-zA-Z]/.test(text), 'name')
  return text
}
async function body(req) {
  need(req.headers.get('content-type')?.split(';')[0].trim() === 'application/json')
  const max = 8192
  need(Number(req.headers.get('content-length')) <= max && req.body, 'size', 413)
  const reader = req.body.getReader()
  const chunks = []
  let size = 0
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel()
      throw new HallError('size', 413)
    }
    chunks.push(value)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString())
  } catch {
    throw new HallError('invalid')
  }
}
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }
export function createHandler({ store, secret, clock = Date.now }) {
  return async (request) => {
    try {
      need(secret?.length >= 32 && store, 'unavailable', 503)
      const url = new URL(request.url)
      const key = request.headers.get('x-ride-key')
      if (key) need(/^[0-9a-f]{32}$/.test(key), 'device', 401)
      const owner = key ? digest(secret, 'owner', key) : null
      if (request.method === 'GET') {
        const b = board(url.searchParams.get('board'))
        const page = Number(url.searchParams.get('page') ?? 1)
        need(Number.isSafeInteger(page) && page >= 1 && page <= 100000)
        return Response.json(await store.list(b, owner, page, pageSize), { headers })
      }
      need(request.method === 'POST', 'method', 405)
      need(request.headers.get('origin') === url.origin, 'origin', 403)
      const data = await body(request)
      need(data && typeof data === 'object')
      const now = clock()
      if (data.action === 'start' || data.action === 'gate') {
        return Response.json({ ticket: issue(secret, data, now) }, { headers })
      }
      need(owner, 'device', 401)
      const action = data.action
      need(['register', 'withdraw', 'rename'].includes(action))
      const entry = action === 'register' ? evaluate(secret, data, now) : { board: board(data.board) }
      if (action !== 'withdraw') entry.name = name(data.name)
      // Count only mutations. No raw network address is persisted.
      const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim() || owner
      const limit = digest(secret, 'mutations-' + Math.floor(now / 600000), ip)
      await store.save({ action, owner, entry, limit })
      return Response.json({ board: entry.board }, { headers })
    } catch (err) {
      if (err instanceof HallError)
        return Response.json({ error: err.message }, { status: err.status, headers })
      console.error('Hall of fame request failed', err?.code ?? 'unexpected')
      return Response.json({ error: 'unavailable' }, { status: 503, headers })
    }
  }
}
