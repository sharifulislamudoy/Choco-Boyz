import { drizzle } from 'drizzle-orm/node-postgres'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

// Creates or updates the tables. Run by hand with `npm run db:migrate`, and by Vercel on each production deploy (`--deploy`).
const deploying = process.argv.includes('--deploy')
try { process.loadEnvFile('.env') } catch { /* variables may come from the shell instead */ }

if (deploying && process.env.VERCEL_ENV !== 'production') {
  console.log('Not a production deploy: database left alone.')
  process.exit(0)
}
const url = process.env.DATABASE_URL
if (!url) {
  if (deploying) {
    console.log('DATABASE_URL is not set: the app will run in Local mode.')
    process.exit(0)
  }
  console.error('DATABASE_URL is missing. Copy .env.example to .env and paste your Neon connection string.')
  process.exit(1)
}

const config = { migrationsFolder: 'drizzle' }
let connected = false
try {
  if (!/^postgres(ql)?:\/\/\S+$/.test(url)) throw new Error('It must start with postgresql:// and have no quotes, spaces or "psql" around it.')
  const pool = new pg.Pool({ connectionString: url, max: 1, connectionTimeoutMillis: 15_000 })
  await pool.query('select 1')
  connected = true

  // If the first SQL file was pasted into Neon's SQL Editor, record it instead of creating the tables twice.
  // The index checked here is the last thing that file creates.
  const { rows: [found] } = await pool.query(`select to_regclass('public.team_names_updated') is not null as tables, to_regclass('drizzle.__drizzle_migrations') is not null as history`)
  if (found.tables && !found.history) {
    const first = readMigrationFiles(config)[0]!
    await pool.query('create schema if not exists drizzle')
    await pool.query('create table drizzle.__drizzle_migrations (id serial primary key, hash text not null, created_at bigint)')
    await pool.query('insert into drizzle.__drizzle_migrations (hash, created_at) values ($1, $2)', [first.hash, first.folderMillis])
  }
  await migrate(drizzle(pool), config)
  await pool.end()
  console.log('Database is ready.')
} catch (e) {
  // Never print the connection string: build logs can be shared.
  const cause = e instanceof Error && e.cause instanceof Error ? e.cause : e
  const { message, code } = cause as Error & { code?: string }
  console.error(connected ? 'Connected, but the tables could not be created.' : 'Cannot connect to the database. Check DATABASE_URL.')
  console.error([code, (message || 'Unknown error').replaceAll(url, '***')].filter(Boolean).join(': '))
  process.exit(1)
}
