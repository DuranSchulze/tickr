---
id: decision-reuse-prefetched-device-fix-at-entry-creation
type: decision
status: active
confidence: high
scope: geotagging
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: geotagging,location,performance
refs: src/lib/time-tracker/device-location.ts, src/components/time-tracker/dashboard/hooks/useTrackerMutations.ts
---

# Reuse prefetched device fix at entry creation

Timer start and manual entry creation reuse the most recent device geolocation fix captured within 90 seconds via resolveEntryDeviceLocation, falling back to a live capture only when no fresh fix exists.

## Evidence

- User asked for location to be prefetched and reused at creation and ending; implemented and unit-tested.

## Links

src/lib/time-tracker/device-location.ts, src/components/time-tracker/dashboard/hooks/useTrackerMutations.ts
