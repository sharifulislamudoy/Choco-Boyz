/**
 * Local API on port 8787, used by `npm run dev`.
 * Without DATABASE_URL it runs a throwaway Postgres in memory with the passcode "friday".
 */
import { serve } from '@hono/node-server'
import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/node-postgres'
import { drizzle as drizzleLite } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import pg from 'pg'
import { createApp, type Db } from './app.js'
import { hashPasscode } from './auth.js'
import { readEnv } from './config.js'
import * as schema from './schema.js'

const test = process.argv.includes('--test')
if (!test) try { process.loadEnvFile('.env') } catch { /* no .env file: use the in-memory database */ }
const env = readEnv(test ? {} : process.env)
let db: Db
if (env.databaseUrl) db = drizzle(new pg.Pool({ connectionString: env.databaseUrl, max: 3 }), { schema }) as Db
else {
  const lite = drizzleLite(new PGlite(), { schema })
  await migrate(lite, { migrationsFolder: 'drizzle' })
  db = lite as unknown as Db
  console.log('In-memory database. Passcode: friday')
}
const app = createApp({
  db, secureCookies: false, cloudinary: env.cloudinary, live: test ? readEnv(process.env).live : env.live, telegram: env.telegram,
  passcodeHash: env.databaseUrl ? env.passcodeHash : hashPasscode('friday'),
  sessionSecret: env.databaseUrl ? env.sessionSecret : 'development-only-secret-development-only',
})
serve({ fetch: app.fetch, port: 8787 }, () => console.log('API on http://localhost:8787'))
