---
type: 'query'
date: '2026-12-04T05:52:04.165459+00:00'
question: 'How to QA the app end to end without touching the live DB on this machine?'
contributor: 'graphify'
outcome: 'useful'
source_nodes: ['LeaderboardDrawer()']
---

# Q: How to QA the app end to end without touching the live DB on this machine?

## Answer

Docker/WSL unavailable; run PGlite via @electric-sql/pglite-socket (with pg_trgm) in scratch, apply drizzle SQL in journal order, start vite dev on 3100 with DATABASE_DRIVER=pg; dismiss the missing-weekday prompt and retry clicks until hydration

## Outcome

- Signal: useful

## Source Nodes

- LeaderboardDrawer()
