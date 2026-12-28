---
id: decision-standardize-location-confidence-labels
type: decision
status: active
confidence: high
scope: geotagging
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: geotagging,ui,copy
refs: src/components/time-tracker/LocationBadge.tsx, src/components/time-tracker/dashboard/EntryOriginSection.tsx, src/components/time-tracker/dashboard/EntryLocationMap.tsx, src/components/time-tracker/dashboard/TimerPanel.tsx
---

# Standardize location confidence labels

Location estimates use Device estimate, Network estimate, or Unavailable consistently across the badge, entry origin, entry map, and timer status; source is stated in text, not colour alone.

## Evidence

- Follow-up aligned labels after QA noted Device GPS and approximate wording; unit tests updated and pass.

## Links

src/components/time-tracker/LocationBadge.tsx, src/components/time-tracker/dashboard/EntryOriginSection.tsx, src/components/time-tracker/dashboard/EntryLocationMap.tsx, src/components/time-tracker/dashboard/TimerPanel.tsx
