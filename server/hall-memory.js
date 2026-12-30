// Isolated Vite development data. Production only uses the Postgres adapter.
import { need } from './receipts.js'
export function memoryStore() {
  const entries = []
  let serial = 0
  return {
    async list(board, owner, page, size) {
      let rank = 0,
        last = -1
      const results = entries
        .filter((x) => x.board === board)
        .sort((a, b) => a.seconds - b.seconds || a.id - b.id)
        .map(({ name, seconds, day, dm, modes, owner: who }, i) => {
          if (seconds !== last) rank = i + 1
          last = seconds
          return { name, seconds, day, dm, modes, rank, mine: who === owner }
        })
      return {
        total: results.length,
        rows: results.slice((page - 1) * size, page * size),
        mine: results.find((r) => r.mine) ?? null,
      }
    },
    async save({ action, owner, entry }) {
      const old = entries.find((x) => x.owner === owner && x.board === entry.board)
      if (action !== 'register') need(old, 'missing', 404)
      if (action === 'withdraw') {
        entries.splice(entries.indexOf(old), 1)
        return
      }
      need(
        !entries.some(
          (x) => x !== old && x.board === entry.board && x.name.toLowerCase() === entry.name.toLowerCase(),
        ),
        'taken',
        409,
      )
      if (action === 'rename') {
        old.name = entry.name
        return
      }
      need(!entries.some((x) => x !== old && x.receipt === entry.receipt), 'duplicate', 409)
      if (old) {
        need(
          entry.seconds < old.seconds || (entry.receipt === old.receipt && entry.seconds === old.seconds),
          'slower',
          409,
        )
        Object.assign(old, entry)
      } else entries.push({ ...entry, id: ++serial, owner })
    },
  }
}
