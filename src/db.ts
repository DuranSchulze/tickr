import { config } from 'dotenv'
import { neon } from '@neondatabase/serverless'
import { drizzle as drizzleNeonHttp } from 'drizzle-orm/neon-http'
import type { NeonHttpDatabase } from 'drizzle-orm/neon-http'
import { drizzle as drizzleNodePg } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'
import * as schema from './db/schema'

config({ path: '.env.local', quiet: true })
config({ quiet: true })

type Db = NeonHttpDatabase<typeof schema>

/**
 * Which driver talks to Postgres.
 *
 * - `neon`: Neon's HTTP driver. Only works against a Neon endpoint, and is the
 *   right choice for serverless hosts (Vercel) where TCP pools don't survive.
 * - `pg`:   a node-postgres connection pool. Works against any Postgres (a
 *   Docker container, a managed Postgres, or Neon itself) and suits a
 *   long-running Node server such as the Docker image.
 *
 * `DATABASE_DRIVER` forces one; otherwise Neon hosts get `neon` and every
 * other host gets `pg`.
 */
export function resolveDatabaseDriver(
  url: string | undefined,
  override = process.env.DATABASE_DRIVER,
): 'neon' | 'pg' {
  if (override === 'neon' || override === 'pg') return override
  if (!url) return 'neon'
  try {
    return new URL(url).hostname.endsWith('.neon.tech') ? 'neon' : 'pg'
  } catch {
    return 'neon'
  }
}

function createNodePgDb(url: string): Db {
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX) || 10,
  })
  pool.on('error', (err) => {
    // An idle client lost its connection (e.g. Postgres restarted). The pool
    // replaces it on the next query; without a listener Node would crash.
    console.error('[db] Idle Postgres client error', err)
  })
  const db = drizzleNodePg({ client: pool, schema })

  // The app is typed against neon-http, whose `batch()` node-postgres lacks.
  // Run the statements in order instead: same results, but not atomic.
  const batch = async (queries: ReadonlyArray<PromiseLike<unknown>>) => {
    const results: Array<unknown> = []
    for (const query of queries) results.push(await query)
    return results
  }
  return Object.assign(db, { batch }) as unknown as Db
}

function createDb(): Db {
  const url = process.env.DATABASE_URL!
  if (resolveDatabaseDriver(url) === 'pg') return createNodePgDb(url)
  return drizzleNeonHttp({ client: neon(url), schema })
}

export const db = createDb()
