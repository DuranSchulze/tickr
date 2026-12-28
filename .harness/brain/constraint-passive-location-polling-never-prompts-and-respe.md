---
id: constraint-passive-location-polling-never-prompts-and-respe
type: constraint
status: active
confidence: high
scope: geotagging
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: geotagging,privacy,policy
refs: src/hooks/useMyLocation.ts, src/components/time-tracker/LocationBadge.tsx, src/components/time-tracker/dashboard/TimeTrackerDashboard.tsx, src/components/time-tracker/screens/LocationHistoryScreen/LocationHistoryScreen.tsx
---

# Passive location polling never prompts and respects policy

Passive location polling (useMyLocation) must not trigger a permission prompt: it reads a device fix only when permission is already granted, and the badge and poll render only when the workspace has locationTrackingEnabled. Only an explicit Refresh may request a fresh device fix.

## Evidence

- REQ-4 follow-up added enabled gating and onlyWhenGranted polling.

## Links

src/hooks/useMyLocation.ts, src/components/time-tracker/LocationBadge.tsx, src/components/time-tracker/dashboard/TimeTrackerDashboard.tsx, src/components/time-tracker/screens/LocationHistoryScreen/LocationHistoryScreen.tsx
