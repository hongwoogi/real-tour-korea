import { randomBytes } from 'node:crypto'
import { Readable } from 'node:stream'
import { createHandler } from './hall.js'
import { memoryStore } from './hall-memory.js'

// Vite development and "vite preview" must never read production credentials.
// Every local server has an empty, temporary board.
export function localHall(server) {
  const handle = createHandler({ store: memoryStore(), secret: randomBytes(32).toString('hex') })
  server.middlewares.use((req, res, next) => {
    if (req.url?.split('?')[0] !== '/api/hall') return next()
    const url = (req.socket.encrypted ? 'https://' : 'http://') + req.headers.host + req.url
    const request = new Request(url, {
      method: req.method,
      headers: req.headers,
      ...(req.method === 'POST' && { body: Readable.toWeb(req), duplex: 'half' }),
    })
    handle(request)
      .then(async (result) => {
        res.writeHead(result.status, Object.fromEntries(result.headers))
        res.end(Buffer.from(await result.arrayBuffer()))
      })
      .catch(next)
  })
}
