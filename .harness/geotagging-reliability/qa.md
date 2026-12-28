# Geotagging reliability — QA report

**Status: Partial — verification incomplete.** On 2026-12-04 I exercised sign-in, the tracker, the header location badge, and device/network location capture through the app's ordinary entry points. Entry creation/stop reuse, offline reconciliation, cross-role boundaries, observation timestamps, and managed Android remain unverified.

- Date: 2026-12-04
- Work item: `.harness/geotagging-reliability`
- Target revision: HEAD `14696c2` plus an uncommitted working tree (8 files)
- Baseline: spec `8f0c847c…`, workflow `2f611e4a…`, design record `fc8b8ad1…`
- Environment: Windows; Node 26.13.1; pnpm 10.10.0; Vite 8.0.8; Neon Postgres with 33 migrations applied (latest `0031_user_known_ips`); Chromium via Playwright 1.60.0.
- Knowledge graph: `graphify: missing` (tree-sitter needs Microsoft Visual C++ 14.0+ Build Tools). `gh` is not installed, so no GitHub issue was filed.

## Verified (ordinary entry points)

Signed in through `/api/auth/sign-in/email` and loaded `/app/time-tracker`; the location badge was read from the rendered header, and the `getMyLocation` payload was captured.

| Scenario                                        | Result  | Evidence                                                                                                                                                                            |
| ----------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-in                                         | Pass    | HTTP 200, session cookie set                                                                                                                                                        |
| Tracker loads                                   | Pass    | `h1` "Time tracker"                                                                                                                                                                 |
| Header location badge renders                   | Pass    | aria-label "View approximate location details: Carlos P. Garcia Avenue, Ususan, Taguig"                                                                                             |
| Device fix with geolocation granted             | Pass    | `source=device`, IP `120.89.35.74`, location "Carlos P. Garcia Avenue, Ususan, Taguig", `latitude=14.5409`, `longitude=121.0518`, `accuracyMeters=22` — matches the mocked position |
| Passive network fallback with permission denied | Pass    | `source=network`, label "Pandi, Central Luzon, PH", IP captured                                                                                                                     |
| Console errors                                  | Pass    | none                                                                                                                                                                                |
| Popover content (labels, accuracy, IP)          | Blocked | Radix popover did not open under headless pointer/keyboard automation; the data was confirmed from the payload, not visually                                                        |
| Entry creation / stop reuse                     | Blocked | Not exercised end-to-end; covered by unit tests only                                                                                                                                |

## Per-requirement status

| Requirement                                           | Status  | Notes                                                                                                                                                                                                   |
| ----------------------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| REQ-1 Preserve the original observation               | Blocked | No observation-timestamp or refresh-observation journeys were run. The working tree does not add them.                                                                                                  |
| REQ-2 Save time and reconcile independently           | Blocked | Offline order-inversion, force-stop, and duplicate checks were not run.                                                                                                                                 |
| REQ-3 Describe location confidence accurately         | Partial | Labels aligned to Device estimate / Network estimate / Unavailable in `LocationBadge`, `EntryOriginSection`, `EntryLocationMap`, and `TimerPanel`; unit tests pass. Popover copy not visually verified. |
| REQ-4 Respect capture policy and workspace boundaries | Partial | Badge/poll now gated on workspace tracking; sign-out clears the cached fix. Passive no-prompt path observed. Policy-off and cross-workspace/account-switch journeys not run.                            |
| REQ-5 Verify browser and managed Android              | Blocked | Browser smoke done; no managed Android device.                                                                                                                                                          |

## Supporting unit evidence (not a substitute)

- Targeted Vitest: `device-location.test.ts`, `LocationBadge.test.tsx`, `timer-consistency.test.tsx` → 15/15 pass.
- `pnpm typecheck` passes; ESLint on the 8 changed files passes.
- Broader `src/lib/time-tracker` + `src/components/time-tracker` run passes except the pre-existing offline/queue suites failing on `localStorage` (jsdom environment), unrelated.

## Limits

- The popover could not be opened in headless automation; its visible labels were not confirmed on screen.
- Entry creation/stop (the prefetch-reuse path) was not driven end-to-end.
- No managed Android device; the WebView matrix is unrun.
- No `Fail` result was observed, so no issue was filed; `gh` is unavailable in any case.

## Unblock / next

1. Add a seeded project/timer flow (or a test fixture) so entry creation and stop can be driven, then verify the reused fix is stored on the entry row.
2. Verify the popover copy and the badge/map/history label consistency in a real browser.
3. Run the policy-off and cross-workspace/account-switch scenarios with a second account.
4. Run the Android WebView matrix on a managed device.

## Quick-win follow-ups (2026-12-04)

- Labels aligned across badge, entry origin, entry map, and timer status (REQ-3).
- Badge and polling gated on workspace `locationTrackingEnabled`; disabled renders nothing (REQ-4).
- `clearRecentDeviceLocation()` now runs on sign-out (shared-device cache).
- **Entry-creation E2E: Blocked.** The only account has a real open timer and the workspace holds real data, so the precheck aborted instead of creating a timer or manual entry. The reuse path is covered by the `resolveEntryDeviceLocation` unit test.
- Validation after the follow-ups: `pnpm typecheck`, ESLint, and 61/61 tests across 16 files pass.
