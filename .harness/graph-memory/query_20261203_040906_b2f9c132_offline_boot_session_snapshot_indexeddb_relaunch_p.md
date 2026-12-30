---
type: 'query'
date: '2026-12-03T04:09:06.675837+00:00'
question: 'offline boot session snapshot IndexedDB relaunch pending entry restart'
contributor: 'graphify'
outcome: 'useful'
source_nodes:
  [
    'bootFromSnapshot()',
    'offline-boot.ts',
    'SnapshotState',
    'offline-cache.ts',
    'pending-entries.ts',
  ]
---

# Q: offline boot session snapshot IndexedDB relaunch pending entry restart

## Answer

Offline boot is bootFromSnapshot in offline-boot.ts; the snapshot and grace check are loadAppSnapshot/SnapshotState in offline-cache.ts; pending display copies are pending-entries.ts.

## Outcome

- Signal: useful

## Source Nodes

- bootFromSnapshot()
- offline-boot.ts
- SnapshotState
- offline-cache.ts
- pending-entries.ts
