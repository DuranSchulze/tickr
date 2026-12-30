<!-- harness-issue payload: file this manually, or rerun once GitHub issues are available -->

Title: TIM-1 REQ-8: leaderboard drawer does not move or trap keyboard focus
Labels: harness:qa

## Expected

REQ-8 acceptance: "focus order and accessible names work for keyboard and screen readers." DESIGN.md TIM-1: "the primitive traps and restores focus."

## Observed

Opening the drawer (keyboard Enter or click) leaves focus on the trigger, outside the dialog. Tab then moves through background controls behind the open modal ("Share", "Overview", "Daily record", "Trends", "How this score is calculated"). The background is `aria-hidden` but neither `inert` nor focus-trapped. The `<Drawer direction="right">` usage is unchanged from HEAD `14696c2`, so this is likely pre-existing in the drawer primitive (`src/components/ui/drawer`).

## Reproduction

1. My Performance → focus "Open leaderboard" → Enter.
2. Check `document.activeElement` after 100/600/1500 ms: still the trigger (not in the dialog).
3. Press Tab 5×: focus lands on page controls outside the dialog.

Evidence: `FOCUS +1500ms BUTTON label=Open leaderboard inDialog=false`; `TAB 1 BUTTON "Share" inDialog=false` … `TAB 5 SUMMARY "How this score is calculated" inDialog=false`; `main aria-hidden=yes inert=false`.

## Environment

Isolated QA server: `vite dev --port 3100` on branch `staging` @ `14696c2` + uncommitted TIM-1 working tree, PGlite Postgres (all 33 migrations), `LEADERBOARD_REWARD_PILOT=true`, Chromium (Playwright) with timezone Asia/Manila, 2026-12-04. Work item: `.harness/tim-1-leaderboard/` ([qa.md](.harness/tim-1-leaderboard/qa.md), [spec REQ-8](.harness/tim-1-leaderboard/context-spec.md)).

Harness-Dedupe: `qa/tim-1-leaderboard/REQ-8-focus-trap`
