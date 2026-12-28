---
type: 'query'
date: '2026-12-04T03:16:43.801932+00:00'
question: 'Which writers and settings feed the leaderboard daily rollup?'
contributor: 'graphify'
outcome: 'useful'
source_nodes:
  [
    'refreshAnalyticsRollups()',
    'updateWorkspaceSettingsFn',
    'getWorkspaceLeaderboard()',
  ]
---

# Q: Which writers and settings feed the leaderboard daily rollup?

## Answer

manual-entries.server.ts and timer.server.ts call safeRefreshAnalyticsRollups with UTC targets; updateWorkspaceSettings changes timezone; setDailyLeave changes leave

## Outcome

- Signal: useful

## Source Nodes

- refreshAnalyticsRollups()
- updateWorkspaceSettingsFn
- getWorkspaceLeaderboard()
