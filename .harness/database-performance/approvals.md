# Approvals

## Spec approval — 2026-12-04

- Project-relative path: `.harness/database-performance/context-spec.md`
- SHA-256: `ae01a1de431d5ce45e1e9d558ce68d119fd3ec8b66a4411bd2a957ad8b350047`
- User approval: “I approve” — given directly after the draft and fingerprint were presented and after Q1/Q2 were restated.
- Confirmed before recording: `sha256sum` matched the displayed fingerprint `ae01a1de…` at 2026-12-04.

## Resolved decisions

### Q1 — scope

- **P0 only** ([REQ-1](../database-performance/context-spec.md#req-1)–[REQ-7](../database-performance/context-spec.md#req-7)). P1/P2 findings and analytics-plan B1/B3 stay out of this work item.

### Q2 — `time_entries.description` search policy

- Resolved as the draft's **recommended answer**, accepted with the approval: no GIN trigram index on `time_entries.description`; trigram indexes are rebuilt for catalog identity columns, `workspace_members.email`, `users.name`/`users.email`, and audit actor email.
- Rationale: the description search is already bounded by workspace and date range, and a GIN index would add write amplification to the largest, most-written table. Revisit only with p95 search evidence.
- If a different answer was intended, edit the spec to record it; any edit changes the spec bytes and requires re-approval at the new SHA.

## Open

- No workflow artifact exists yet. The workflow stage is separate and was not invoked by this approval.
- No GitHub issue was filed (no issue named; `gh` unavailable).
