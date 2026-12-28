# Leaderboard improvements (TIM-1)

Current stage: QA complete 2026-12-04 — verification failed on REQ-8 (four scenarios); REQ-1–7 and REQ-9 passed with limits.

Next action: fix the REQ-8 failures via harness-bug using the issue payloads (celebration, focus trap, 360 px/trigger target, reduced-motion stagger); then re-run QA. Rollout decision from replay.md still pending.

- Migration `0032` applied to the live Neon DB; backfill wrote 10,868 rows; two applies identical. See [execution](execution.md#checks).
- Code: `leaderboard-rollups.server.ts`, `leaderboard-standings.server.ts`, `leaderboard-cache.server.ts`, `leaderboard-eligibility(.server).ts`, `leaderboard-reward.ts`, `/api/cron/leaderboard-rollups`, `LeaderboardDrawer.tsx`.
- Flag `LEADERBOARD_REWARD_PILOT` off → `getWorkspaceKpiLeaderboard` unchanged (tested).
- QA: [qa.md](qa.md) — S1–S9, S14, S15 pass; S10–S13 fail (REQ-8). Payloads: `issue-REQ-8-*.md` (gh unavailable, not filed). Cold latency still unverified.
- Risk: the live DB gets writes from the deployed app without hooks, so the table drifts until deployment.
- Environment: Node 26 breaks offline-storage tests unless `--no-experimental-webstorage` is set (pre-existing).
- Another process refactored date helpers into `src/lib/time-tracker/dates.ts` during execution; edits kept.

## Trail

- [Approved spec](context-spec.md)
- [Approvals](approvals.md)
- [Approved workflow (revision 2)](workflow.md)
- [Execution record](execution.md)
- [Replay report](replay.md)
- [QA report](qa.md)
- [Design record](../../DESIGN.md#leaderboard-logging-reward-tim-1)
- [Rollout doc](../../docs/leaderboard-logging-reward.md)
