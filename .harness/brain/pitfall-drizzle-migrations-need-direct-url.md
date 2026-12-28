---
id: pitfall-drizzle-migrations-need-direct-url
type: pitfall
status: active
confidence: high
scope: database
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: database,migrations,env
refs: drizzle.config.ts
---

# Drizzle migrations need DIRECT_URL

drizzle.config.ts reads DIRECT_URL, which may be unset in local .env.local; supply DIRECT_URL from DATABASE_URL for the migration process and confirm pending migrations are additive before running.

## Evidence

- DIRECT_URL was empty, so the migration run set it from DATABASE_URL.

## Links

drizzle.config.ts
