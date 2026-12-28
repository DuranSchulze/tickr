# Approvals

## Spec approval — 2026-12-04

- Project-relative path: `.harness/tim-1-leaderboard/context-spec.md`
- SHA-256: `9592330adc952eee29a57117a84d3097b8676c35947da0365d992a8a1874164f`
- User approval: “go with it.” — accepting the recommended Q5 answer and the draft at the displayed SHA.
- Confirmed before recording: `sha256sum` matched the displayed fingerprint `9592330…` at 2026-12-04.

## Resolved decision — Q5 (2026-12-04)

- The leaderboard gets a distinct **Logging reward** score: coverage 70 + on-time 30; manual and timer logging both earn coverage.
- My Performance keeps its current KPI during the pilot.
- Rationale: smaller change, avoids breaking the scorecard, and fixes the “same KPI” messaging by relabeling the board.
- Any later edit to the approved spec changes the bytes and requires re-approval at the new SHA.

## Workflow approval — 2026-12-04

- Project-relative path: `.harness/tim-1-leaderboard/workflow.md`
- SHA-256: `d9f2dc9f198090f5dd1962374eddfa0a50d841c328cb9874e39bb41eaaee7d4a`
- Binds spec SHA-256 `9592330adc952eee29a57117a84d3097b8676c35947da0365d992a8a1874164f` and design SHA-256 `992f01eabb18b4c355248a436ad8e42968c4d33d91059b766edccb3bc6efea03`.
- User approval: “Approve workflow”
- Confirmed before recording: `sha256sum` matched the displayed fingerprint at 2026-12-04.

## Workflow revision 1 reopened — 2026-12-04

- The revision 1 approval (`d9f2dc9f198090f5dd1962374eddfa0a50d841c328cb9874e39bb41eaaee7d4a`) is superseded. Review found defects in the daily table, refresh hook, repair path, and cache; the user requested a workflow revision.

## Workflow approval (revision 2) — 2026-12-04

- Project-relative path: `.harness/tim-1-leaderboard/workflow.md`
- SHA-256: `e27a73826345f28b13cdc3c4d630ad40591845ea723e98e680b1c7be5124f20d`
- Binds spec SHA-256 `9592330adc952eee29a57117a84d3097b8676c35947da0365d992a8a1874164f` and design SHA-256 `992f01eabb18b4c355248a436ad8e42968c4d33d91059b766edccb3bc6efea03`.
- Includes the recorded assumptions: Saturday expected time from `memberMinimumSeconds`; whole-point displayed score; late backfill makes a day late.
- User approval: “I Approve this”
- Confirmed before recording: `sha256sum` matched the displayed fingerprint `e27a7382…` at 2026-12-04.
