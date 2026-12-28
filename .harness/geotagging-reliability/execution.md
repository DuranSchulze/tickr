# Geotagging reliability — execution

- Date: 2026-12-04
- Target revision: HEAD `14696c2` plus uncommitted working tree
- Approved spec: `.harness/geotagging-reliability/context-spec.md` (SHA-256 `8f0c847c…`)
- Approved workflow: `.harness/geotagging-reliability/workflow.md` (SHA-256 `2f611e4a…`)
- Environment: Windows; Node 26.13.1; pnpm 10.10.0; Vite 8.0.8; PostgreSQL (Neon) with 33 migrations applied (latest `0031_user_known_ips`); Chromium via Playwright 1.60.0.

## Change under test

The working tree changes 8 files implementing prefetch reuse and a header badge:

- `src/lib/time-tracker/device-location.ts` — memoized recent fix; `getRecentDeviceLocation`, `clearRecentDeviceLocation`, `resolveEntryDeviceLocation`.
- `src/components/time-tracker/dashboard/hooks/useTrackerMutations.ts` — start timer and manual entry use `resolveEntryDeviceLocation`.
- `src/hooks/useMyLocation.ts` — `refresh` forces a fresh device fix; exposes `isFetching` union.
- `src/components/time-tracker/LocationBadge.tsx` — Refresh uses `refresh`.
- `src/components/time-tracker/dashboard/DashboardHeader.tsx` — optional `locationSlot`.
- `src/components/time-tracker/dashboard/TimeTrackerDashboard.tsx` — passes `<LocationBadge />`.
- `src/lib/time-tracker/device-location.test.ts`, `src/components/time-tracker/__tests__/LocationBadge.test.tsx` — updated/added tests.

## Validation

| Check                | Command                                                                                                                                                                                           | Result                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Targeted unit tests  | `pnpm exec vitest run src/lib/time-tracker/device-location.test.ts src/components/time-tracker/__tests__/LocationBadge.test.tsx src/components/time-tracker/dashboard/timer-consistency.test.tsx` | Pass — 15/15                                                                                    |
| Typecheck            | `pnpm typecheck`                                                                                                                                                                                  | Pass                                                                                            |
| Lint (changed files) | `pnpm exec eslint <8 files> --max-warnings 0`                                                                                                                                                     | Pass                                                                                            |
| Broader run          | `pnpm exec vitest run src/lib/time-tracker src/components/time-tracker`                                                                                                                           | 61 files pass; 8 pre-existing offline/queue files fail on `localStorage` (jsdom env), unrelated |
| Migrations           | `drizzle-kit migrate` with `DIRECT_URL=DATABASE_URL`                                                                                                                                              | Pass — 33 applied, additive only, no data removed                                               |
| Dev boot             | `pnpm dev`                                                                                                                                                                                        | Pass — Vite ready on :3000                                                                      |

## End-to-end smoke (Playwright, ordinary entry points)

Signed in through `/api/auth/sign-in/email` and loaded `/app/time-tracker`.

| Scenario                                        | Result | Evidence                                                                                                                                                                                                            |
| ----------------------------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                                         | Pass   | HTTP 200, session cookie set                                                                                                                                                                                        |
| Tracker loads                                   | Pass   | `h1` "Time tracker"                                                                                                                                                                                                 |
| Header location badge                           | Pass   | button aria-label "View approximate location details: Carlos P. Garcia Avenue, Ususan, Taguig"                                                                                                                      |
| Device fix with geolocation granted             | Pass   | `getMyLocation` payload `source=device`, IP `120.89.35.74`, location `Carlos P. Garcia Avenue, Ususan, Taguig`, `latitude=14.5409`, `longitude=121.0518`, `accuracyMeters=22` — matches the mocked position exactly |
| Passive network fallback with permission denied | Pass   | payload `source=network`, label `Pandi, Central Luzon, PH`, IP captured                                                                                                                                             |
| Console errors                                  | Pass   | none                                                                                                                                                                                                                |

## Limits

- The Radix popover did not open under headless pointer/keyboard automation; its exact labels/accuracy/IP were confirmed from the `getMyLocation` payload, not visually.
- Entry creation/stop was **not** exercised end-to-end; the prefetch-reuse path is covered only by unit tests.
- Observation timestamps (REQ-1), offline reconciliation (REQ-2), cross-role/workspace boundaries (REQ-4), and managed Android (REQ-5) were not run.
- No GitHub issue was filed (`gh` unavailable; no `Fail` result).

## Quick-win follow-ups (2026-12-04)

- **Label alignment (REQ-3):** `LocationBadge` now says "Device estimate" / "Network estimate · resolved from your network" / "Unavailable", with aria-label "View location details: …". `EntryOriginSection` uses "(device estimate, ±N m)" / "(network estimate)" / "Unavailable"; `EntryLocationMap` shows "Device estimate ±N m"; `TimerPanel` status reads "Device estimate attached" / "Network estimate attached" / "Unavailable".
- **Policy gating (REQ-4):** `LocationBadge` takes `enabled`; `useMyLocation(enabled)` sets React Query `enabled`. The dashboard passes `state.workspace.locationTrackingEnabled`; the location history screen passes `data.locationTrackingEnabled !== false` (additive optional field on `LocationHistoryPayload`). Disabled renders nothing and stops polling.
- **Sign-out cache clear:** `completePendingSignOut()` and the auth page's `handleSignOut()` call `clearRecentDeviceLocation()` so a shared tab cannot reuse the prior member's fix.
- **Validation:** `pnpm typecheck` pass; ESLint on all changed files pass; `vitest run` over the dashboard, LocationHistory, `__tests__`, device-location, and refresh-entry-location suites → 61/61 across 16 files.
- **Entry-creation E2E: Blocked.** The only account has a real open timer ("(Trackly) Fixing offline feature", started 2026-12-04T01:12Z) and the workspace holds real data. The precheck aborted before creating anything. Reuse of the cached fix remains covered by `device-location.test.ts` (`resolveEntryDeviceLocation` reuses a fresh fix without a second geolocation call).
