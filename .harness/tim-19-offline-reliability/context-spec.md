# TIM-19 · Offline time tracking reliability

Draft revision 1 · Harness spec · 2026-12-03

## Work item and evidence

Maki TimeTrackly TIM-19, “(Trackly) adding offline feature,” is In Progress. Its original description reports buggy behavior without identifying a failing action or platform. The updated ticket asks for browser coverage of offline boot, capture, timesheet access, reconnect, review, and sign-out, plus an Android relaunch smoke test.

The baseline is `staging` at `a444544`, which includes the offline implementation from PR #31 (`7779a05`). The original offline work item's spec and execution record are available in Git at `a444544:.harness/offline-mode/context-spec.md` and `a444544:.harness/offline-mode/execution.md`. This follow-up uses the original requirement IDs for the corresponding behavior and preserves the working-tree deletions of those historical files.

| Evidence                                                   | Observed result                                                                                                                                                                              |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Focused Vitest run on Windows with Node 22.17.0            | Pass. 51 tests across offline cache, store, replay, wipe, task sync, and server configuration.                                                                                               |
| Prior Chromium production-build run on a synthetic account | Pass for offline priming and tracker reload without an onboarding redirect. The run observed 488 ms and found no user data in the cached shell. This timing is a historical result.          |
| Browser capture, timesheet, reconnect, and manual QA       | Pending. The earlier capture locator matched a hidden mobile input and was corrected without a rerun. A dedicated database was unavailable in the current workspace.                         |
| Android relaunch                                           | Pending for this revision. [Android QA notes](../../mobile/offline-boot-qa.md) describe an isolated emulator profile. Confirm the fixture is compatible with current source before using it. |

## Users and scope

The primary user is a signed-in member whose connection drops during work. The member must be able to resume the tracker, see whether their time is saved locally, and trust that accepted records appear once after reconnecting. Payroll depends on the captured times and shared-device users depend on isolation between accounts.

Verify and fix reproducible regressions in the existing web tracker and its behavior inside the current Android shell. Cover tracker and own-timesheet access, cached selections, offline timer and manual capture, queue persistence, reconnect and review, and sign-out. Exclude offline editing of synced entries, team or admin data, analytics functionality offline, new platform support, Android shell redesign, and production rollout.

## User journeys

- **Connection drops after an online visit.** The member opens the tracker, goes offline, starts and stops a timer, and adds a manual entry with cached selections. After a reload they can still see the local entries and open their own timesheet.
- **Connection returns.** The member may be on the timesheet when the server becomes reachable. The queue resumes for the authenticated owner and shows the outcome. A lost response or retry leaves one server row for each accepted entry.
- **A write or sync fails.** A local storage failure preserves the draft and makes the failure visible. A transient network failure retains the queue. A server rejection moves the item and any blocked dependents into review while unrelated eligible items can proceed.
- **Session is missing, expired, or revoked.** Offline access requires a usable snapshot. A server authorization rejection is honored. Reauthentication resumes replay only for the original owner. Signing out clears local offline data and prevents the next account from seeing it.

## Requirements and acceptance criteria

### [REQ-1] Durable offline capture

Prime the tracker online with a synthetic member and cached catalog selections. While disconnected, complete a timer entry and save a manual entry. Reload and confirm both remain visible as pending, with their original timestamps and selections. Simulate an offline storage write failure and confirm the draft remains available to retry and the app shows the failed save. Preserve legacy queue migration coverage in [offline-store.test.ts](../../src/lib/time-tracker/offline-store.test.ts).

### [REQ-2] Idempotent replay

Reconnect and verify one server entry per accepted capture, with matching owner, timestamps, and selections. Simulate a committed write whose response is lost, then retry the same `client_mutation_id`. The server still has one row for that mutation. Retain regression coverage for concurrent drains and retries in [offline-replay.test.ts](../../src/lib/time-tracker/offline-replay.test.ts).

### [REQ-3] Visible recovery from server rejection

Cause a queued timer start to be rejected and verify that the rejected action and its dependent stop are visible for review, with the rejection reason. Confirm that an unrelated eligible item can sync. Verify that Retry honors the same mutation identity and that Discard requires confirmation.

### [REQ-4] Reconnect away from the tracker

With queued work, reconnect while on the own-timesheet screen. A failed reachability check leaves the work queued. A successful check and a valid session for that owner allow replay without returning to the tracker. The root-mounted `OfflineSyncCoordinator` and `replayQueue` are the existing entry points.

### [REQ-5] Accurate sync status

Confirm the status indicates offline and queued work after capture and reload. On reconnection, verify it reflects outstanding work and reports synced only after successful acknowledgement. A rejected or blocked item remains discoverable through the review state.

### [REQ-6] Offline startup and service worker

Within configured grace, reload the primed tracker offline. It opens without redirecting to onboarding. Repeat without a snapshot or with an expired snapshot and verify the reconnect or sign-in gate. Check that the cached shell contains no member payload and that server-function responses are absent from Cache Storage. When a service worker update is available during replay, verify the update prompt defers activation until replay releases its lock. See `bootFromSnapshot` in [offline-boot.ts](../../src/lib/time-tracker/offline-boot.ts) and [sw.js](../../public/sw.js).

### [REQ-7] Supported offline reads

From the offline tracker, navigate to the signed-in member's own timesheet and confirm cached entries render. Confirm cached selections are usable for capture. Open analytics and verify the “Online required” state.

### [REQ-8] Shared-device sign-out

With cached data and pending work, exercise the existing sign-out confirmation using a synthetic account. After sign-out, reload while offline and verify that the old tracker session, cached entries, and queue are inaccessible. Sign in as a second account and verify it cannot read or replay the first account's data. See [offline-wipe.test.ts](../../src/lib/time-tracker/offline-wipe.test.ts).

### [REQ-9] Online and Android compatibility

Smoke-test online timer start and stop, manual entry creation, and timesheet reads on the same revision. In an isolated Android emulator profile, prime the web build while online, force-stop, disconnect, relaunch, and verify the cached tracker opens with its offline status. Record the Android and WebView versions and the build under test.

## Verification and dependencies

- Run `pnpm build` and start `.output/server/index.mjs` with a migrated, dedicated test database and the app's test auth configuration. Run `pnpm test:e2e` with `E2E_BASE_URL`, `E2E_DATABASE_URL`, and `E2E_DATABASE_HOST_PREFIX` pointing to that app and database. The [browser runner](../../e2e/offline.e2e.ts) seeds synthetic data. Confirm the app and fixture use the same isolated database.
- The browser runner covers the main journey. Record additional acceptance checks using automated or manual scenarios as appropriate. For each result, record requirement ID, revision, environment, steps, expected and actual behavior, and Pass, Fail, Blocked, or Skipped. Include captured times and resulting row counts for replay cases.
- Preserve the existing grace configuration, queue owner and encryption boundaries, and rollout flags. The original rollout requirement is a compatibility constraint for this follow-up.

## Open questions

| Question                                                                      | Impact | Blocks approval | Recommended handling                                                                                                                                  |
| ----------------------------------------------------------------------------- | ------ | --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| What did the member do when the reported bug occurred, and on which platform? | 4/5    | No              | Run the acceptance matrix and capture the original reporter's steps if available. Without them, a passing run leaves the original report unconfirmed. |
| Which migrated test database and Android emulator will be available?          | 4/5    | No              | Use a dedicated synthetic environment. Missing infrastructure blocks the affected verification and leaves those results pending.                      |

Draft review checked requirement coverage against TIM-19, testability, session and recovery states, and scope. Approval is pending.
