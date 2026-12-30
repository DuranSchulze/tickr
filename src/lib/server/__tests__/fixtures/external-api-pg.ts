import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite } from '@electric-sql/pglite'
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm'
import { drizzle } from 'drizzle-orm/pglite'
import { hashApiKey } from '../../integrations/api-keys.server'

export const WORKSPACE_ID = 'ws_main'
export const OTHER_WORKSPACE_ID = 'ws_other'
/** Fake credentials that only exist inside the in-memory test database. */
export const API_KEY = 'tickr_test_main_key'
export const TEST_JWT_SECRET = 'external-api-test-secret-not-for-real-use'

/** In-memory Postgres with every real migration, so indexes and enums match. */
export async function createMigratedPglite(): Promise<PGlite> {
  const client = new PGlite({ extensions: { pg_trgm } })
  const dir = join(process.cwd(), 'drizzle')
  const journal = JSON.parse(
    readFileSync(join(dir, 'meta/_journal.json'), 'utf8'),
  ) as { entries: Array<{ tag: string }> }
  for (const { tag } of journal.entries) {
    await client.exec(readFileSync(join(dir, `${tag}.sql`), 'utf8'))
  }
  return client
}

export const createTestDb = (client: PGlite) => drizzle(client)

/** Two workspaces, one role each, and an API key for the main workspace. */
export async function seedWorkspaces(client: PGlite) {
  await client.exec(`
    insert into workspaces (id, name, slug, timezone) values
      ('${WORKSPACE_ID}', 'Main', 'main', 'Asia/Manila'),
      ('${OTHER_WORKSPACE_ID}', 'Other', 'other', 'UTC');
    insert into workspace_roles (id, workspace_id, name, permission_level) values
      ('role_owner', '${WORKSPACE_ID}', 'Owner', 'OWNER'),
      ('role_staff', '${WORKSPACE_ID}', 'Staff', 'EMPLOYEE'),
      ('role_other', '${OTHER_WORKSPACE_ID}', 'Staff', 'EMPLOYEE');
  `)
  await client.query(
    `insert into workspace_api_keys
       (id, workspace_id, name, token_hash, token_prefix, last_four)
     values ('key_main', $1, 'Test key', $2, 'tickr_test', '_key')`,
    [WORKSPACE_ID, hashApiKey(API_KEY)],
  )
}

export function apiRequest(
  path: string,
  params: Record<string, string> = {},
  credential = API_KEY,
) {
  const url = new URL(`http://localhost/api/v1/${path}`)
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value)
  }
  return new Request(url, {
    headers: { Authorization: `Bearer ${credential}` },
  })
}
