import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'

try { process.loadEnvFile('.env') } catch { /* variables may come from the shell instead */ }
const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL is missing. Copy .env.example to .env and paste your Neon connection string.')
  process.exit(1)
}
const pool = new pg.Pool({ connectionString: url, max: 1 })
await migrate(drizzle(pool), { migrationsFolder: 'drizzle' })
await pool.end()
console.log('Database is ready.')
