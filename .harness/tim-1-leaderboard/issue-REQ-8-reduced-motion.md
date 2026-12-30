<!-- harness-issue payload: file this manually, or rerun once GitHub issues are available -->

Title: TIM-1 REQ-8: leaderboard row stagger persists under reduced motion
Labels: harness:qa

## Expected

DESIGN.md TIM-1: "Under prefers-reduced-motion the celebration and stagger are removed and content stays visible." (REQ-8)

## Observed

With `reducedMotion: 'reduce'`, the global rule shortens the row `enter` animation to 1e-05 s, but the inline 30 ms-per-row `animation-delay` (0, 0.03 s, 0.06 s, …) and `fill-mode: both` still apply. Each row stays at the keyframe's start opacity for its delay, so rows still appear one by one, without motion. Content becomes fully visible (opacity 1) once the delays pass, so nothing is hidden permanently.

## Reproduction

1. Emulate `prefers-reduced-motion: reduce`. Open the leaderboard.
2. Read the computed style of each row: `animation-delay` 0s/0.03s/0.06s/0.09s, `fill-mode` both; opacity is 0 during the delay and 1 after.

Evidence: `REDUCED [{"op":"1","name":"enter","dur":"1e-05s","delay":"0s","fill":"both"},{…"delay":"0.03s"…},…]`; an immediate read after open returned opacity "0".
Location: `LeaderboardDrawer.tsx` (`style={{ animationDelay }}` on `LeaderboardRow`).

## Environment

Isolated QA server: `vite dev --port 3100` on branch `staging` @ `14696c2` + uncommitted TIM-1 working tree, PGlite Postgres (all 33 migrations), `LEADERBOARD_REWARD_PILOT=true`, Chromium (Playwright) with timezone Asia/Manila, 2026-12-04. Work item: `.harness/tim-1-leaderboard/` ([qa.md](.harness/tim-1-leaderboard/qa.md), [spec REQ-8](.harness/tim-1-leaderboard/context-spec.md)).

Harness-Dedupe: `qa/tim-1-leaderboard/REQ-8-reduced-motion`
