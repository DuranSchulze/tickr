---
id: preference-migrations-must-be-non-destructive
type: preference
status: active
confidence: high
scope: database
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: database,migrations,safety
refs: drizzle.config.ts, drizzle/
---

# Migrations must be non-destructive

The user requires database migrations to be non-destructive: never delete data or override the existing database. Inspect pending SQL, confirm it is additive, then run.

## Evidence

- User authorized migrations only if no data is deleted or overridden.

## Links

drizzle.config.ts, drizzle/
