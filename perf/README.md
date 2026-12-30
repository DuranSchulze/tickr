# Automated Performance Testing

This directory contains the automated performance gate for the Tickr client bundle.
It exists so a bundle regression fails a pull request instead of reaching production
unnoticed.

## What runs, and when

| Command            | What it does                                                      | Needs a build? | Needs a DB? |
| ------------------ | ----------------------------------------------------------------- | -------------- | ----------- |
| `pnpm test`        | Runs `perf/bundle-budget.test.ts` — the static import guard       | No             | No          |
| `pnpm perf:bundle` | Measures `.output/public` against the budgets and prints a report | Yes            | No          |
| `pnpm perf:ci`     | `pnpm build && pnpm perf:bundle` — the full CI gate               | Builds it      | No          |

CI runs both. `.github/workflows/check.yml` executes the unit tests (including the
static guard) in the `check` job and `pnpm perf:ci` in the `performance` job, so a
budget failure is reported as its own failed check rather than hidden inside the
correctness job. The build needs no secrets, so the job stays credential-free — it
does not touch the production database.

## The two mechanisms

**1. Static import guard** — `bundle-budget.test.ts`

A dynamic `import()` keeps a library in its own lazy chunk. A static `import` drags
it into whatever chunk first references it. The guard walks `src/`, finds every file
that statically imports one of the heavy modules listed in
`bundle-budget.config.json`, and fails unless that file is explicitly allow-listed.

This is the fast guard: it runs in milliseconds as part of the normal test suite, so
a developer learns about the regression before pushing.

**2. Real asset measurement** — `bundle-budget.mjs`

This reads the assets `vite build` actually emitted and compares them to the budgets.
It uses the generated TanStack Start manifest (`.output/server/*tanstack-start-manifest*`)
to know which chunks each route preloads, which is what makes route-level budgets
meaningful. Initial load is the `__root__` preload set — the bytes every page view pays.

## Measured baseline

Measured at commit `2f673ed` on a clean `vite build` (gzipped, level 9). The build is
deterministic: a clean rebuild reproduces identical hashes and identical byte counts.

| Measurement                      | Baseline  | Budget  |
| -------------------------------- | --------- | ------- |
| Initial load (every page)        | 219.0 KB  | 250 KB  |
| Total emitted JS + CSS           | 1734.7 KB | 1950 KB |
| Largest single chunk (`exceljs`) | 248.3 KB  | 400 KB  |
| `/app/workspace/locations` route | 270.5 KB  | 300 KB  |
| `/auth/` route                   | 145.4 KB  | 165 KB  |
| `/app/time-tracker/` route       | 154.8 KB¹ | 170 KB  |
| maplibre-gl chunk                | 244.9 KB  | 270 KB  |
| exceljs chunk                    | 248.3 KB  | 275 KB  |
| jspdf chunk                      | 125.5 KB  | 140 KB  |
| three.js chunk                   | 115.2 KB  | 130 KB  |
| recharts chunk                   | 102.4 KB  | 115 KB  |

There are 257 emitted JS/CSS assets across 38 routes.

¹ Re-measured on 2026-11-27 for offline mode (`.harness/offline-mode`, REQ-1): the
route was already at 149.9 KB against 150 KB on `staging` (`7d57ed1`), and the
encrypted offline queue store (`offline-db.ts`, `offline-store.ts`,
`offline-queue.ts`, `connectivity.ts`) adds 4.9 KB. It must load with the tracker so
offline saves stay synchronous with the optimistic UI; the sync coordinator, pill
drawer and replay engine are lazy-loaded and do not count here. Budget raised to 170 KB.

## What the baseline already tells us

Two findings worth acting on, both visible in the numbers above:

- **`/auth/` (the sign-in page) ships 145 KB, of which ~115 KB is three.js.** It is a
  decorative background (`src/components/marketing/ColorBends.tsx`, statically imported
  at `src/routes/auth/index.tsx`). Loading a 3D renderer to sign in is the single
  clearest remaining win in this bundle.
- **`/app/workspace/locations` is the heaviest route at 270 KB** because it pulls
  maplibre-gl. This is correct today — the map is genuinely used there, and the initial
  load does _not_ include maplibre (an earlier claim that maplibre was eager in the
  authenticated shell was wrong; the build graph disproves it).

## Changing a budget

Budgets are set roughly 8-15% above the measured baseline: ordinary growth passes, a
heavy library leaking into new code fails. When a limit genuinely needs to move:

1. Raise it in `bundle-budget.config.json` in the same PR that changes the bundle.
2. Explain why in the PR description.
3. Record the new measured number in the table above.

Never raise a budget to silence a regression you have not understood. A budget that no
longer reflects a deliberate decision protects nothing.

## Deliberately out of scope

This gate covers **build output size**, which is deterministic, needs no server or
database, and catches the most common performance regression. It does not measure:

- **runtime latency** — API response times, database query cost;
- **real user metrics** — LCP, CLS, interactivity;
- **load behaviour** — throughput and p95 under concurrency.

Those are real gaps. API latency and load testing in particular would need a live
database and seeded fixtures, and `package.json`'s `db:seed` currently points at
`src/db/seed.ts`, which does not exist. Adding them is a separate, larger piece of work.

## Public API response times

`pnpm perf:api` times every `/api/v1` data endpoint through its real handler and
API-key authentication. It takes one to two minutes, needs no build, database, or
secrets, and is not part of `pnpm test` or CI. It never connects to a real database:
it runs the migrations in an in-memory Postgres (PGlite) with 100,000 time entries,
5,000 tasks, 1,000 projects, and 200 members in one workspace.

Use it to compare requests, or the same request before and after a change. It does not
predict production latency: there is no network, and PGlite differs from a Postgres
server. **Round trips** matters most for production, because each one adds a full
network wait to the database. Run it on its own; other work on the machine skews it.

### Baseline (2026-12-30, before any TIM-27 API changes)

Medians of 20 requests, from the second of two runs.

| Request                                 | Median ms | Round trips | Why                                    |
| --------------------------------------- | --------: | ----------: | -------------------------------------- |
| Members, clients, projects, tasks, tags |   4 to 10 |      3 to 4 |                                        |
| Time entries, one member and month      |       9.0 |           4 |                                        |
| Time entries, first page                |      32.6 |           4 | Mostly the exact count                 |
| Time entries, page 1,000                |     174.8 |           4 | Reads and discards 49,950 rows         |
| Time entries, last page                 |     358.0 |           4 | Reads and discards 99,950 rows         |
| Time entries, search with no match      |     223.5 |           3 | Row and count queries scan every entry |
| Time entries, sorted by duration        |     185.8 |           4 | Full scan and sort                     |
| Time entries, sorted by created date    |     185.2 |           4 | Full scan and sort                     |

An API-key request spends its first two round trips on authentication: reading the
key, then saving when it was last used.

### After cursor paging and fewer key writes (2026-12-30)

| Request                              | Before ms | After ms | Round trips |
| ------------------------------------ | --------: | -------: | ----------: |
| Page 1,000, read with `cursor`       |     174.8 |     30.6 |      4 to 3 |
| Last page, read with `cursor`        |     358.0 |     32.9 |      4 to 3 |
| Page 1,000 by created date, `cursor` |         - |     94.3 |           3 |
| Last page, read with `page`          |     358.0 |    358.9 |      4 to 3 |

Most API-key requests now make one round trip fewer, because the last-used time is
saved at most once a minute per key. Most of the remaining cursor time is the exact
count. Requests that use `page` take the same time as before.

Set `API_PERF_ONLY` to a regular expression to measure matching requests only, for
example `API_PERF_ONLY=cursor`. Compare before and after runs back to back: timings on
the same machine have varied by more than 50% when it was busy.
