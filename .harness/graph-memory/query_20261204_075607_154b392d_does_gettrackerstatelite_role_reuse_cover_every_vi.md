---
type: 'query'
date: '2026-12-04T07:56:07.291402+00:00'
question: "Does getTrackerStateLite role reuse cover every visible member's role?"
contributor: 'graphify'
outcome: 'useful'
source_nodes: ['loadTrackerCatalogs', 'getTrackerStateLite']
---

# Q: Does getTrackerStateLite role reuse cover every visible member's role?

## Answer

Yes: loadTrackerCatalogs returns all workspace roles when members.view or catalogs.view, else only the caller's role and the caller is the only visible member

## Outcome

- Signal: useful

## Source Nodes

- loadTrackerCatalogs
- getTrackerStateLite
