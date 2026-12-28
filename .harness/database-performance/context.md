# Database performance — task memory

**Goal.** Remove the audit's P0 database cost drivers (rows shipped, round trips, scans) without changing any visible behaviour, payload shape, route, or permission.

**Stage.** Spec approved 2026-12-04 at SHA-256 `ae01a1de431d5ce45e1e9d558ce68d119fd3ec8b66a4411bd2a957ad8b350047` ([approvals](approvals.md)). No issue was filed (no issue named; `gh` unavailable). Work item `.harness/database-performance/`.

**Decisions.** [Q1](context-spec.md#rated-questions) = P0 only. [Q2](context-spec.md#rated-questions) = recommended: no trigram on `time_entries.description`.

**Next action.** Run the workflow stage against the approved spec and fingerprint; do not edit the spec without re-approval.

**Pointers.**

- [REQ-1](context-spec.md#req-1) — `getWorkspaceActivity` in `src/lib/server/tracker/activity.server.ts`; open-entry join lacks `workspace_id`.
- [REQ-2](context-spec.md#req-2) — trigram index dropped by `drizzle/0005_mature_lila_cheney.sql`; declarations belong in `src/db/schema.ts`.
- [REQ-3](context-spec.md#req-3) — `_fetchWorkspaceAccess` email branch; only `workspace_members_workspace_id_email_unique` exists.
- [REQ-4](context-spec.md#req-4) — `getReports` (7 range scans) and `getAnalytics` (8); preserve overlap-merged semantics.
- [REQ-5](context-spec.md#req-5) — `getAnalyticsOverview` window union + `Math.max(...)` spread.
- [REQ-6](context-spec.md#req-6) — `skipSubscriptionGate` bypasses the request cache in `requireWorkspaceAccess`.
- [REQ-7](context-spec.md#req-7) — `fetchMembersWithRelations` loads `employee_profiles`/`employee_government_ids` on every access fetch.
- Excluded and owned elsewhere: analytics plan B1/B3 and all P1/P2 findings.

**Gaps.** Graphify is unavailable (MSVC Build Tools) and was not refreshed; recall used targeted source search. No DB was queried and no migration applied or inspected.

## Trail

- [Database performance P0 hardening](context-spec.md)
- [Spec approval](approvals.md)
- [Context spec requirements](context-spec.md#requirements-and-acceptance)
- [Rated questions](context-spec.md#rated-questions)
- [Evidence versus assumptions](context-spec.md#evidence-versus-assumptions)
- [Analytics enhancement plan](../../docs/analytics-enhancement-plan.md)
