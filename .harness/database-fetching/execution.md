# Database read-path fetching — execution

- Date: 2026-12-04
- Stage: execute (implementation handoff). QA has not run.
- Approved spec: [context-spec.md](context-spec.md) at `a5093a6dd54960e77d42d234f45d7e09654246b2ad7347661d800d75d1fc1014`. Verified against current bytes at the start of this stage.
- Approved workflow: [workflow.md](workflow.md) at `318144ed5809db40bc415b2a544e55f5bc636929dd5cb3e414c387e95cd30eec`. Verified against current bytes, and it cites the same spec SHA.
- Revision: `HEAD` `14696c2` on `staging`, plus a working tree with many uncommitted user edits that predate this stage. None were reverted. `state.server.ts` and `state-lite.server.ts` were already modified, and `state-shared.server.ts` was already untracked. This stage built on top of those versions.
- Environment: Windows 11 Pro, Node v26.13.1, pnpm 10.10.0, Vitest 3.2.4. There was no database, because no test DB URL was set and Docker was not running.
- Knowledge graph: Graphify 0.9.126 is now installed on this host. The `check` and `update` commands both succeeded (6,735 nodes). This contradicts the older brain constraint that says Graphify is unavailable.

## Changes by requirement

### [REQ-1] Tracker state entry projection

- New file `src/lib/server/tracker/shared/time-entry-columns.ts`. It defines `timeEntryListColumns`, which holds the 11 mapped columns, and `toTrackerTimeEntry`, which is the shared `TimeEntry` mapper.
- `getTrackerState` in `src/lib/server/tracker/state.server.ts` now runs `select(timeEntryListColumns)`. Entries are mapped through `toTrackerTimeEntry`.

### [REQ-2] Catalog and member projections

- `loadTrackerCatalogs` in `src/lib/server/tracker/state-shared.server.ts`: each of the 7 catalog selects now uses a module-local column object that matches what `projectTrackerState` emits.
- New `trackerMemberColumns` and `TrackerMemberRow`. `projectTrackerMember` now accepts `Omit<TrackerMemberRow, 'userId'>`, so a field missing from the projection is a type error.
- The `getTrackerState` member join now selects `member: trackerMemberColumns`. `userId` is kept, as the spec requires. The `getTrackerStateLite` member select uses the same columns.
- Left as-is: the `memberClientBillableRates` select (one member's rows; not named by REQ-2) and the `cohortMembers` select (the table only has the two columns that are read).

### [REQ-3] Paginated entries: no count, one statement

- `getPaginatedEntries` in `src/lib/server/tracker/entries-list.server.ts` now issues one select with `timeEntryListColumns` plus the correlated `entryTagIds` aggregate: `coalesce((select array_agg(...)), '{}')`. Workflow decision [D1](workflow.md#open-decisions) chose this aggregate path, and the fallback second query was not needed.
- The range-wide `count()` and the second `time_entry_tags` query are deleted. Per [Q1](context-spec.md#rated-questions), `PaginatedEntriesResult` is now `{ entries, nextCursor }`. `TimeTrackerDashboard` and `getPaginatedEntriesFn` compile without changes.
- `normalizeTagIds` accepts a JS array or a raw Postgres array literal, so tags cannot silently disappear if a driver returns `varchar[]` as a string.
- Issue found and fixed during execute: rendering the SQL showed that Drizzle emits bare column names in single-table selects, so the subquery read `where "time_entry_id" = "id"`. That only worked because `time_entry_tags` has no `id` column. Every identifier is now table-qualified, and a guard test pins the rendered SQL.

### [REQ-4] Lite state: one duplicate statement and one redundant predicate removed

- `getTrackerStateLite` in `state-lite.server.ts` builds `roleMap` from `catalogs.rolesRows`, and the second `workspaceRoles` select is deleted. This is safe because the catalog roles query returns every workspace role whenever the caller can view members or catalogs. Otherwise it returns only the caller's own role, and in that case the caller is the only visible member. `getTrackerState` already relied on this. That closes workflow risk 3.
- The `visibleMemberIds` subquery and its `inArray` predicate are removed from the client-rate query. The `eq(workspaceMemberId, memberId)` predicate already constrains the result.

### [REQ-5] External API projections

- `src/lib/server/integrations/external-api-data.server.ts` now has module-local column objects for clients, tags, departments, list entries, day-activity entries, DTR entries, and the `findExternalMember` member row.
- The response mappers, the `count(*)` queries (`pagination.total`), and the `time_entry_tags` lookup are unchanged. The remaining bare `select()` is on `time_entry_tags`, and it selects only that table's two columns.

### [REQ-6] Measurement and guards

- `src/lib/server/__tests__/fixtures/fake-fetch-db.ts` is a recording fake `#/db`. For each awaited statement it records the table, projection keys, nested and whole-table expansions, rows, bytes returned, and dependency wave.
- `src/lib/server/__tests__/fixtures/tracker-fetch-fixture.ts` seeds 200 members, 4 roles, 8 departments, 16 cohorts, 20 clients, 60 projects, 200 tasks, and 30 tags. It also seeds one member with 1,000 entries over 180 days: 345 are in the 62-day window, and each has realistic IP, location, user-agent, and mutation-id values.
- `src/lib/server/__tests__/tracker-fetch-cost.test.ts` measures 10 paths and pins each response by SHA-256 in `__snapshots__/tracker-fetch-cost.test.ts.snap`. It also asserts the agreed thresholds against the recorded `BASELINE`.
- `src/lib/server/__tests__/tracker-fetch-projection.test.ts` holds the projection-key and statement-count guards for REQ-1 to REQ-5.

## Measurement ([REQ-6](context-spec.md#req-6-fetch-cost-is-measured-and-the-projection-is-guarded), [Q4](context-spec.md#rated-questions))

The baseline was recorded with workflow step 1 on the pre-change tree, before any production edit. The after numbers come from the final tree. **Fetched bytes** means `JSON.stringify` of the rows the database returned to the server. **Response bytes** means `JSON.stringify` of the function's result.

| Path                           | Statements  | Waves     | Fetched bytes     | Δ fetched  | Response bytes    |
| ------------------------------ | ----------- | --------- | ----------------- | ---------- | ----------------- |
| `getTrackerState`              | 12 → 12     | 1 → 1     | 471,662 → 210,978 | **−55.3%** | 199,155 → 199,155 |
| `getTrackerStateLite`          | 12 → **11** | 2 → 2     | 184,461 → 86,730  | −53.0%     | 83,946 → 83,946   |
| `getPaginatedEntries` (page 1) | 3 → **1**   | 2 → **1** | 42,202 → 16,922   | −59.9%     | 16,578 → 16,560   |
| `getPaginatedEntries` (cursor) | 3 → **1**   | 2 → **1** | 42,171 → 16,985   | −59.7%     | 16,633 → 16,615   |
| `listExternalTimeEntries`      | 3 → 3       | 2 → 2     | 49,294 → 28,505   | −42.2%     | 26,777 → 26,777   |
| `listExternalClients`          | 2 → 2       | 1 → 1     | 4,292 → 3,412     | −20.5%     | 3,259 → 3,259     |
| `listExternalTags`             | 2 → 2       | 1 → 1     | 5,705 → 4,385     | −23.1%     | 4,391 → 4,391     |
| `listExternalDepartments`      | 2 → 2       | 1 → 1     | 1,910 → 1,558     | −18.4%     | 1,564 → 1,564     |
| `getExternalMemberDayActivity` | 2 → 2       | 2 → 2     | 11,938 → 5,486    | −54.0%     | 2,974 → 2,974     |
| `getExternalDtrIntegration`    | 2 → 2       | 2 → 2     | 11,436 → 4,171    | −63.5%     | 355 → 355         |

**How the Q4 target was read.** REQ-1 requires the returned `TrackerState` to be deep-equal to today's output, so the response itself cannot shrink. The 30% target was therefore applied to the bytes the database ships to the server for `getTrackerState`. That number dropped 55.3%, and no path regressed on statement count. The paginated responses shrank by exactly 18 bytes: the removed `,"totalCount":1000`. If Q4 was meant to cover something else, such as a measured HTTP response, this decision should go back to the spec gate.

**What this measurement is not.** It is a deterministic model, not a benchmark. It does not include database execution time, real network latency, or the cost of the correlated tag aggregate on Postgres.

## Checks

| Check | Requirement IDs | Command or action                                                                                                                                    | Expected                                                                                                                                            | Observed                                                                                                                                                                                                                                                                                         | Result                       |
| ----- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------- |
| C1    | REQ-6           | `./node_modules/.bin/vitest run src/lib/server/__tests__/tracker-fetch-cost.test.ts` on the pre-change tree                                          | Baseline recorded before step 2                                                                                                                     | Baseline table above. All 10 responses were pinned by hash, and the first rerun matched them, which shows the fixture is deterministic.                                                                                                                                                          | Pass                         |
| C2    | REQ-1           | `tracker-fetch-projection.test.ts` › `[REQ-1]`                                                                                                       | The entries statement requests exactly 11 keys. Tags, the running entry, and the `projectId ''` fallback are preserved.                             | As expected. The response hash is unchanged from the baseline.                                                                                                                                                                                                                                   | Pass                         |
| C3    | REQ-2           | `[REQ-2]` tests plus the cost-test response hashes                                                                                                   | Each catalog's keys match its projector. No wide rows. The `TrackerState` is unchanged. The manager-gated client rate still comes back as a number. | As expected. The `getTrackerState` and `getTrackerStateLite` hashes are unchanged.                                                                                                                                                                                                               | Pass                         |
| C4    | REQ-4           | `[REQ-4]` test plus the cost test                                                                                                                    | One fewer statement, roles read once, and a deep-equal state                                                                                        | 12 → 11 statements, one `workspace_roles` read, all members keep their role, hash unchanged                                                                                                                                                                                                      | Pass                         |
| C5    | REQ-3           | `[REQ-3]` tests                                                                                                                                      | One statement per page and no count. Same entries, order, `nextCursor`, and `tagIds`. First, middle, last, and empty pages all work.                | As expected. A full walk over 1,000 entries had no duplicates or gaps. A temporary side-by-side run against the `HEAD` version of `entries-list.server.ts` (deleted afterwards) gave byte-identical output for the first, middle, and last pages once `totalCount` was removed.                  | Pass                         |
| C6    | REQ-5           | `[REQ-5]` tests plus the cost-test hashes for all six endpoints                                                                                      | Field-for-field identical JSON, including `pagination.total`, `tagIds`, and display names                                                           | All six hashes unchanged. The count is still issued and returned exactly, and the tag lookup is kept.                                                                                                                                                                                            | Pass                         |
| C6b   | REQ-1, REQ-3    | Guard sensitivity: temporarily reintroduced the bare `select()` in `getTrackerState` and the `count(*)` in `getPaginatedEntries`, then restored both | The guards fail                                                                                                                                     | 5 tests failed (REQ-1, REQ-2, two REQ-3, REQ-6 threshold). All passed again after restoring.                                                                                                                                                                                                     | Pass                         |
| C7    | All             | `pnpm check-all` (rerun after the SQL-qualification fix)                                                                                             | Exit 0                                                                                                                                              | Exit 0. Typecheck clean, lint clean, `Test Files 130 passed \| 2 skipped`, `Tests 854 passed \| 10 skipped`. The skipped tests are the two `*.postgres.test.ts` suites, which need a test DB URL.                                                                                                | Pass                         |
| C8    | REQ-6           | Cost test › `meets the agreed reduction against the recorded baseline`                                                                               | At least 30% fewer `getTrackerState` fetched bytes, and no statement-count regression                                                               | −55.3%. Every path's statements are at or below baseline.                                                                                                                                                                                                                                        | Pass (see the Q4 note above) |
| C9    | All             | Manual smoke on a seeded workspace                                                                                                                   | Pages render, and the API returns the same fields                                                                                                   | Not run. This is a QA check and no database was available.                                                                                                                                                                                                                                       | Skipped                      |
| C10   | All             | `git status`/`git diff` on the touched paths                                                                                                         | No schema, migration, route, permission, or copy change                                                                                             | Production edits are limited to `state.server.ts`, `state-lite.server.ts`, `state-shared.server.ts`, `entries-list.server.ts`, `external-api-data.server.ts`, and the new `shared/time-entry-columns.ts`. The `src/db/schema.ts` and `drizzle/` changes predate this stage and were not touched. | Pass                         |

## Unverified and handed to QA

- **The real driver path for `array_agg` (highest risk).** The correlated `coalesce(array_agg(...), '{}')` has not run on Neon HTTP or `pg`. Its SQL renders correctly, and `normalizeTagIds` covers both array and string decoding, but query execution, decoding, and per-row cost on Postgres are still unobserved. QA should load the all-entries list and check tags on multi-tag, untagged, and running entries. If it fails, fall back to the second tag query and keep the count removal, as the workflow already allows.
- **Tag order.** This was already unordered before the change (no `ORDER BY` on either tag read), and it is still unordered. Nothing in the client depends on the order.
- **C9 manual smoke.** This covers `/app/time-tracker`, cursor loading, timer and edit flows, the lite-state routes, and the six `/api/v1` endpoints.
- **Real performance.** No `EXPLAIN` or latency numbers were captured.

## Trail

- [Context spec](context-spec.md) · [Workflow](workflow.md) · [Approvals](approvals.md) · [Task memory](context.md)
