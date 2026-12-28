# TIM-1 QA — logging-reward leaderboard

**Outcome: verification failed.** Every requirement except REQ-8 passed its end-to-end journeys. Four REQ-8 presentation and accessibility scenarios failed, and some checks remain incomplete (see [Limits](#limits)).

## Target and baseline

- Spec [`context-spec.md`](context-spec.md) `9592330…`, workflow [`workflow.md`](workflow.md) revision 2 `e27a7382…`, design [`DESIGN.md` § TIM-1](../../DESIGN.md#leaderboard-logging-reward-tim-1) `992f01ea…`. All hashes re-verified at the start of QA.
- Code: branch `staging`, HEAD `14696c2`, plus the uncommitted TIM-1 working tree described in [execution.md](execution.md). Another process kept editing the tree during QA (import moves into `src/lib/time-tracker/dates.ts`, formatting). So before relying on the execution evidence, it was re-run against the current tree: `pnpm typecheck` OK, `pnpm lint` OK, and 7 TIM-1 and regression test files (69 tests) passed.

## Environment

- **Isolated QA stack (no production data touched):**
  - PGlite 0.6.1 served over TCP by `@electric-sql/pglite-socket` 0.3.1, installed in a scratch folder (the project lockfile is unchanged), with `pg_trgm` loaded.
  - All 33 migrations, including `0032`, applied cleanly to a fresh database.
  - A separate `vite dev --port 3100` with `DATABASE_DRIVER=pg`, a local `DATABASE_URL`, `LEADERBOARD_REWARD_PILOT=true`, and `DAILY_REPORT_HOLIDAYS=2026-12-02`.
  - Email, payment, image and Google keys were blanked.
  - The user's dev server on port 3000 and the live Neon database were not used or touched.
- **Browser:** Playwright Chromium, timezone `Asia/Manila`, at 1280×900 and 360×740 (mobile, touch), plus a reduced-motion context. Date: 2026-12-04 (Fri). Pay period Dec 1 – 15.
- **Test data:**
  - Owner "Quinn Owner": signed up through `/api/auth/sign-up/email`, with the workspace created through the onboarding UI.
  - Seeded synthetic members Bea, Carl (7.5 h-capped full days) and Dina (50%) on Dec 1 and Dec 3.
  - The owner's leave on Dec 3, entered as a `DAY_LEAVE_DECLARED` audit event.
  - The rollup was built with the real `scripts/leaderboard-backfill.ts --apply` against the QA database.
- **Scripts:** in the scratch folder `qa/` (not part of the product). Screenshots are in [`qa-evidence/`](qa-evidence/).

## Scenario results

| ID  | Scenario                                                                                       | Requirement IDs            | Result             | Evidence                                                                                                                                                                                                                                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------- | -------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | Open the reward board from My Performance; title, Pilot label, period and formula copy         | REQ-1, REQ-9               | **Pass**           | Heading "Logging reward PILOT"; "Reward for consistent logging · pay period Dec 1 – 15 (in progress). Coverage (70) + on time (30)." ([s1](qa-evidence/s1-drawer-desktop.png))                                                                                                                                                                                                   |
| S1  | Coverage and on-time parts per row                                                             | REQ-2, REQ-3               | **Pass**           | Bea/Carl "Coverage 70/70 · On time 30/30"; Dina "Coverage 35/70 · On time 30/30" (3.75 h of 7.5 h)                                                                                                                                                                                                                                                                               |
| S1  | Provisional state, grade · badge, top-3 medals, progress values                                | REQ-4, REQ-8               | **Pass**           | "Provisional" on every row (1 closed day so far); "A · Platinum", "C · Silver"; 3 medal icons; `aria-valuenow` 100, 100, 65                                                                                                                                                                                                                                                      |
| S1  | Trigger accessible name                                                                        | REQ-8                      | **Pass**           | One button named "Open leaderboard"                                                                                                                                                                                                                                                                                                                                              |
| S1  | No productivity wording                                                                        | REQ-1                      | **Pass**           | Drawer text (collapsed and expanded) has no "performance", "productivity" or "worst"                                                                                                                                                                                                                                                                                             |
| S2  | Equal displayed scores share a rank                                                            | REQ-6                      | **Pass**           | Row names: "Rank 1, Bea Reyes, score 100…", "Rank 1, Carl Tan, score 100…", "Rank 3, Dina Lim, score 65…"                                                                                                                                                                                                                                                                        |
| S3  | Declared leave day excluded                                                                    | REQ-4, REQ-5               | **Pass**           | Explanation: "Dec 3 — not counted: leave" ([s3](qa-evidence/s3-explanation.png))                                                                                                                                                                                                                                                                                                 |
| S4  | Holiday excluded                                                                               | REQ-4                      | **Pass**           | "Dec 2 — not counted: holiday"                                                                                                                                                                                                                                                                                                                                                   |
| S5  | Write path: timer start → stop through the dashboard updates the rollup, and the owner appears | REQ-5, REQ-7               | **Pass**           | `leaderboard_member_daily` gained the owner's 2026-12-04 row (`timer_seconds` 3, `entry_count` 1); reopening the board shows "Quinn Owner" rank 4 with the "YOU" badge, score 0 (Dec 1 counted at 0 %, today still open) ([s5](qa-evidence/s5-owner-ranked.png)). The script's own text assertion failed only because the badge renders uppercase; confirmed from the screenshot |
| S6  | Flag off shows the current KPI board unchanged                                                 | REQ-9                      | **Pass**           | Server restarted with `LEADERBOARD_REWARD_PILOT=false`: heading "Workspace leaderboard", "top 10 by projected KPI", no coverage or explanation ([s6](qa-evidence/s6-flag-off-kpi.png))                                                                                                                                                                                           |
| S7  | Error, then retry recovers                                                                     | REQ-7                      | **Pass**           | Leaderboard request forced to 500 → "Could not load the leaderboard." with Try again → recovered rows ([s7](qa-evidence/s7-error.png))                                                                                                                                                                                                                                           |
| S8  | Skeleton while loading                                                                         | REQ-7, REQ-8               | **Pass**           | Delayed request shows `aria-busy` skeleton rows ([s8](qa-evidence/s8-skeleton.png))                                                                                                                                                                                                                                                                                              |
| S9  | Reopen paints the last standing immediately                                                    | REQ-7                      | **Pass**           | Reopen: 0 skeletons, 3 rows rendered at once                                                                                                                                                                                                                                                                                                                                     |
| S10 | 360 px: readable rows, no horizontal scroll                                                    | REQ-8                      | **Fail**           | No page scroll (`scrollWidth` 360), but the 270 px drawer truncates names ("Be…", "Ca…") and wraps "Coverage 70/70 · On time 30/30" into fragments ([s10](qa-evidence/s10-mobile-360.png)). Issue payload: [REQ-8 mobile-360](issue-REQ-8-mobile-360.md)                                                                                                                         |
| S10 | Targets ≥ 44 px                                                                                | REQ-8                      | **Fail** (trigger) | Close 44 px, disclosure 44 px (measured inside the drawer); trigger 36 px. Same issue payload                                                                                                                                                                                                                                                                                    |
| S11 | Keyboard focus moves into the drawer, is trapped, and is restored                              | REQ-8                      | **Fail**           | After Enter or click, focus stays on the trigger outside the dialog; Tab reaches "Share", "Overview", … behind the modal (`aria-hidden` but not inert). Drawer usage unchanged from HEAD, so likely pre-existing in the primitive. Issue payload: [REQ-8 focus-trap](issue-REQ-8-focus-trap.md)                                                                                  |
| S12 | Reduced motion removes the celebration and stagger; content visible                            | REQ-8                      | **Fail** (minor)   | Content ends visible (opacity 1) and the enter motion is shortened to 1e-05 s, but the 30 ms/row `animation-delay` with `fill-mode: both` still reveals rows one by one. Issue payload: [REQ-8 reduced-motion](issue-REQ-8-reduced-motion.md)                                                                                                                                    |
| S13 | Top-3 celebration plays once per period                                                        | REQ-8                      | **Fail**           | The `animate-pulse` class is applied, but the computed animation is `enter`, so the pulse never plays; the class also persists on reopen. Issue payload: [REQ-8 celebration](issue-REQ-8-celebration.md)                                                                                                                                                                         |
| S14 | Explanation copy: goal, deadline, grace, manual + timer, shared rank                           | REQ-1, REQ-3, REQ-5, REQ-6 | **Pass**           | All sentences present with the disclosure expanded                                                                                                                                                                                                                                                                                                                               |
| S15 | Repair cron through HTTP                                                                       | REQ-7                      | **Pass**           | `/api/cron/leaderboard-rollups`: no bearer → 401; bearer → 200 `{"processed":0,"failed":0}`                                                                                                                                                                                                                                                                                      |
| —   | Backfill builds local-day rows                                                                 | REQ-4, REQ-7               | **Pass**           | QA workspace: 6 rows, all on the correct Manila dates                                                                                                                                                                                                                                                                                                                            |

## Results by requirement

| Requirement | Result            | Basis                                                                                       |
| ----------- | ----------------- | ------------------------------------------------------------------------------------------- |
| REQ-1       | Pass              | S1, S14                                                                                     |
| REQ-2       | Pass              | S1 (coverage values), unit tests in [execution](execution.md#checks)                        |
| REQ-3       | Pass, with limits | S1, S14; overnight and late-sync deadlines verified by unit tests only                      |
| REQ-4       | Pass, with limits | S1, S3, S4, backfill; the non-provisional state cannot occur in today's period (see limits) |
| REQ-5       | Pass              | S3, S5                                                                                      |
| REQ-6       | Pass              | S2                                                                                          |
| REQ-7       | Pass, with limits | S5, S7, S8, S9, S15; cold latency unmeasured in a representative environment                |
| REQ-8       | **Fail**          | S10, S11, S12, S13                                                                          |
| REQ-9       | Pass              | S1 (Pilot label), S6; replay recorded in [replay.md](replay.md)                             |

## Issues

`gh` is not installed and GitHub issues are unavailable, so `harness-issue.sh create` wrote payloads (exit 3) instead of filing:

| Key                    | Payload                                                        | Marker                                      |
| ---------------------- | -------------------------------------------------------------- | ------------------------------------------- |
| REQ-8 celebration      | [issue-REQ-8-celebration.md](issue-REQ-8-celebration.md)       | `qa/tim-1-leaderboard/REQ-8-celebration`    |
| REQ-8 focus trap       | [issue-REQ-8-focus-trap.md](issue-REQ-8-focus-trap.md)         | `qa/tim-1-leaderboard/REQ-8-focus-trap`     |
| REQ-8 360 px / targets | [issue-REQ-8-mobile-360.md](issue-REQ-8-mobile-360.md)         | `qa/tim-1-leaderboard/REQ-8-mobile-360`     |
| REQ-8 reduced motion   | [issue-REQ-8-reduced-motion.md](issue-REQ-8-reduced-motion.md) | `qa/tim-1-leaderboard/REQ-8-reduced-motion` |

No issue numbers or URLs exist. To file them manually: `gh issue create --title "<Title line>" --label harness:qa --body-file <payload>`. Each payload is ready as intake for `harness-bug`.

## Limits

- **Not run end to end:**
  - Declaring leave through `DailyRecapDialog`, and the cache invalidation in `setDailyLeave`. Leave was seeded as an audit event instead.
  - Rebuild after a workspace timezone change in Settings.
  - Overnight-shift and 15-minute sync-grace deadlines. These are unit-tested only.
- **Calendar limit:** in the Dec 1 – 15 period on Dec 4, at most one eligible day has closed (Dec 1; Dec 2 is the QA holiday). So the non-provisional/final state and grades after three closed days could not be shown in the app. They are covered by server tests.
- **Latency:** the < 300 ms warm / < 1 s cold request targets were not measured in a representative environment. PGlite plus Vite dev is not representative, and the earlier measurements against the live database were inconclusive ([execution](execution.md#checks)).
- **Environment noise:**
  - Dev-mode hydration delays needed click retries.
  - The app's missing-weekday prompt opens about 2 s after each load and had to be dismissed.
  - `AppShell`'s first-visit confetti appeared in fresh browser contexts. It is unrelated to TIM-1.
  - Another process's edits triggered dev-server reloads during runs.
- **Not checked:** Screen-reader output itself. Accessible names were checked through the DOM. No axe tooling, as the design notes.

## Cleanup

The QA dev server, its leftover Vite child process (PID killed by port), and the PGlite server were stopped; ports 3100 and 55432 are free. The user's server on port 3000 kept running. The scratch QA database is disposable and contains only synthetic data.
