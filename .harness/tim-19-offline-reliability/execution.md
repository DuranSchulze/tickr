# TIM-19 execution

2026-12-03 · Windows · `staging` at `a444544` plus the TIM-19 working-tree changes.

## Approved inputs

- [Specification](context-spec.md) SHA-256 `17576fb26df5180b1124f6de3f60f67c667713b07eb9634f178c34c2b475da69`
- [Workflow](workflow.md) SHA-256 `3b291416876f8f3278c90923482547f7dd1388b12006a9520fc4850bdc85ac09`
- [Bound design](../../DESIGN.md#offline-time-tracking-reliability-tim-19) SHA-256 `f135d42fea8b72422dc31dd06934189243d0562f4828247aa47a1a8f0c2fb5e2`

All three hashes matched the recorded [approvals](approvals.md) before execution.

## Implementation

- REQ-1–REQ-9. Extended [the Chromium runner](../../e2e/offline.e2e.ts) with synthetic fixtures, offline writes and reload, reconnect on the timesheet, a lost acknowledgement after commit, review/retry/discard, offline write failure and recovery, online capture, sign-out and second-account checks, snapshot gates, and a service-worker update held behind replay.
- REQ-3, REQ-5. Mounted `SyncStatusPill` in the live `AppShell` mobile header and `AppSidebar`. Chromium reproduced the missing indicator on the baseline. The only prior mount was the inactive `Navbar`. Bundled `SyncIssuesDrawer` with the pill so it opens offline before its first online use. The drawer shows a held stop with its rejected start.
- REQ-6. The service worker bypasses HTTP cache for authenticated app navigations and serves the neutral shell as its offline fallback. Bumped the cache version to `trackly-v3`. `ServiceWorkerRegistrar` queues activation behind the replay lock instead of proceeding after 30 seconds.
- REQ-7. Analytics shows the existing connection-required state when opened offline. The timesheet can persist an explicit self selection and use it for offline reads. It checks the snapshot owner and workspace before returning a cached view. The default team view for the synthetic owner requires a selection and produces no own row to persist.
- REQ-8. Retain the pending sign-out marker when server sign-out returns an error. Offline bootstrap honors the marker even if a local snapshot remains. The wipe removes member storage and keeps the verified public shell available to render the sign-in gate.
- REQ-2, REQ-9. The PostgreSQL index test now inserts two synthetic rows without mutation IDs inside its rolled-back transaction. The old check depended on unrelated rows already existing.

## Environment and Android blocker

Used Node 22.17.0, pnpm 10.10.0, and Playwright Chromium 148.0.7778.96 on Windows. Migrated a temporary PostgreSQL 17 instance bound to `127.0.0.1:55439` and used only synthetic accounts. Set the local database and auth configuration in the server process environment. The production build was served on loopback and its health endpoint returned `status: ok`.

C14 is Blocked. The Android emulator and `adb` were unavailable. Independently, `mobile/scripts/boot-fixture-server.mjs` imports the absent `src/lib/time-tracker/__tests__/offline-bootstrap-fixtures.ts`. Android prime and offline relaunch were not run.

## Verification

- C1. Pass. `pnpm install --frozen-lockfile`, `pnpm exec drizzle-kit migrate` against the local database, `pnpm check-all`, and `pnpm build` completed. Vitest reported 789 passed and 10 skipped in the default run. The separate PostgreSQL run enabled two of the database-gated tests.
- C2–C3. Pass. The focused run included eight files and 59 tests, including nine mocked deduplication tests and two real PostgreSQL index tests. The historical 51 used a different file selection. The expected injected IndexedDB quota warning appeared in the migration regression test.
- C15. `pnpm test:e2e` passed **27/27** assertions against the production build on port 3109. Android remains blocked as recorded above.
- `pnpm perf:bundle` passed all budgets, including 154.7 KB gzipped for the tracker route against 170 KB. The browser runner also passed standalone TypeScript and ESLint checks.

| Requirements | Checks   | Expected and observed                                                                                                                                                                                                                                                                                          |
| ------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-1        | C4, C5   | The offline timer and manual entry produced three queued actions. Their times and identifiers matched in Sync Details before and after reload. An injected queue write failure preserved a manual draft and retry queued it after storage recovered.                                                           |
| REQ-2        | C6       | Exactly two rows were written. The manual entry ran from 07:00:00 to 08:00:00 UTC. The timer ran from 07:31:56.878 to 07:31:59.461 UTC. Dropping the already committed manual response forced two requests with the same mutation ID and one manual row.                                                       |
| REQ-3        | C7       | Archiving the synthetic project rejected the timer start. Its reason and held stop were visible together. One unrelated entry synced. Reopening the project and retrying produced a finished timer with the original mutation ID. The confirmed discard of a separate rejected entry produced no row.          |
| REQ-4        | C8       | A failed health probe left three actions queued and zero server mutations. Restoring reachability on the timesheet drained the queue without returning to the tracker.                                                                                                                                         |
| REQ-5        | C9       | The browser showed offline with pending work and later synced, and displayed exact review and pending counts. The status control at 360 px was at least 44 × 44 px and the DOM live region was polite. Screen-reader announcement cadence is unverified.                                                       |
| REQ-6        | C10      | Chromium opened the offline tracker in 412 ms without onboarding. The worker served a neutral shell, and Cache Storage contained no server-function responses. Missing and expired snapshots showed their respective sign-in states. The update waited while replay held the lock and activated after release. |
| REQ-7        | C11      | The seeded one-hour total rendered from the cached own timesheet. The timer replay kept the selected cached project, task, and tag. Analytics displayed “Online required.”                                                                                                                                     |
| REQ-8        | C12      | The warning showed one unsynced change and exported a JSON download. Confirming sign-out removed the database and offline storage keys. Offline reload showed the sign-in gate, and a second account opened its tracker without seeing or replaying the prior account's entry.                                 |
| REQ-9        | C13, C14 | Online timer and manual capture both finished without offline mutation IDs, and the initial online own-timesheet visit populated the cache. Android is Blocked for the environment and fixture reasons above.                                                                                                  |

The original Maki report did not include reproduction steps. The verified regressions are described above. Product changes are local to the working tree. The approved spec, workflow, and design bytes were preserved.
