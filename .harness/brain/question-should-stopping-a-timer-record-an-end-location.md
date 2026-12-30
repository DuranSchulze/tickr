---
id: question-should-stopping-a-timer-record-an-end-location
type: question
status: active
confidence: medium
scope: geotagging
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: geotagging,open-question
refs: src/components/time-tracker/dashboard/hooks/useTrackerMutations.ts, src/lib/server/tracker/location-history.server.ts
---

# Should stopping a timer record an end location

Entries store location origin at start only. It is undecided whether stopping or ending a task should refresh or add an end-location observation.

## Evidence

- Noted in the TIM-18 implementation update; not implemented.

## Links

src/components/time-tracker/dashboard/hooks/useTrackerMutations.ts, src/lib/server/tracker/location-history.server.ts
