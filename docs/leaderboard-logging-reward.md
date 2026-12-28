# Logging-reward leaderboard (TIM-1)

The workspace leaderboard can run as a **Logging reward** board: it rewards members for consistent, complete logging of their tasks and time. It does not rate the work itself. My Performance keeps its KPI unchanged.

Work item: [`.harness/tim-1-leaderboard/`](../.harness/tim-1-leaderboard/context.md). Design: [`DESIGN.md` § Leaderboard logging reward](../DESIGN.md#leaderboard-logging-reward-tim-1).

## Score

| Part     | Points | Rule                                                                                                                                                                                                          |
| -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coverage | 70     | Average over counted days of `min(1, logged ÷ expected)`. Weekday expected time is the workspace expected hours minus `DAILY_REPORT_BREAK_ALLOWANCE_HOURS`; Saturday uses `DAILY_REPORT_SATURDAY_MIN_HOURS`.  |
| On time  | 30     | Share of counted days whose entries were all completed within 24 h after the later of local end of day and the last entry's end, plus a 15-minute sync grace. Completion is `greatest(created_at, ended_at)`. |

- Manual, timer, and legacy (unknown-source) time all count in full.
- Counted days: weekdays, plus Saturdays for members who logged time the previous Saturday. Not counted: Sundays, `DAILY_REPORT_HOLIDAYS`, declared leave (latest declare/withdraw wins), and days before the join date.
- An open day (deadline not yet passed) counts only once it is already complete; a shortfall never lowers the score before its deadline.
- Scores are whole points; equal scores share a rank (1, 1, 3). A member is **Provisional** until three counted days have closed.

## Data path

- `leaderboard_member_daily` holds one row per member per **workspace-local** day (migration `drizzle/0032_leaderboard_member_daily.sql`). Entry writers call `safeRefreshLeaderboardForEntries` (`src/lib/server/tracker/leaderboard-rollups.server.ts`) with the entry's old and new start.
- A failed refresh leaves a row in `pending_leaderboard_rollups`; `/api/cron/leaderboard-rollups` drains it every 5 minutes (Vercel `crons` and the Docker `cron` service).
- A workspace timezone change rebuilds that workspace's rows.
- Reads (`getWorkspaceRewardLeaderboard`) touch only the rollup, members, and leave events, and cache workspace standings per process for 60 s. Each viewer's own row is derived per request.

## Rollout

1. Apply migrations (`pnpm db:migrate`, with `DIRECT_URL` set). The migration only creates two tables and their indexes.
2. Backfill: `pnpm db:backfill-leaderboard` (dry run), then `pnpm db:backfill-leaderboard:apply`. It is idempotent and writes only `leaderboard_member_daily`.
3. Replay: `pnpm leaderboard:replay -- --months 3` writes `.harness/tim-1-leaderboard/replay.md` comparing the KPI, the reward score, and coverage-only by cohort (manual-heavy, leave, holiday, Saturday worker, late sync). Members are pseudonymised.
4. Decide from the replay. To pilot, set `LEADERBOARD_REWARD_PILOT=true` in that environment and redeploy. The drawer shows a **Pilot** label.

## Rollback and recovery

- Set `LEADERBOARD_REWARD_PILOT=false` (or unset it) and redeploy: the current KPI board returns unchanged. The new tables can stay; nothing else reads them.
- If a workspace has no rollup rows but has entries in the period, the reward board logs a warning and serves the KPI board. Fix it by rerunning the backfill for that workspace: `pnpm db:backfill-leaderboard:apply -- --workspace <id>`.
- Drifted rows are repaired by the cron or by rerunning the backfill.

## Known limits

- Holidays come from process-wide `DAILY_REPORT_HOLIDAYS`, not per workspace.
- No per-member schedules; everyone uses the workspace expected hours and the Saturday rule.
- Leave answers are limited to the 14-day recap window.
- Correcting a timer's end time after the fact moves its completion time.
- The per-process cache is best effort on serverless or multi-container hosting; invalidation reaches only the instance that handled the write, and the 60 s TTL bounds staleness elsewhere.
