import { PGlite } from '@electric-sql/pglite'
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite'
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { getPaginatedEntries } from '../tracker/entries-list.server'

const database = vi.hoisted(() => ({
  db: undefined as unknown,
}))
vi.mock('@tanstack/react-start/server-only', () => ({}))
vi.mock('#/db', () => ({
  get db() {
    return database.db
  },
}))
vi.mock('../workspace-access.server', () => ({
  requireWorkspaceAccess: async () => ({
    workspace: { id: 'workspace' },
    member: { id: 'member' },
  }),
}))

let close: (() => Promise<void>) | undefined

beforeAll(async () => {
  const fixture = `
    create temporary table time_entries (
      id varchar primary key, workspace_id varchar, workspace_member_id varchar,
      description varchar, project_id varchar, task_id varchar, billable boolean,
      overtime_25 boolean not null default false,
      started_at timestamptz, ended_at timestamptz, duration_seconds int,
      notes text, entry_source varchar,
      created_at timestamptz not null default now()
    );
    create temporary table time_entry_tags (
      time_entry_id varchar, tag_id varchar, primary key (time_entry_id, tag_id)
    );
    insert into time_entries (id, workspace_id, workspace_member_id, started_at)
    values
      ('a', 'workspace', 'member', '2026-10-02T08:00:00.123456Z'),
      ('b', 'workspace', 'member', '2026-10-02T08:00:00.123456Z'),
      ('c', 'workspace', 'member', '2026-10-02T08:00:00.123455Z'),
      ('d', 'workspace', 'member', '2026-10-01T08:00:00Z'),
      ('foreign', 'workspace', 'other', '2026-10-02T08:00:00.123456Z');
    update time_entries set ended_at = '2026-10-01T09:00:00Z' where id = 'd';
    insert into time_entry_tags values ('a', 'tag-a');
  `
  const connectionString = process.env.TRACKER_PAGINATION_TEST_DATABASE_URL
  if (connectionString) {
    const hostname = new URL(connectionString).hostname
    if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
      throw new Error('Pagination tests require local PostgreSQL')
    }
    const client = new Client({
      connectionString,
      connectionTimeoutMillis: 5000,
    })
    await client.connect()
    close = () => client.end()
    await client.query(fixture)
    database.db = drizzlePg(client)
  } else {
    const client = new PGlite()
    close = () => client.close()
    await client.exec(fixture)
    database.db = drizzlePglite(client)
  }
}, 20000)

afterAll(async () => {
  await close?.()
})

it('pages across tied and sub-millisecond timestamps without skips or repeats', async () => {
  const filters = { limit: 1, startDate: '2026-10-02', endDate: '2026-10-02' }
  const first = await getPaginatedEntries(filters)
  expect(first.entries[0]).toMatchObject({
    id: 'b',
    startedAt: '2026-10-02T08:00:00.123Z',
  })
  expect(first.nextCursor).toBe('2026-10-02T08:00:00.123456Z|b')

  const second = await getPaginatedEntries({
    ...filters,
    cursor: first.nextCursor!,
  })
  expect(second.entries.map(({ id, tagIds }) => [id, tagIds])).toEqual([
    ['a', ['tag-a']],
  ])
  expect(second.nextCursor).toBe('2026-10-02T08:00:00.123456Z|a')

  const third = await getPaginatedEntries({
    ...filters,
    cursor: second.nextCursor!,
  })
  expect(third.entries.map(({ id }) => id)).toEqual(['c'])
  expect(third.nextCursor).toBeNull()
})

it('continues to accept a legacy timestamp-only cursor', async () => {
  const page = await getPaginatedEntries({
    limit: 10,
    cursor: '2026-10-02T08:00:00.123Z',
  })
  expect(page.entries.map(({ id }) => id)).toEqual(['d'])
  expect(page.nextCursor).toBeNull()
})
