# Database fetching: task memory

**Goal.** Reduce the rows and round trips that the tracker's read paths pay for: dashboard state, lite state, catalog loading, the paginated entries list, and the external API. Visible behavior, permissions, and the public REST contract must not change.

**Stage.** Execute is complete as of 2026-12-04. The implementation handoff is in [execution.md](execution.md). The spec was approved at SHA `a5093a6d…1014` and the workflow at SHA `318144ed…0eec` (see [approvals](approvals.md)). Both hashes were re-verified at execute time. No issue is linked.

**Next action.** Run QA as a separate invocation. The most important checks are the real-driver `array_agg` tag path on the all-entries list and the C9 manual smoke ([unverified list](execution.md#unverified-and-handed-to-qa)).

**Pointers.**

- [REQ-1](execution.md#req-1-tracker-state-entry-projection): `timeEntryListColumns` and `toTrackerTimeEntry` in `src/lib/server/tracker/shared/time-entry-columns.ts`.
- [REQ-2](execution.md#req-2-catalog-and-member-projections): `trackerMemberColumns`, `TrackerMemberRow`, and the catalog column objects in `state-shared.server.ts`.
- [REQ-3](execution.md#req-3-paginated-entries-no-count-one-statement): `entryTagIds` and `normalizeTagIds` in `entries-list.server.ts`. `totalCount` is removed ([Q1](context-spec.md#rated-questions)).
- [REQ-4](execution.md#req-4-lite-state-one-duplicate-statement-and-one-redundant-predicate): `roleMap` is now built from `catalogs.rolesRows`, which takes the lite state from 12 to 11 statements.
- [REQ-5](execution.md#req-5-external-api-projections): the `external*Columns` objects. `pagination.total` and the tag lookup are kept.
- [REQ-6](execution.md#measurement-req-6-q4): `getTrackerState` fetched bytes are down 55.3%. Q4 was applied to the bytes the database returns, because REQ-1 requires the response to stay unchanged. If a different reading was intended, the decision goes back to the spec gate.
- Checks: `pnpm check-all` exited 0 with 854 passed and 10 skipped (the Postgres suites, which need a DB URL). The guard tests were shown to fail when a regression was put back in.
- Tooling: Graphify 0.9.126 now works on this host. The brain entry `constraint-graphify-and-gh-are-unavailable-on-this-windows-.md` is stale for Graphify and should be revisited in reflect or meditate.

## Trail

- [Context spec](context-spec.md)
- [Spec approval](approvals.md)
- [Workflow](workflow.md)
- [Workflow approval](approvals.md#workflow-approval--2026-12-04)
- [Execution](execution.md)
- [Measurement](execution.md#measurement-req-6-q4)
- [Checks](execution.md#checks)
- [P0 spec](../database-performance/context-spec.md)
