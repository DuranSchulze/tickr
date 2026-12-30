# Trackly time-entry geotagging reliability

**Draft for approval** · 2026-12-02 · Repository baseline `7c67182`

## Context and scope

[TimeTrackly TIM-18](https://maki.buildvault.live/dashboard/workspace/hzB265bPLMi4hy2sBEOSV292NpTjzyOz/project/e9ljv0ax8mt59wxwdh41aq47/task/vrtiydi2bhvuv50a3jhulhdo) and the geotagging audit are the intake. Members need time entries to save regardless of location availability. Members and authorized workspace reviewers need to understand where a location estimate came from, when it was captured, and what event it describes.

This work covers timer start, manual entry creation, offline replay, historical refresh, badges, maps, location history, and managed Android foreground validation. Browser activity monitoring, background location, continuous movement tracking, attendance enforcement, and payroll or leaderboard scoring changes are outside scope. Coordinate offline work with TIM-19 and Android testing with TIM-21.

## Current behavior and evidence

- `captureDeviceLocation` in `src/lib/time-tracker/device-location.ts` tries high accuracy and then lower accuracy. It can return a cached fix with an accuracy radius.
- `refreshOwnEntryLocation` and `attachOwnEntryOrigin` in `src/lib/server/tracker/location-history.server.ts` update origin fields on the entry. `deviceOriginFields` in `src/lib/server/tracker/shared/origin.server.ts` omits the client fix timestamp.
- The offline branches in `useTimerCore` and `useDraftAndEdit` queue time before the device fix resolves. `setOfflineEntryDeviceLocation` in `src/lib/time-tracker/offline-queue.ts` patches the queued item. A fix can arrive after replay has consumed that item.
- `EntryLocationMap` in `src/components/time-tracker/dashboard/EntryLocationMap.tsx` says “GPS” for device fixes. The attachment handler may return “approximate” based on a raw IP alone.
- The prior audit passed 20 targeted location tests and 14 offline replay tests in Windows using Vitest. The replay suite passed after supplying Node a temporary local-storage file. Those checks exercise current behavior. Managed physical-device location and the proposed behaviors below remain unverified.

## Requirements and acceptance

### [REQ-1] Preserve the original observation

Persist the source, observation timestamp, and device accuracy radius when available. Distinguish a timer-start observation from a manual-entry submission observation. Show capture time separately from work time. An authorized refresh adds a separately labeled later observation and preserves the original, including when the original is unavailable. Reverse-geocoding may enrich the label on the same observation.

**Acceptance.** Start a timer at A, then refresh its entry from B the next day. The original stays A with its timestamp and the refresh shows B with the later timestamp. Submit a manual entry for yesterday from B and verify its location is labeled as observed at submission. A stale fix or an implausible timestamp must never masquerade as event-time location. Legacy entries without trustworthy timestamps show “Capture time unknown” and retain their recorded coordinates.

### [REQ-2] Save time and reconcile location independently

Time saves without waiting for location or a geocoding provider. The member can distinguish pending capture, a resolved estimate, and unavailable location. Correlate an accepted fix with the same logical entry before or after sync. Retry without creating duplicate time entries or observations and preserve workspace and member ownership through replay.

**Acceptance.** Invert the order of reconnect and fix completion in offline timer and manual-entry cases. Each saves one entry and attaches the original fix once when available. Force-stop after a fix is durably recorded and verify it survives restart. Force-stop before a fix is acquired and verify time survives, pending resolves, and a later fix is never substituted for the original.

### [REQ-3] Describe location confidence accurately

Use “Device estimate” with the accuracy radius where present, “Network estimate” for a resolved network location, and “Unavailable” when there is no usable estimate. The map, badge, and history use consistent source labels. A missing place name may still leave a usable coordinate estimate. Reverse-geocoding failure leaves coordinates and provenance intact. Network estimates represent the request network, which may be a VPN or gateway.

**Acceptance.** Verify approximate Android permission, unavailable device services, denied permission, provider failure, raw-IP-only response, and VPN results. No raw-IP-only map pin or resolved status appears. Device fixes never claim a specific positioning technology from the accuracy number alone.

### [REQ-4] Respect capture policy and workspace boundaries

Require workspace tracking policy and appropriate device permission for new capture. Passive UI never prompts. Recheck policy and ownership before persisting or attaching a delayed fix. Disable pending capture and discard pending location uploads when policy is off while allowing time to sync. Preserve existing authorized access boundaries for historical records.

**Acceptance.** Disable tracking while capture or replay is pending and verify no new location persists. Verify denied permission and policy-disabled UI do not obstruct saving time. Confirm cross-workspace or wrong-member reads and writes fail and account switching does not replay the prior member’s location.

### [REQ-5] Verify browser and managed Android behavior

Validate the supported browser path and the existing Android Capacitor shell on a managed physical device. Record Android and WebView versions, permission state, scenario, and observed result using synthetic entries.

**Acceptance.** Record results for precise and approximate permission, denial, services off, reconnect while pending, force-stop and relaunch, VPN, and foreground-only behavior. A failed or unrun scenario remains visible in the release evidence.

## Constraints and approval decisions

Preserve existing time, payroll, workspace access, and offline idempotency contracts. Use additive compatibility for legacy location records and never infer a historical timestamp from entry start or migration time.

| Decision                                                                       | Impact | Blocks approval | Recommendation and consequence                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------ | ------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Network fallback after explicit device permission denial                       | 4/5    | Yes             | Show unavailable after refusal. Allow a clearly labeled fallback only when tracking is enabled and a device fix is unavailable for technical reasons. Continuing after refusal could conflict with the user’s expectation.                                                     |
| Visibility of previously stored locations after workspace tracking is disabled | 4/5    | Yes             | Stop new capture and keep existing authorized history visible. If disabling must also hide history, that changes the read contract. Incorrectly assuming visibility could expose history the workspace expected to suppress.                                                   |
| Exact freshness tolerance and treatment of clock skew                          | 3/5    | No              | Start from the client’s existing 30-second cache allowance and verify boundary cases against event time. Classify questionable fixes separately without blocking time saves. Too loose a rule can mislabel earlier locations, while too strict a rule can discard valid fixes. |
