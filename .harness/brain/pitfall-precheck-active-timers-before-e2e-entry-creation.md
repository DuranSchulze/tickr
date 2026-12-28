---
id: pitfall-precheck-active-timers-before-e2e-entry-creation
type: pitfall
status: active
confidence: high
scope: testing
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: testing,e2e,data-safety
refs: src/db/schema.ts
---

# Precheck active timers before E2E entry creation

The available account and workspace contain real data and may have an open timer; E2E entry creation must precheck time_entries for an open row (ended_at is null) and abort rather than mutate real records.

## Evidence

- The E2E precheck found an active timer and aborted without creating anything.

## Links

src/db/schema.ts
