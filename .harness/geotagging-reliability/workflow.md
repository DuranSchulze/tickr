# Geotagging reliability — workflow (draft)

**Status: DRAFT — awaiting explicit approval.** Approval must bind to the SHA-256 of this file; do not treat this draft as approved.

- Date: 2026-12-04
- Approved spec: `.harness/geotagging-reliability/context-spec.md`
- Spec SHA-256: `8f0c847cfc1a9a8263f0832d81ff450c8d8189b8a684403940c6048e759809bd` (re-approved 2026-12-04)
- Design record: `DESIGN.md` § Geotagging reliability (TIM-18); SHA-256 `fc8b8ad1e532f87d7d45b527fcfe04321e1f46deae55b3bbf53333eb23527158` (added 2026-12-04). D1 resolved.
- Knowledge graph: `graphify: missing`. Recorded install failure (tree-sitter under Python 3.15 without MSVC). Journeys below are executable without the graph.

## Scope under test

Time-entry geotagging across timer start, manual creation, offline replay, historical refresh, location badge, map, and location history, plus managed Android foreground behavior. Out of scope: browser activity monitoring, background/continuous location, attendance enforcement, payroll/leaderboard scoring.

## Environment and test data

| Item     | Requirement                                                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App      | `pnpm dev` on `http://localhost:3000` with a DB-backed `DATABASE_URL`; migrations applied (`pnpm db:migrate`).                                                                              |
| Roles    | One member, one admin, one owner, in two separate workspaces.                                                                                                                               |
| Browser  | Chromium via Playwright; geolocation permission granted/denied; `context.setGeolocation` to simulate device fixes A and B; timezone and clock controlled with `page.clock` where supported. |
| Network  | Simulate raw-IP-only, provider failure, and VPN by stubbing `resolveRequestLocation`/`geolocateIp` responses in the dev server or a local proxy.                                            |
| Android  | Managed physical device with the Capacitor shell; record Android + WebView versions.                                                                                                        |
| Evidence | Playwright trace/screenshots, redacted DB row excerpts for `time_entries`, and Android screen recordings.                                                                                   |

## Requirement → steps → verification

### REQ-1 Preserve the original observation

1. Grant geolocation at A; start a timer; stop after a few seconds. Inspect the entry: device source, accuracy radius, observation timestamp, and A coordinates; capture time separate from work time.
2. Next day from B, run location-history refresh on the same entry. Verify the original A observation remains with its timestamp and a new later B observation is added and labeled as later.
3. Submit a manual entry dated yesterday while at B. Verify the location is labeled as observed at submission (B), never backdated to the entry date.
4. Inject a stale fix (older than tolerance) and an implausible future timestamp. Verify neither masquerades as event-time location; classify as separate/untrusted.
5. Open a legacy entry with no trustworthy timestamp. Verify it shows “Capture time unknown” and keeps its coordinates.

Verification: UI (badge, map, history) plus DB rows; every claim tied to REQ-1.

### REQ-2 Save time and reconcile location independently

1. Offline: start a timer with no fix; verify time saves and pending capture is shown. Reconnect and complete a fix; verify exactly one observation attaches once.
2. Invert order: complete the fix first, then reconnect. Same single-attachment outcome.
3. Force-stop after the fix is durably recorded; relaunch; verify the observation survives.
4. Force-stop before any fix; relaunch; verify time survives, pending resolves, and a later fix is not substituted for the original.
5. Assert no duplicate time entries or observations across retries.

Verification: UI pending/resolved states, IndexedDB/queue inspection, server rows, idempotency keys.

### REQ-3 Describe location confidence accurately

1. Exercise: precise permission, approximate permission, denied, services off, provider failure, raw-IP-only, and VPN.
2. Verify labels “Device estimate” (+ accuracy), “Network estimate”, “Unavailable” are consistent across badge, map, and history.
3. Verify a missing place name still shows a usable coordinate estimate; reverse-geocode failure keeps coordinates/provenance.
4. Verify no raw-IP-only map pin or “resolved” status appears; device fixes never name a positioning technology from accuracy alone.

Verification: labels and states in each surface; provider stubs.

### REQ-4 Respect capture policy and workspace boundaries

1. Disable workspace tracking while a capture/replay is pending. Verify no new location persists, pending uploads are discarded, and time still syncs.
2. Verify denied permission and policy-disabled UI never obstruct saving time, and passive UI never triggers a permission prompt.
3. Attempt cross-workspace and wrong-member reads/writes; verify they fail. Switch accounts and verify the prior member’s location is not replayed.

Verification: policy toggle, permission prompts, auth boundary responses, account-switch replay traces.

### REQ-5 Verify browser and managed Android behavior

1. Run the browser matrix (precise/approximate/denied/services-off/reconnect/force-stop/VPN) with synthetic entries.
2. Repeat the relevant foreground-only scenarios on the managed Android device; record Android + WebView versions and permission state.
3. Keep any failed or unrun scenario visible in the release evidence.

Verification: recorded results per device/browser; screenshots and traces.

## QA plan

- Each requirement above maps to a scenario table in `qa.md` with Pass/Fail/Blocked and evidence.
- A scenario passes only with an end-to-end observation through the app's ordinary entry points; unit tests are supporting evidence, never a substitute.
- Any Fail is filed as a `harness:qa` GitHub issue (one per failed requirement/scenario) with the `Harness-Dedupe: qa/geotagging-reliability/<key>` marker; if `gh` is unavailable, write `issue-<key>.md` via `harness-issue.sh --payload-file` and report the manual command.
- Missing expected behavior returns to spec; a failed requirement is a candidate for `harness-bug`.

## Open decisions

| ID  | Decision                             | Impact | Blocks approval             | Consequence / recommendation                                                                                                       |
| --- | ------------------------------------ | ------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| D1  | Design binding (resolved 2026-12-04) | 4/5    | No — resolved               | `DESIGN.md` § Geotagging reliability (TIM-18) added at SHA-256 `fc8b8ad1…`; this workflow binds it.                                |
| D2  | Seeded test accounts                 | 4/5    | No — execution prerequisite | DB migrated (33 migrations applied, latest `0031`). Still need member/admin/owner accounts or credentials before journeys can run. |
| D3  | Graphify                             | 2/5    | No                          | Install MSVC Build Tools / compatible Python to enable graph recall, or accept local search. Recorded failure is environmental.    |

## Approval

This workflow is a draft revision. The design binding changed on 2026-12-04 (D1 resolved), so the earlier approval of SHA-256 `9d718963…` is superseded. Approve the current revision of `.harness/geotagging-reliability/workflow.md` at the SHA-256 the presenter displays before execution.
