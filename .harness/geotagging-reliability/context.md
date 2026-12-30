# Geotagging reliability

Current stage: quick-win follow-ups implemented; QA is **Partial** (verification incomplete).

Next action: run the entry-creation/stop and policy-off journeys in a disposable workspace/account.

- Baseline: spec `8f0c847c…`, workflow `2f611e4a…`, design `fc8b8ad1…`.
- Follow-ups done: labels aligned to Device/Network/Unavailable (REQ-3); badge + poll gated on `locationTrackingEnabled` (REQ-4); `clearRecentDeviceLocation()` on sign-out.
- Validation: `pnpm typecheck`, ESLint, and 61/61 tests across 16 files pass.
- E2E smoke (earlier): device fix (`source=device`, lat 14.5409, lng 121.0518, accuracy 22 m, IP) and network fallback (`source=network`) pass; no console errors.
- Entry-creation E2E: **Blocked** — the only account has a real open timer ("(Trackly) Fixing offline feature") and the workspace holds real data; the precheck aborted without touching it.
- Still unrun: popover visuals, entry creation/stop E2E, policy-off and cross-workspace/account-switch, optional observation timestamps (REQ-1), offline reconciliation (REQ-2), managed Android (REQ-5).
- Graphify unavailable (MSVC 14.0+); `gh` not installed. No temp scripts or dev servers left running.

## Trail

- [Feature spec](context-spec.md)
- [Recorded approvals](approvals.md)
- [Workflow revision](workflow.md)
- [Execution evidence](execution.md)
- [QA report](qa.md)
- [Design record](../DESIGN.md)
