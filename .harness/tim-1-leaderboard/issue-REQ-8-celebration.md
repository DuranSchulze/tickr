<!-- harness-issue payload: file this manually, or rerun once GitHub issues are available -->

Title: TIM-1 REQ-8: leaderboard top-3 celebration never plays (and would repeat on reopen)
Labels: harness:qa

## Expected

REQ-8 / DESIGN.md TIM-1: "A success pulse plays once when the drawer opens for the current period; it does not loop." Top-3 rows celebrate once per workspace pay period.

## Observed

The top-3 rows receive the `animate-pulse` class, but the computed `animation-name` is `enter` (the row entrance animation from `animate-in`), so the pulse never plays — on the first open or any later one. The class also stays on for the rest of the page visit, so if the pulse did win it would replay on every reopen (the drawer remounts its rows).

## Reproduction

1. Pilot on; clear `localStorage['trackly:leaderboard-celebrated']`.
2. My Performance → Open leaderboard.
3. In DevTools, inspect a top-3 `li`: classes include `animate-pulse`, computed animation is `enter`.
4. Close and reopen: the class is still present.

Evidence: `FIRST OPEN [{"pulseClass":true,"anim":"enter"} ×3, {"pulseClass":false,"anim":"enter"}]`; `SECOND OPEN pulse ["enter","enter","enter"]`.
Location: `src/components/time-tracker/performance/LeaderboardDrawer.tsx` (`LeaderboardRow` className, `useCelebrateOnce`).

## Environment

Isolated QA server: `vite dev --port 3100` on branch `staging` @ `14696c2` + uncommitted TIM-1 working tree, PGlite Postgres (all 33 migrations), `LEADERBOARD_REWARD_PILOT=true`, Chromium (Playwright) with timezone Asia/Manila, 2026-12-04. Work item: `.harness/tim-1-leaderboard/` ([qa.md](.harness/tim-1-leaderboard/qa.md), [spec REQ-8](.harness/tim-1-leaderboard/context-spec.md)).

Harness-Dedupe: `qa/tim-1-leaderboard/REQ-8-celebration`
