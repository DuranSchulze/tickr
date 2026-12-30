---
id: pitfall-spawned-dev-server-survives-the-parent-script
type: pitfall
status: active
confidence: high
scope: environment
created: 2026-12-04
updated: 2026-12-04
source: conversation/2026-12-04
tags: dev-server,processes,windows
---

# Spawned dev server survives the parent script

Starting pnpm dev from an automated script can leave the vite child listening on port 3000 after the parent exits; stop the process tree and verify the port is free.

## Evidence

- Observed twice: a node process kept port 3000 after the E2E runner exited.
