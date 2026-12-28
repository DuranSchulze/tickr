---
type: 'query'
date: '2026-12-04T04:27:09.719916+00:00'
question: 'Which writers and settings feed the leaderboard daily rollup?'
contributor: 'graphify'
outcome: 'useful'
source_nodes:
  ['safeRefreshLeaderboardForEntries()', 'rebuildWorkspaceLeaderboardDays()']
---

# Q: Which writers and settings feed the leaderboard daily rollup?

## Answer

manual-entries and timer writers plus updateWorkspaceSettings (timezone) and setDailyLeave; all hooked in TIM-1 execute

## Outcome

- Signal: useful

## Source Nodes

- safeRefreshLeaderboardForEntries()
- rebuildWorkspaceLeaderboardDays()
