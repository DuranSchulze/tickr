# Trackly leaderboard improvements

**Draft for approval** · 2026-12-04 · Repository baseline `14696c2` plus an unrelated working tree

Work item: `.harness/tim-1-leaderboard/`. Intake: Maki [TimeTrackly TIM-1](https://maki.buildvault.live/dashboard/workspace/hzB265bPLMi4hy2sBEOSV292NpTjzyOz/project/e9ljv0ax8mt59wxwdh41aq47/task/t7hsjjyhot4ubmaie09u7lrw) (moved to In Progress 2026-12-04). No GitHub issue was named. Related memory: [leaderboard goal question](../brain/question-leaderboard-goal-timekeeping-habits-or-work-perf.md).

**Clarification from the user (2026-12-04):** the board exists **to reward people for logging their tasks and time**. Leave is entered by hand today. The user also wants a **faster display** and **clear grading with a rewarding look**.

## Users, goal, and current behavior

Members open a workspace-wide leaderboard from My Performance. Today it ranks members by a composite KPI. This spec reframes it as a **logging-reward board**: reward consistent, complete time/task logging. It is not a measure of productivity, effort, or worth.

Evidence of current behavior:

- `src/lib/time-tracker/performance-kpi.ts` — weights depth 60 / consistency 25 / timeliness 15 (`KPI_WEIGHTS`); manual time earns `MANUAL_CREDIT_RATIO` 0.5; rankings use the uncapped composite while the display caps at 100.
- `src/lib/server/tracker/leaderboard.server.ts` — per request it selects **all workspace `time_entries` for the month**, buckets them per member, and computes KPI in JS; only weekdays from the join date; sorts by uncapped score, then span, then volume, then name; top 10 + “you”.
- `src/components/time-tracker/performance/LeaderboardDrawer.tsx` — drawer with top 10, your standing, score bar, and a grade badge; footer says it “measures tracking health — not productivity or worth.”
- `src/components/time-tracker/performance/performance.utils.ts` — `BADGE_COLORS` / `GRADE_COLORS` exist (Platinum…Starter; A–F).
- Leave already exists: `src/lib/server/tracker/daily-recap.server.ts` (`setDailyLeave`) writes reversible audit events `DAY_LEAVE_DECLARED` / `DAY_LEAVE_WITHDRAWN` with `details = "leave:<date>"`; `src/lib/server/tracker/daily-report-data.server.ts` exposes `onLeaveSql` (latest event wins). Members answer this in `DailyRecapDialog` (“Yes, I was on leave”) within a 14-day window.
- Holidays already exist for daily reports: `src/lib/time-tracker/daily-report.ts` (`readDailyReportConfig`, `DAILY_REPORT_HOLIDAYS`, `getDayKind`, Saturday-worker rules). `weekday_confirmations` stores N/A confirmations.
- The analytics rollup `analytics_daily_member_metrics` is maintained on every entry write and has `entryCount`, `totalSeconds`, `firstEntryAt`, `lastEntryAt`, but **not** the manual/timer/same-day split the KPI needs.
- Tests: `src/lib/time-tracker/performance-kpi.test.ts`, `LeaderboardDrawer.test.tsx`, `PerformanceScoreCalculation.test.tsx`.

Gaps this spec addresses: the KPI ignores leave/holidays/Saturdays; manual time earns half credit even though the goal is to reward logging; rankings can differ for equal displayed scores; the board recomputes from raw entries on every open; and there is no leaderboard design section in `DESIGN.md`.

## Included scope

- A **logging-reward score** for the leaderboard: coverage (70) + on-time logging (30).
- Eligibility reusing existing signals: day kinds (weekday / Saturday-worker / holiday), declared leave, join date, and a Provisional state.
- Equal displayed scores share a rank.
- A faster read path (rollup extension and/or cache) with a measured target.
- Reward presentation: grades, badges, top-3 treatment, progress, and celebration that respect reduced motion.
- A replay/rollout plan comparing the current KPI, the 70/30 reward score, and a coverage-only baseline.

## Excluded scope

- Productivity, output, quality, rework, or deliverable scoring.
- Payroll, discipline, attendance enforcement, or clock-in/out policy.
- Per-member work schedules (no data model; see Q2) and per-workspace holiday administration beyond the existing config (see Q3).
- Changes to the My Performance scorecard unless Q5 chooses to unify them.
- Browser-activity monitoring and geotagging.

## User journeys and recovery

1. **Member opens the board.** It appears immediately (cached/last result + skeleton), shows the pay period, and marks provisional scores.
2. **Member checks their standing.** Sees coverage and on-time components, the days that counted, and why days were excluded (leave, holiday, weekend, not a Saturday worker, before join date).
3. **Period closes.** Scores finalize; equal displayed scores share a rank.
4. **Leave day.** A day declared as leave is excluded from the denominator and does not lower the score; any manual entry on that day is not double-counted.
5. **Saturday worker.** Saturdays count only for members who worked the previous Saturday, matching daily-report behavior.
6. **Manual logging.** Manual and timer entries both earn coverage, because the board rewards logging.
7. **Slow/failed load.** The drawer shows the cached standing and a clear retry, never a mixed-period result.

## Requirements and acceptance

### [REQ-1] Reward logging, and say so

The board is labeled as a reward for consistent logging, not a performance rating. Copy, grades, and badges use logging language.

**Acceptance.** Drawer, empty state, and explanation contain no productivity/output ranking claim; a reviewer can point to the sentence that states the goal.

### [REQ-2] Coverage score (70 points)

For each eligible day, coverage = min(1, logged seconds ÷ that day's expected seconds), capped per day at 100%. The component is the average across eligible days, scaled to 70 points.

**Acceptance.** 90% coverage on every eligible day = 63/70; a 120% day does not offset a 0% day; leave/holiday days leave the denominator unchanged.

### [REQ-3] On-time logging score (30 points)

On-time logging = share of eligible days whose entries were completed by a published deadline. The deadline is end of the member's local day + 24 h; an overnight shift's deadline is 24 h after its end; a queued entry that syncs within a 15-minute grace still counts. The component scales to 30 points. The deadline and grace appear in the explanation.

**Acceptance.** A record completed before the deadline counts; one after does not; an overnight shift uses its deadline; a sync within the grace counts and is named in the explanation.

### [REQ-4] Eligibility reuses existing day and leave signals

Eligible days are weekdays, plus Saturdays for members who worked the previous Saturday, minus holidays and days with a current leave declaration, never before the join date. A member is **Provisional** until three eligible days close.

**Acceptance.** A declared leave day and a configured holiday are excluded; a Saturday counts only for a Saturday worker; a member with two closed eligible days shows Provisional; a member with three or more shows a normal score.

### [REQ-5] Manual and timer logging both earn coverage

Manual and timer entries both earn coverage on the reward board; unapproved/legacy “unknown” time keeps its current treatment. A declared leave day is excluded from the denominator, and entries on it do not add coverage.

**Acceptance.** A manual-only day can reach full coverage; a leave day never lowers coverage; the explanation states that manual and timer logging both count.

### [REQ-6] Shared ranks

Members with equal displayed scores share a rank (example 1, 1, 3); tie-breaks only order rows and never change a rank.

**Acceptance.** Two equal displayed scores show the same rank; the next rank skips accordingly; the explanation describes the rule.

### [REQ-7] Faster display

The board must not scan raw `time_entries` on every open. Read from an extended `analytics_daily_member_metrics` rollup (add `manual_seconds`, `timer_seconds`, `same_day_timer_seconds`) or an equivalent cache, with a short server cache and an instant client open using the last result.

**Acceptance.** Warm requests render within 300 ms p95 and cold within 1 s on the current workspace; no per-open query loads a full month of raw entries; the drawer paints the cached standing immediately, then refreshes; period switches never mix results.

### [REQ-8] Rewarding presentation

The board shows rank, grade/badge, score, and progress with a polished top-3 treatment and a light celebration that respects `prefers-reduced-motion`. Status is conveyed with text and icon, not colour alone.

**Acceptance.** Grades/badges and top-3 ranks are visible and readable at 360px; the celebration is suppressed under reduced motion; focus order and accessible names work for keyboard and screen readers. A `DESIGN.md` section records the states and acceptance checks (required before workflow).

### [REQ-9] Replay and rollout

Replay several closed pay periods with the current KPI, the 70/30 reward score, and a coverage-only baseline. Compare rank changes for manual logging, leave, holidays, Saturday work, and late sync, then choose the rollout (flagged pilot vs replacement) from that evidence.

**Acceptance.** A replay report records the three formulas, cohorts, and rank changes; the chosen rollout is recorded; the current formula remains available until the pilot is accepted; no historical score is rewritten.

## Constraints, assumptions, and dependencies

- Workspace timezone and `buildPayrollPeriods` define the period; the rollup is keyed by workspace/member/date.
- Leave is an audit-log event, not a table; eligibility must read the latest leave/withdraw event per day (`onLeaveSql` pattern).
- Holidays come from `DAILY_REPORT_HOLIDAYS`, which is process-wide env config, not per-workspace; that is a known limitation for multi-workspace hosting.
- No per-member schedule data exists; v1 uses the workspace `expectedDailyHours` and the Saturday rule.
- `DESIGN.md` has no leaderboard section; a `harness-design` pass is required before the workflow gate.
- Graphify is unavailable (MSVC C++ Build Tools) and `gh` is not installed; no GitHub issue was filed.

## Rated questions

| ID  | Question                                                                      | Impact | Blocks approval | Consequence if wrong                                                       | Recommended answer                                                                                    |
| --- | ----------------------------------------------------------------------------- | ------ | --------------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Q5  | Is the reward score separate from My Performance, or do both surfaces change? | 4      | Yes             | Diverging scores confuse “same KPI” messaging; unifying is a larger change | Make the leaderboard a distinct **Logging reward** score; keep My Performance unchanged for the pilot |
| Q2  | Add per-member schedules now?                                                 | 4      | No              | Part-time/shift members are compared against the wrong expectation         | Defer; use workspace expected hours + Saturday rule, and state the limit                              |
| Q3  | Per-workspace holiday administration?                                         | 3      | No              | Env holidays apply to every workspace                                      | Defer; reuse `DAILY_REPORT_HOLIDAYS` and note the limitation                                          |
| Q4  | Anti-gaming for manual logging?                                               | 3      | No              | Full manual credit could be gamed                                          | Keep full credit for the reward board, add a cap or audit if abuse appears                            |
| Q6  | Timeliness deadline and grace                                                 | 3      | No              | Ambiguous “on time”                                                        | Local end of day + 24 h; overnight + 24 h after shift; 15-min sync grace                              |
| Q7  | Private scorecard first, or team board now?                                   | 3      | No              | Public ranking can discourage logging                                      | Keep the team board; add opt-out later                                                                |
| Q8  | Minimum closed eligible days                                                  | 2      | No              | Early-period noise                                                         | Three closed days (Provisional below)                                                                 |
| Q9  | Faster-read approach                                                          | 3      | No              | Raw scans stay slow as history grows                                       | Extend the rollup + short cache                                                                       |

## Evidence versus assumptions

- **Evidence:** weights and 50% manual credit; uncapped-vs-capped ranking; weekday/join-date eligibility; per-request raw scan; the leave audit events and `onLeaveSql`; holiday config and Saturday-worker rules; rollup columns; the badge/grade styles; the missing design section.
- **Assumption (user-confirmed intent):** the board rewards logging, and leave is declared per day. Full manual credit and the separate reward score are recommendations, not yet approved.
- **Unverified:** no end-to-end run or historical replay has been performed in this stage.
