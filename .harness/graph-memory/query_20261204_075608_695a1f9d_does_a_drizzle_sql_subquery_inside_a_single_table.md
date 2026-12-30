---
type: 'query'
date: '2026-12-04T07:56:08.337374+00:00'
question: 'Does a drizzle sql subquery inside a single-table select render qualified column names?'
contributor: 'graphify'
outcome: 'corrected'
source_nodes: ['entryTagIds', 'getPaginatedEntries']
---

# Q: Does a drizzle sql subquery inside a single-table select render qualified column names?

## Answer

No: columns render bare ("id"); qualify with ${table}.${sql.identifier(name)}

## Outcome

- Signal: corrected

## Source Nodes

- entryTagIds
- getPaginatedEntries
