# Database read-path fetching optimization

## Work item and current context

Work item: `.harness/database-fetching/`. Intake: the user asked on 2026-12-04 for a spec covering "database fetching optimization" for Trackly, captured as Maki task TIM-22. No GitHub issue was named, and `gh` is unavailable in this environment, so no issue was filed.

Prior artifacts:

- [Database performance P0 hardening](../database-performance/context-spec.md) — approved 2026-12-04; owns indexes, SQL aggregation, and the auth-path rewrite ([REQ-1](../database-performance/context-spec.md#req-1)–[REQ-7](../database-performance/context-spec.md#req-7)).
- [Database performance approvals](../database-performance/approvals.md) — records the P0 scope decision and the SHA-256 of the approved revision.
- Maki task TIM-22, "(Trackly) Database fetching optimization" — draft description derived from the same source reads. It is intake, not approval.

This work item is separate from the P0 item on purpose: editing the approved P0 spec would change its bytes and invalidate its approval. This spec takes only the read-path work the P0 item explicitly deferred.

## Users, goal, and evidence of current behavior

**Users.** No new user surface. Members, managers, admins, and public-API consumers see the same screens and response shapes; the change is felt as lower latency and smaller payloads.

**Goal.** Stop shipping rows and issuing statements that no consumer reads on the tracker's read paths: the dashboard state, the lite state, catalog loading, the paginated entries list, and the external API. No route, permission, visible copy, public response shape, schema, or migration changes.

**Current behavior.** Every finding below was read from the working tree at the named symbol. No database was queried, no query plan was captured, and no benchmark was run for this draft.

| ID  | Finding                                                                                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Bucket             |
| --- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| F1  | The dashboard state requests every `time_entries` column but projects 11 of them         | `getTrackerState` in `src/lib/server/tracker/state.server.ts` uses `db.select().from(timeEntries)` and maps only `id`, `workspaceMemberId`, `description`, `projectId`, `taskId`, `billable`, `startedAt`, `endedAt`, `durationSeconds`, `notes`, `entrySource` (tag ids are derived separately). It therefore ships `workspace_id`, `ip_address`, `location`, `latitude`, `longitude`, `location_source`, `location_accuracy_m`, `user_agent`, `client_mutation_id`, `created_at`, and `updated_at` for a 62-day window on every dashboard load. | Rows shipped       |
| F2  | Catalog loading requests full rows and the projector keeps three to five fields          | `loadTrackerCatalogs` in `src/lib/server/tracker/state-shared.server.ts` runs seven bare `db.select()` statements (`workspace_roles`, `departments`, `cohorts`, `projects`, `clients`, `tags`, `project_tasks`); `projectTrackerState` emits `id`, `name`, `color`, `clientId`, `archived`, `description`, `defaultBillableRate` only.                                                                                                                                                                                                            | Rows shipped       |
| F3  | The lite state repeats a query that the same call already ran                            | `getTrackerStateLite` in `src/lib/server/tracker/state-lite.server.ts` runs a second `workspaceRoles` select although `loadTrackerCatalogs` already returned the same rows in the same call. Its `memberClientBillableRates` query also combines `eq(workspaceMemberId, memberId)` with a redundant `inArray(workspaceMemberId, visibleMemberIds)` subquery. The route loaders for analytics, overview, reports, department-member analytics, workspace activity, and profile call this function.                                                 | Rows + round trips |
| F4  | The paginated entries list counts rows no caller reads and fetches tags in a second wave | `getPaginatedEntries` in `src/lib/server/tracker/entries-list.server.ts` runs `select()` over all entry columns, a range-wide `count(*)`, then a separate tag query. Its only caller, `TimeTrackerDashboard`, reads `result.entries` and `result.nextCursor` and never reads `totalCount`; no test or other module references `PaginatedEntriesResult`, `getPaginatedEntries`, or that counter.                                                                                                                                                   | Rows + round trips |
| F5  | External API list and detail reads use bare rows where the response documents a subset   | `src/lib/server/integrations/external-api-data.server.ts`: `listExternalClients`, `listExternalTags`, and `listExternalDepartments` use bare `select()`; `listExternalTimeEntries` selects `entry: timeEntries` (all columns) and fetches tags in a third statement; `getExternalMemberDayActivity` and `getExternalDtrIntegration` select full entry rows. The list responses publish a `pagination.total`, so their `count(*)` is part of the contract and is consumed.                                                                         | Rows + round trips |
| F6  | Calendar reads already project their columns                                             | `loadCalendarEntries` and `loadCalendarMemberOptions` in `src/lib/server/tracker/calendar.server.ts` use explicit column objects. They are not a target, but they show the pattern the other reads should follow.                                                                                                                                                                                                                                                                                                                                 | Reference          |

**Cost model.** `src/db.ts` resolves to Neon's HTTP driver on Neon hosts, where each statement is its own round trip, and to a `pg` pool elsewhere. A second wave therefore costs one network round trip per statement on the primary deployment. Row size matters independently of statement count because those rows cross the wire to the server function and then into the response.

## Included scope

[REQ-1](#req-1)-[REQ-6](#req-6): read-path projections, one deferred count removal, one duplicate-statement removal, and the measurement that makes the result reviewable. Each requirement is independently shippable and observable.

- Project the tracker state's entry rows to the fields it maps.
- Project catalog and member rows to the fields the projectors emit.
- Remove the unused entries-list count and return tags in the same statement.
- Remove the duplicate roles statement and redundant predicate in the lite state.
- Project the external API reads without changing their documented response.
- Add a repeatable measurement and a projection guard so the win is proven and does not regress silently.

## Excluded scope

- **Indexes, index rebuilds, and migrations.** Owned by the P0 item ([REQ-2](../database-performance/context-spec.md#req-2)) and the project preference that migrations stay non-destructive.
- **SQL aggregation rewrites for Reports, Analytics, and Overview.** Owned by [REQ-4](../database-performance/context-spec.md#req-4) and [REQ-5](../database-performance/context-spec.md#req-5).
- **Removing employment profiles and government IDs from the access path.** Owned by [REQ-7](../database-performance/context-spec.md#req-7).
- **Driver choice, pool sizing, and `db.batch` atomicity.** Deferred by the P0 spec.
- **Catalog TTL caching.** See [Q2](#rated-questions); this draft recommends keeping query-shape work separate from caching.
- **The task-sync-triggered page-one refetch** in `TimeTrackerDashboard` (`refreshAllEntries`). It fires on `subscribeToTaskSyncCompleted`; whether a delta fetch is worth it needs measurement first.
- **Changing the external API's `pagination.total`.** It is a documented, tested contract (`listPayload` in `src/lib/server/__tests__/external-api-query.test.ts`).
- **Analytics plan B1/B3** (timezone day keys, rollup drain). Owned by `docs/analytics-enhancement-plan.md`.

## User journeys, alternate paths, and recovery

1. **Dashboard load.** A member opens `/app/time-tracker`. The loader calls `getTrackerStateFn`. After [REQ-1](#req-1) the same entries, tags, catalogs, and members render; each entry carries fewer stored columns over the wire. The client cache helpers `upsertTrackerStateEntry` and `removeTrackerStateEntry` in `src/lib/time-tracker/query-keys.ts` keep working because they operate on the projected type.
2. **Route loads that do not render the timer.** Analytics, overview, reports, department-member analytics, workspace activity, and profile call `getTrackerStateLiteFn`. After [REQ-2](#req-2) and [REQ-4](#req-4) they receive the same state with one fewer statement and narrower rows.
3. **Loading older entries.** A member scrolls the all-entries list past the 62-day window. The client sends the cursor from the previous page and merges the result. After [REQ-3](#req-3) the server returns entries and tag ids in one statement and does not count the range; the client never read that count.
4. **External API consumer.** An integration calls a list or detail endpoint. After [REQ-5](#req-5) the JSON, including `pagination.total` and `tagIds`, is field-for-field identical to today; only the SQL that produced it narrows.
5. **Failure and recovery.**
   - _A projected column turns out to be used._ TypeScript catches it where the projector reads the row; if a consumer needs a field the API already documents, the contract test fails. Recovery is a one-line projection change.
   - _The tag aggregation returns a different shape._ The deep-equality test fails; the fallback is to keep the existing second query and ship the projection or count changes alone.
   - _The request-scoped access cache hides a statement count._ Measure at the database or `select`-spy level for the named function, not end-to-end, so the number is attributable.
   - _A driver difference._ The SQL must run on both Neon HTTP and `pg`; an aggregate or lateral that only one accepts is a defect and falls back to the second query.

## Requirements and acceptance

### [REQ-1] The tracker state selects only the entry columns it projects

`getTrackerState` must request exactly the columns it maps: `id`, `workspaceMemberId`, `description`, `projectId`, `taskId`, `billable`, `startedAt`, `endedAt`, `durationSeconds`, `notes`, and `entrySource`. Tag ids stay derived from `time_entry_tags`.

**Acceptance.**

- A Vitest `select` spy (the pattern exists in `src/lib/server/__tests__/mcp-auth.test.ts`) asserts the requested column set for the entries statement.
- For a seeded fixture, the returned `TimeEntry[]` is deep-equal to the current implementation, including `tagIds`, `endedAt` nullability, and `projectId` fallback to `''`.
- No `time_entries` column outside the list above appears in the select.
- `pnpm typecheck` passes.

### [REQ-2] Catalog and member loads project only the fields the projectors emit

`loadTrackerCatalogs` must select the fields `projectTrackerState` reads from each catalog. `getTrackerStateLite` must select the `workspaceMembers` fields `projectTrackerMember` reads. `getTrackerState`'s member join must follow the same rule, keeping `userId` because the join and the user lookup depend on it.

**Acceptance.**

- No bare `db.select()` remains in `loadTrackerCatalogs` or on `workspaceMembers` in `state-lite.server.ts` and `state.server.ts`.
- The emitted `TrackerState` is deep-equal to the current output for a seeded fixture: same roles, departments, cohorts, projects, clients, tags, project tasks, and members.
- Fields gated by permission (`clients.defaultBillableRate` only for managers) keep their current null/omission behavior.
- `pnpm typecheck` and the existing tracker-state tests pass.

### [REQ-3] The paginated entries list does not count rows nobody reads and returns tags in one statement

`getPaginatedEntries` must not compute a range-wide `count(*)` by default. The current caller does not read `totalCount`. Tag ids must be returned by the same statement as the page rows so a page is one round trip.

**Acceptance.**

- A statement spy observes one statement for a default page request (no cursor) and one for a cursor page.
- A page returns the same entries, order, `nextCursor`, and tag ids as today for overlapping, overnight, and multi-tag fixtures.
- `PaginatedEntriesResult` no longer publishes `totalCount`, or publishes it only behind an explicit input flag ([Q1](#rated-questions)); `TimeTrackerDashboard` compiles unchanged either way.
- Cursor paging covers the first page, a middle page, the last page, and an empty result without duplicate or dropped rows.
- `pnpm test` and `pnpm typecheck` pass.

### [REQ-4] The lite state removes one duplicate statement and one redundant predicate

`getTrackerStateLite` must reuse the roles returned by `loadTrackerCatalogs` instead of querying `workspaceRoles` again. The `memberClientBillableRates` predicate must not combine `eq(workspaceMemberId, memberId)` with `inArray(workspaceMemberId, visibleMemberIds)`.

**Acceptance.**

- A statement spy observes exactly one fewer statement than the current implementation for the same call.
- The returned `TrackerState` is deep-equal to the current output, including member roles, cohort ids, and client rates.
- No new access to `visibleMemberIds` remains where the member-scoped predicate already constrains the result.

### [REQ-5] External API reads project their columns without changing the contract

Every external list and detail read named in [F5](#users-goal-and-evidence-of-current-behavior) must request only the fields its response documents. `pagination.total` stays exact, `tagIds` stays in the entry payload, and joined display names stay unchanged.

**Acceptance.**

- A contract test records the current JSON for `listExternalClients`, `listExternalTags`, `listExternalDepartments`, `listExternalTimeEntries`, `getExternalMemberDayActivity`, and `getExternalDtrIntegration` on a seeded fixture, and the projected implementation returns field-for-field identical output.
- `pagination.total`, `totalPages`, and `hasMore` are unchanged for a filtered and an unfiltered request.
- `tagIds` and the member/project/client/task display names are unchanged.
- No bare `select()` remains on `clients`, `tags`, `departments`, or `time_entries` in that module where the response uses a subset.

### [REQ-6] Fetch cost is measured and the projection is guarded

The work item must produce a repeatable measurement and keep the projection from silently regressing.

**Acceptance.**

- A test or script seeds a representative fixture: ~200 members, populated catalogs, and one member with ~1,000 entries across the 62-day window and beyond.
- The measurement reports, per named path, the statement count, round-trip count, and `JSON.stringify(payload).length`.
- The before/after table is recorded in the execution artifact at execute time and linked from `context.md`.
- The projection assertions in [REQ-1](#req-1) and [REQ-3](#req-3) fail if a bare `select()` or the count is reintroduced in the named functions.
- The measured tracker-state payload meets the target agreed in [Q4](#rated-questions).

## Constraints, assumptions, and dependencies

- **Transport.** `src/db.ts` may run Neon HTTP or a `pg` pool. SQL must work on both. On Neon HTTP each statement is a round trip; on `pg` the same shapes still reduce rows and work.
- **No schema change, migration, index, or data edit.** This follows the project preference that migrations stay non-destructive and the P0 item's ownership of indexes.
- **Public contract.** The external REST responses, their field names, types, ordering, and pagination metadata are unchanged.
- **Internal shape change allowed.** Only `PaginatedEntriesResult` may change, and only because it has no consumer outside the named function and its single caller.
- **Type safety is the projection check.** `projectTrackerState`, `projectTrackerMember`, and the response mappers already name every field they read; narrowing the select must keep `pnpm typecheck` green.
- **Test capability.** Projection and statement-count tests need no database if they spy on the Drizzle builder. Payload deep-equality tests use the project's existing mocks or a local Postgres; no new service is required.
- **Work-item choice.** A separate item from `.harness/database-performance/` is deliberate: the P0 spec is approved, and adding requirements to it would invalidate that approval and mix stages.
- **Tooling gap.** Graphify is unavailable on this Windows host (recorded in `.harness/brain/constraint-graphify-and-gh-are-unavailable-on-this-windows-.md`), and `gh` is absent. Recall used targeted local search, and no issue exists for this work item.
- **No design surface.** This change adds no UI, component, or visual state, so no design section is required before workflow.

## Evidence versus assumptions

- **Verified:** F1-F5 at the cited symbols; `getPaginatedEntries` has one in-repo caller and no test references its result type; `totalCount` usage elsewhere belongs to members, catalogs, and audit screens; the external API publishes `pagination.total` and the existing tests pin `listPayload`; `calendar.server.ts` already projects columns; `time_entries` has the 20 columns named in [F1](#users-goal-and-evidence-of-current-behavior).
- **Inferred, not measured:** that shipped rows dominate the dashboard's cost more than statement count; that the external API volume is large enough to matter; the exact payload reduction from narrowing each table.
- **Unverified in this stage:** no database was queried, no statement was executed, no `EXPLAIN` was captured, and no benchmark was run. All acceptance checks are for execute and QA.

## Rated questions

| ID  | Question                                                                         | Impact | Blocks approval | Consequence if wrong                                                                                                               | Recommended answer                                                                                                                           |
| --- | -------------------------------------------------------------------------------- | ------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Remove `totalCount` from `getPaginatedEntries`, or keep it behind an input flag? | 3      | No              | Removing an unread field is safe today but changes a server-function type; a future caller that wants a count would need the flag. | **Remove it.** No consumer exists, and the count is a range scan on every page. Add `includeTotalCount` only when a real caller needs it.    |
| Q2  | Is catalog TTL caching in scope?                                                 | 3      | No              | Mixing caching with query shapes adds staleness and invalidation work to a diff that is otherwise mechanical and reversible.       | **Out of scope.** Measure first; revisit as its own item if `loadTrackerCatalogs` still dominates.                                           |
| Q3  | Should the external API's exact per-page count be optimized?                     | 3      | No              | `pagination.total` is a documented, tested contract; caching or approximating it changes what API consumers see.                   | **Keep it exact and out of scope.** Project the selected columns only.                                                                       |
| Q4  | What measured reduction makes this shippable?                                    | 2      | No              | Without a target, the change can ship with no demonstrable benefit; too high a target blocks a legitimate improvement.             | **Record a baseline first, then require at least a 30% reduction in the `getTrackerState` JSON payload with no statement-count regression.** |
| Q5  | Should `calendar.server.ts` adopt a shared projection constant?                  | 1      | No              | A shared constant could drift from the calendar's own response fields; leaving it is harmless.                                     | **Leave it as-is.** Reuse the constant only if it removes duplication without coupling unrelated responses.                                  |
