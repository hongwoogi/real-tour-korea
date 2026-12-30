import { HallError, need } from './receipts.js'

// The driver binds every value, including the offset. Only one page and the
// requesting browser's row leave Postgres. Equal times share a rank.
export function postgresStore(sql) {
  return {
    async list(board, owner, page, size) {
      const offset = (page - 1) * size
      const [result] = await sql`
        WITH ranked AS (
          SELECT row_number() OVER (ORDER BY seconds, id)::int AS rn,
            rank() OVER (ORDER BY seconds)::int AS rank,
            name, seconds, dm, modes, to_char(day, 'YYYY-MM-DD') AS day,
            coalesce(owner = ${owner}, false) AS mine
          FROM hall_entries WHERE board = ${board}
        )
        SELECT count(*)::int AS total,
          coalesce(json_agg(to_jsonb(r) - 'rn' ORDER BY rn)
            FILTER (WHERE rn > ${offset} AND rn <= ${offset + size}), '[]') AS rows,
          (SELECT to_jsonb(m) - 'rn' FROM ranked m WHERE m.mine LIMIT 1) AS mine
        FROM ranked r`
      return result
    },
    async save({ action, entry, owner, limit }) {
      const { board, name, seconds, dm, day, receipt, modes } = entry
      // Only a short-lived, keyed digest is kept for each ten-minute bucket.
      const [bucket] = await sql`
        WITH cleanup AS (DELETE FROM hall_limits WHERE expires < now())
        INSERT INTO hall_limits (bucket, n, expires)
        VALUES (${limit}, 1, now() + interval '10 minutes')
        ON CONFLICT (bucket) DO UPDATE SET n = hall_limits.n + 1
        WHERE hall_limits.n < 24 RETURNING n`
      need(bucket, 'rate', 429)
      try {
        if (action === 'withdraw') {
          const rows = await sql`DELETE FROM hall_entries
            WHERE board = ${board} AND owner = ${owner} RETURNING id`
          need(rows.length, 'missing', 404)
        } else if (action === 'rename') {
          const rows = await sql`UPDATE hall_entries SET name = ${name}
            WHERE board = ${board} AND owner = ${owner} RETURNING id`
          need(rows.length, 'missing', 404)
        } else {
          const rows = await sql`
            INSERT INTO hall_entries (board, owner, name, seconds, dm, day, receipt, modes)
            VALUES (${board}, ${owner}, ${name}, ${seconds}, ${dm}, ${day}, ${receipt}, ${modes})
            ON CONFLICT (board, owner) DO UPDATE SET
              name = excluded.name, seconds = excluded.seconds, dm = excluded.dm,
              day = excluded.day, receipt = excluded.receipt, modes = excluded.modes
            WHERE excluded.seconds < hall_entries.seconds
              OR (excluded.seconds = hall_entries.seconds AND excluded.receipt = hall_entries.receipt)
            RETURNING id`
          need(rows.length, 'slower', 409)
        }
      } catch (err) {
        if (err.code === '23505')
          throw new HallError(err.constraint === 'hall_names' ? 'taken' : 'duplicate', 409)
        throw err
      }
    },
  }
}
