import { neon } from '@neondatabase/serverless'
import { createHandler } from '../server/hall.js'
import { postgresStore } from '../server/hall-store.js'

const url = process.env.HALL_DATABASE_URL
const handle = createHandler({
  store: url ? postgresStore(neon(url)) : null,
  secret: process.env.HALL_SECRET,
})

export async function GET(request) {
  return handle(request)
}

export async function POST(request) {
  return handle(request)
}
