<!-- harness-issue payload: file this manually, or rerun once GitHub issues are available -->

Title: TIM-1 REQ-8: leaderboard rows unreadable at 360px; trigger below 44px target
Labels: harness:qa

## Expected

REQ-8 acceptance: "Grades/badges and top-3 ranks are visible and readable at 360px." DESIGN.md TIM-1: "Below 640px rows stack the name and score; targets are at least 44px; the layout supports 360px without horizontal scroll."

## Observed

At 360×740 the right drawer is 270 px wide. Rows do not stack: names truncate to "Be…" and "Ca…", and "Coverage 70/70 · On time 30/30" wraps a few characters per line ("Cove / rage / 70/7 / 0 …"). There is no page-level horizontal scroll (`scrollWidth` 360). The leaderboard trigger is 36 px tall (`h-9`), below the 44 px target. Close (44 px) and the explanation disclosure (44 px) meet the target.

## Reproduction

1. Viewport 360×740 (mobile, touch). My Performance → Open leaderboard.
2. Observe the truncated names and the coverage line wrapping (screenshot `s10-mobile-360.png` in the QA run).
3. Measure the trigger: `getBoundingClientRect().height` = 36.

Location: `LeaderboardDrawer.tsx` (`LeaderboardRow` layout, trigger `h-9`) and the drawer width from `src/components/ui/drawer`.

## Environment

Isolated QA server: `vite dev --port 3100` on branch `staging` @ `14696c2` + uncommitted TIM-1 working tree, PGlite Postgres (all 33 migrations), `LEADERBOARD_REWARD_PILOT=true`, Chromium (Playwright) with timezone Asia/Manila, 2026-12-04. Work item: `.harness/tim-1-leaderboard/` ([qa.md](.harness/tim-1-leaderboard/qa.md), [spec REQ-8](.harness/tim-1-leaderboard/context-spec.md)).

Harness-Dedupe: `qa/tim-1-leaderboard/REQ-8-mobile-360`
