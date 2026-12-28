# Database performance P0 hardening

**Draft for approval** · 2026-12-04 · No repository baseline was pinned for this draft; evidence cites the working tree at intake.

Work item: `.harness/database-performance/`. Intake: the user's consolidated performance audit (2026-12-04), which deduplicated three overlapping audits into four cost buckets: rows shipped, round trips, scans, and write amplification. No GitHub issue was named, and `gh` is unavailable in this environment, so no issue was filed. Related artifacts: [`docs/analytics-enhancement-plan.md`](../../docs/analytics-enhancement-plan.md) (owns B1 timezone keys, B3 async drain, B4 remaining rewrites), [constraint: Graphify and gh unavailable](../brain/constraint-graphify-and-gh-are-unavailable-on-this-windows-.md).

The code audit's own prioritisation is the intake order: this spec takes the **P0** set only. P1 and P2 findings are listed as exclusions so the next work item starts from a clean boundary instead of re-auditing.

## Users, goal, and current behavior

**Users.** No new user surface. Members, managers, and admins see the same screens; the change is felt as latency, and as not leaking HR identifiers into unrelated requests.

**Goal.** Remove the P0 cost drivers the audit proved: an unscoped activity join, missing substring indexes, an unindexed member-email lookup, repeated range scans in Reports/Analytics, JavaScript aggregation of long rollup windows, and an auth context that is rebuilt inside one request. No visible behaviour, URL, payload shape, or permission changes.

**Evidence of current behavior** (all verified against the working tree; file/line anchors are approximate where the file has moved):

| #   | Finding                                                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                | Bucket            |
| --- | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| E1  | The activity member/running-entry join never constrains `workspace_id`          | `src/lib/server/tracker/activity.server.ts` `getWorkspaceActivity` joins `time_entries` on `workspace_member_id` + `ended_at IS NULL`; every `time_entries` index in `src/db/schema.ts` is workspace-leading, and none is partial on open entries. The same file's comment in `schema.ts` records that this query is polled every 30 s per visible tab.                                 | Scans             |
| E2  | The only trigram index was dropped and never rebuilt                            | `drizzle/0004_purple_tyrannus.sql` creates `projects_name_trgm_idx` with `pg_trgm`; `drizzle/0005_mature_lila_cheney.sql` drops it. No later migration recreates a trigram index. Leading-wildcard `ilike(... '%x%')` appears across tracker, audit, MCP, and external-API modules.                                                                                                     | Scans             |
| E3  | Member lookup ORs onto an unindexed email column                                | `src/lib/server/workspace-access.server.ts` (`_fetchWorkspaceAccess`, and `_fetchWorkspaceAuthorization`) filters `user_id = ? OR (user_id IS NULL AND email = ?)`. The only relevant index is `workspace_members_workspace_id_email_unique(workspace_id, email)` in `src/db/schema.ts`; an email-only branch cannot use a workspace-leading index.                                     | Scans             |
| E4  | Reports issues seven range scans and re-aggregates in JavaScript                | `src/lib/server/tracker/reports.server.ts` `getReports` runs six parallel statements over the same `whereClause` plus a separate `projectsTouched` count, then walks every row from the first statement through `summarizeWorkIntervals`, a billable reduce, and a timezone day split. Per-member clipped totals and full-range billable amount already come from SQL in the same call. | Rows + scans      |
| E5  | Analytics has the same shape with eight scans                                   | `src/lib/server/tracker/analytics.server.ts` `getAnalytics` runs eight parallel statements and repeats the interval merge, billable reduce, and daily split over the first statement's rows.                                                                                                                                                                                            | Rows + scans      |
| E6  | Overview ships the union of every comparison window, then aggregates row-by-row | `src/lib/server/tracker/analytics-overview.server.ts` selects rollup rows spanning `getAnalyticsOverviewDateKeys` (`src/lib/server/tracker/analytics-overview.utils.ts`; the unit test pins the first key to `2025-01-01`), then runs `summarizeRange` once per window and once per trend day. `Math.max(...rollups.map(...))` spreads every row as an argument.                        | Rows              |
| E7  | `skipSubscriptionGate` defeats the request cache                                | `src/lib/server/subscriptions.server.ts` calls `requireWorkspaceAccess(undefined, { skipSubscriptionGate: true })`; `requireWorkspaceAccess` only memoises when `!skipCsrf && !skipSubscriptionGate`. The access fetch therefore repeats in a request that already resolved it.                                                                                                         | Round trips       |
| E8  | The access path loads employee and government-ID rows nobody reads              | `_fetchWorkspaceAccess` calls `fetchMembersWithRelations`, which left-joins `employee_profiles` and `employee_government_ids` for every membership. No consumer of `access.member.employeeProfile` exists; the only profile/gov-ID reader is `MemberDetailScreen`, fed by its own member-detail payload. `listUserWorkspaces` also uses this loader.                                    | Round trips + PII |

## Included scope

[REQ-1](#req-1) through [REQ-7](#req-7): the audit's P0 set. Each requirement is independently shippable and observable, and none changes a UI contract.

- Scope the activity poll to its workspace and give the open-entry predicate an index it can use.
- Restore working substring indexes for catalog/member/user search, and record a policy for `time_entries.description`.
- Make the member email lookup index-backed and reduce the access path to one joined query.
- Compute Reports and Analytics summaries in SQL over one pass instead of per-entry JavaScript.
- Compute Overview windows in SQL and remove the argument-spread maximum.
- Resolve the auth context once per request, independent of the subscription gate.
- Stop loading employee profiles and government IDs on the access path.

## Excluded scope

- **P1/P2 findings, deliberately deferred:** explicit column lists and cursor-reset-only `totalCount` in `src/lib/server/tracker/entries-list.server.ts`; rollup refresh collapse and the missing queue drainer (`src/lib/server/tracker/analytics-rollups.server.ts`); `db.batch` atomicity in `src/db.ts` and its caller `src/lib/server/mcp-connections.server.ts`; pool timeouts and serverless driver choice; catalog TTL caching.
- **Analytics plan B1/B3:** timezone day-keys with backfill, and the cron/on-demand rollup drain. Those are owned by `docs/analytics-enhancement-plan.md`.
- Any schema column, migration of existing data, payload shape, route, permission, or visible copy change.
- A plan-guard test suite. The audit lists it as P1; this spec captures `EXPLAIN` evidence per requirement but does not add a permanent assertion suite.

## User journeys, alternate paths, and recovery

These are request journeys; the user-visible journey is unchanged.

1. **SSR page load.** The root loader resolves workspace access, then the page's server function resolves it again and calls `getCurrentWorkspaceSubscription`. After [REQ-6](#req-6) the access query set runs once; the subscription gate still runs for mutating methods. The screen renders the same data.
2. **Activity poll.** A visible Team Activity tab polls every 30 s. After [REQ-1](#req-1) the running-entry join is workspace-scoped and index-backed; members with no active timer still appear with empty entry fields.
3. **Reports/Analytics range query.** A manager picks a date range. After [REQ-4](#req-4) the same cards, daily chart, and member breakdown render from SQL aggregates; a range with overlapping or overnight entries produces the same totals as today.
4. **Overview.** A manager opens Overview for a workspace with a long history. After [REQ-5](#req-5) only aggregated windows cross the wire; the last-updated timestamp is SQL `max`.
5. **Invitation activation.** A verified user with `user_id IS NULL` matches by email, receives the member row on first access, and is bound to the account. [REQ-3](#req-3) must keep this path indexed and must not turn it into a permission bypass.
6. **Member management.** Listing members and opening a member detail still shows employment data and government IDs; only the shared access path stops carrying them ([REQ-7](#req-7)).
7. **Failure and recovery.**
   - _A new plan regression_ (query still seq-scans): the requirement's `EXPLAIN` acceptance fails, so the change does not ship; no fallback path is needed.
   - _Index creation on a large table_: if `CREATE INDEX` blocks writes, run the statement `CONCURRENTLY` outside the migration transaction; the migration text remains the artifact of record.
   - _Pending migrations are not applied_: see [Q5](#rated-questions). Applying the migration set first is a precondition, and a failed migration leaves the previous revision intact.
   - _Driver difference_: `src/db.ts` may run on Neon HTTP or a `pg` pool. The SQL must use only constructs both accept; a construct that only Neon accepts is a defect.

## Requirements and acceptance

### [REQ-1] The activity poll is workspace-scoped

`getWorkspaceActivity` must constrain the running-entry join with `time_entries.workspace_id = <workspace>` (matching the already-scoped geo query), and the open-entry predicate must be served by an index. Prefer adding the missing predicate first and verifying the plan; add a partial index on open entries only if the plan still scans.

**Acceptance.**

- `EXPLAIN (ANALYZE, BUFFERS)` on a seeded multi-workspace database shows access to `time_entries` via a workspace-scoped index for the running-entry join, with no sequential scan of `time_entries`.
- An active timer in workspace A is returned only for A; a member with no timer still appears with null entry fields.
- The geo-origin query is unchanged and still workspace-scoped.
- `pnpm test` passes for the activity/tracker tests.

### [REQ-2] Substring search has working indexes, and the description policy is recorded

Create GIN trigram indexes for the leading-wildcard columns actually searched: catalog names (`projects`, `clients`, `tags`, `departments`, `cohorts`, `project_tasks`), member/user identity (`workspace_members.email`, `users.name`, `users.email`), and audit actor email. Every index is declared in `src/db/schema.ts` and generated by `pnpm db:generate`, using `IF NOT EXISTS` so reruns are safe.

`time_entries.description` follows the answer to [Q2](#rated-questions), and the chosen policy is written next to the index declarations.

**Acceptance.**

- `pg_indexes` (or a migration-text assertion if the test database cannot load `pg_trgm`) lists one GIN index per searched column; the declarations exist in `src/db/schema.ts`.
- `EXPLAIN` for `ILIKE '%term%'` on each catalog identity column selects a bitmap index scan rather than a sequential scan on a seeded table.
- The description policy is a named decision with its tradeoff, not silence.
- `pnpm db:generate` produces a migration that applies cleanly to a fresh database and is safe to re-run.

### [REQ-3] The member lookup is index-backed and the access path is one joined query

Replace the `OR` lookup with a user-id lookup first and an indexed verified-email fallback (or keep the OR only if the planner demonstrably uses the new index). Add the index that serves the email branch. Keep the access path to a single joined fetch for the normal, already-linked member.

**Acceptance.**

- `EXPLAIN` for the email branch shows an index scan on the email index, not a sequential scan.
- Tests for invitation activation cover: verified email + `user_id IS NULL` activates and binds the account; a verified email matching an already-linked member is rejected; an unverified email never matches by email.
- The normal member path performs one membership query plus its relations, not one query per relation added by this change.
- No CSRF or subscription-gate regression: mutating requests still run the gate.

### [REQ-4] Reports and Analytics aggregate in SQL

`getReports` and `getAnalytics` must stop shipping one row per entry in range for totals that SQL can compute. At minimum:

- Total and billable seconds use SQL aggregates already present in the same call (the per-member clipped sums and the full-range billable amount).
- Daily totals are a SQL `GROUP BY` in the workspace timezone, not a JavaScript split over every row.
- Raw rows are selected only for the paginated table and the top-task/list queries.
- Where overlap-merged tracked time is required (`totalSeconds`, `actualSeconds`, `overlapSeconds`), use a SQL interval union or the smallest possible raw projection, per [Q3](#rated-questions).

**Acceptance.**

- A fixture with overlapping entries inside one member's day, entries from two members, and an overnight entry crossing a timezone boundary returns the same `summary`, `dailyTotals`, `memberBreakdown`, `billableSplit`, and `heatmap` values as the current implementation (numbers compared exactly, order compared where the contract is ordered).
- The response object shape and field names are unchanged.
- The number of statements per call does not increase, and the rows returned by summary statements are bounded by members × days, not entries.
- `pnpm test` and `pnpm typecheck` pass.

### [REQ-5] Overview aggregates in SQL

`getAnalyticsOverview` must compute each window, comparison, and daily trend with SQL aggregates over `analytics_daily_member_metrics`, and read the latest timestamp with SQL `max(updated_at)`. Remove `Math.max(...rows.map(...))`.

**Acceptance.**

- For a seeded rollup table spanning the full window union, the returned `summary`, `comparisons`, and `dailyTrend` equal the current values.
- The largest result set crossing the wire is bounded by date keys (or date × member if the design keeps that grain deliberately), not by the full window union.
- A test with a large rollup set (enough to exceed the JavaScript argument limit) does not throw.
- The scope/notice/personal-vs-department behaviour is unchanged.
- `pnpm test` passes.

### [REQ-6] One auth context per request

The request-scoped memo must key on the request only. `skipSubscriptionGate` becomes a field or a separate gate step rather than a cache buster, so `getCurrentWorkspaceSubscription` reuses an access promise already resolved in the same request.

**Acceptance.**

- An instrumented test that calls `requireWorkspaceAccess()` then `getCurrentWorkspaceSubscription()` observes one access fetch (one membership query set) for the request.
- A mutating request still runs the subscription gate exactly once; a GET/HEAD does not run it, matching today.
- CSRF enforcement is unchanged: an untrusted origin still fails even when the access promise is cached.
- No route renders different workspace/member data than before.

### [REQ-7] The access path carries no employment or government data

`fetchMembersWithRelations` gains a lean mode for the access path that loads workspace, role, department, and cohorts only. Employment profiles and government IDs are loaded only where a consumer needs them (member listing/detail and `listUserWorkspaces`, if it needs them).

**Acceptance.**

- The statements issued by `_fetchWorkspaceAccess` no longer read `employee_profiles` or `employee_government_ids`; a test or query counter proves it.
- `MemberDetailScreen` still receives `employeeProfile` and `governmentIds` through its existing payload; the member-detail flow is unchanged.
- A repo search shows no access consumer reading `member.employeeProfile`; if the search finds one, that consumer gets an explicit on-demand read.
- Access-dependent tests (workspace guard, permission levels, invitation) pass.

## Constraints, assumptions, and dependencies

- **Transport.** The database may be Neon over HTTP or a `pg` pool (`src/db.ts`). SQL used by [REQ-4](#req-4) and [REQ-5](#req-5) must work on both. Neon HTTP sends one statement per round trip; `db.batch` on `pg` is a sequential loop and is not atomic.
- **Migration state is unknown.** `drizzle/0018_time_entries_analytics_indexes.sql` is recorded in `drizzle/meta/_journal.json`, and migrations continue through `0032`. `docs/analytics-enhancement-plan.md` says 0018 was not applied; the applied set in `drizzle.__drizzle_migrations` has not been inspected. Confirm before generating or applying ([Q5](#rated-questions)).
- **Index build time.** New GIN indexes on large tables can block writes. Plan `CONCURRENTLY` for the biggest tables; the migration file stays the source of truth.
- **Test database capability.** `@electric-sql/pglite` is a dev dependency. `pg_trgm` availability in the test harness is unverified; if unavailable, the index acceptance falls back to migration-text and `schema.ts` assertions plus a recorded manual `EXPLAIN`.
- **Semantics that must survive.** `totalSeconds` is overlap-merged, not the sum of durations; `dailyTotals` is timezone-aware; `billableAmount` uses the effective-rate cascade. A SQL rewrite that changes any of these is a correctness regression, not a speed-up.
- **No design surface.** This change adds no UI, component, or visual state, so no `DESIGN.md` section is required before workflow.
- **Tooling gap.** Graphify is not installed and its install previously failed on this Windows host (MSVC Build Tools); `gh` is absent. Recall used targeted source search, and no GitHub issue exists for this work item.
- **Dependency.** The change is internal; it should be reviewable and revertible per requirement. Do not mix it with the analytics-plan schema work.

## Rated questions

| ID  | Question                                                       | Impact | Blocks approval | Consequence if wrong                                                                                                                                | Recommended answer                                                                                                                                                   |
| --- | -------------------------------------------------------------- | ------ | --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | Is this work item P0 only, or does it absorb P1?               | 4      | Yes             | A larger diff mixes query rewrites with write-path and driver changes; review and rollback become harder                                            | **P0 only** ([REQ-1](#req-1)–[REQ-7](#req-7)); P1/P2 become the next work item                                                                                       |
| Q2  | What is the `time_entries.description` search policy?          | 4      | Yes             | A GIN index on the largest, most-written table adds write amplification and undercuts the perf goal; dropping search changes UX                     | **No trigram on `time_entries.description`.** It is already bounded by workspace + date range; add trigram to catalogs/members/users only. Revisit with p95 evidence |
| Q3  | How is overlap-merged tracked time computed?                   | 3      | No              | A plain `SUM(duration_seconds)` overcounts overlapping entries and changes reported totals                                                          | Try a SQL interval union (`range_agg`/window), prove equality on overlapping fixtures; otherwise keep the four-column raw projection only for the merge              |
| Q4  | May the access path drop employee profiles and government IDs? | 4      | No              | If another consumer relies on `access.member.employeeProfile`, member screens break; if it is truly unused, keeping it leaks PII into every request | **Remove from the access path.** No access consumer was found; load on demand where needed                                                                           |
| Q5  | Apply pending migrations first, and use `CONCURRENTLY`?        | 3      | No              | Generating against an unapplied 0018–0032 set can produce a migration that conflicts or fails; a blocking index build can stall the app             | Verify `drizzle.__drizzle_migrations`, apply pending migrations, then build large GIN indexes `CONCURRENTLY` outside the transaction                                 |
| Q6  | Keep the `OR` lookup or split it?                              | 2      | No              | The planner may still choose a sequential scan on the email branch                                                                                  | Split: user-id lookup first, indexed email fallback only when no row matches                                                                                         |

## Evidence versus assumptions

- **Verified:** E1–E8 above, each read from the working tree at the cited file; the dropped trigram index in the migration history; the `(workspace_id, email)` index shape; the `skipSubscriptionGate` cache condition; the employee/government-ID join on the access path; the absence of an `access.member.employeeProfile` consumer; the `db.batch` non-atomic loop; the missing rollup drainer; the migration journal entries.
- **Verified but corrected from the intake:** the SQL per-member and billable-amount aggregates in Reports do **not** reproduce overlap-merged `totalSeconds`/`actualSeconds`, so "sum the rows you already computed" is only true for billable amount and clipped per-member seconds. The spec treats the merge as its own decision ([Q3](#rated-questions)).
- **Inferred, not verified:** that the auth chain is rebuilt three times per SSR load (the mechanism is verified; the count is not); that the activity join produces a full-table scan rather than a bad index choice on the current data; that each individual `ILIKE` site is hot enough to matter. These are measured during implementation, and each requirement's `EXPLAIN` acceptance is the gate.
- **Unverified in this stage:** no database was queried, no migration was applied, no test or `EXPLAIN` was run. All acceptance checks are for execute and QA.
