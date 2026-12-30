---
type: 'query'
date: '2026-12-03T04:09:06.675786+00:00'
question: 'offline queue replay client_mutation_id sync status'
contributor: 'graphify'
outcome: 'useful'
source_nodes:
  [
    'replayQueue()',
    'OfflineSyncCoordinator()',
    'offline-store.ts',
    'offline-replay.ts',
  ]
---

# Q: offline queue replay client_mutation_id sync status

## Answer

Replay lives in replayQueue (offline-replay.ts) and OfflineSyncCoordinator.tsx; queue state is offline-store.ts; clientMutationId is the queue item id.

## Outcome

- Signal: useful

## Source Nodes

- replayQueue()
- OfflineSyncCoordinator()
- offline-store.ts
- offline-replay.ts
