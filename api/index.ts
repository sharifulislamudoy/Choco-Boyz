import { drizzle } from 'drizzle-orm/node-postgres'
import pg from 'pg'
import { createApp, type Db } from '../server/app.js'
import { readEnv } from '../server/config.js'
import * as schema from '../server/schema.js'

const { databaseUrl, ...env } = readEnv()
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl, max: 3, idleTimeoutMillis: 5000, connectionTimeoutMillis: 10_000 }) : null
// Neon closes idle connections when it sleeps; the pool simply opens a new one.
pool?.on('error', (e) => console.warn('Idle database connection closed:', e.message))

const app = createApp({ ...env, db: pool ? (drizzle(pool, { schema }) as Db) : null, secureCookies: true })
const handler = (request: Request) => app.fetch(request)
export const GET = handler
export const POST = handler
export const PUT = handler
export const DELETE = handler
