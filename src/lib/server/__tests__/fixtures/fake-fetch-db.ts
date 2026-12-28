/**
 * A recording stand-in for `#/db` used by the read-path fetch-cost tests
 * (.harness/database-fetching REQ-6).
 *
 * It does not evaluate WHERE clauses. Each test seeds `source` with the rows
 * the real query would return for that call, and the fake narrows them to
 * the requested projection, resolves joins from their `eq(left, right)`
 * condition, and applies `.limit()`. Every awaited statement is recorded with
 * its table, its projection keys, the bytes it returned, and its dependency
 * wave (statements issued before any earlier statement resolved share a
 * wave; on Neon HTTP each statement is still its own round trip).
 */
import {
  Column,
  SQL,
  Table,
  getTableColumns,
  getTableName,
  is,
} from 'drizzle-orm'

export type Row = Record<string, unknown>

export type Statement = {
  table: string
  /** Projection keys, or '*' for a bare `select()`. */
  fields: string[] | '*'
  /** For object fields (`entry: timeEntries`), the table that was expanded. */
  expanded: Record<string, string>
  /** For nested partial objects (`entry: { id, … }`), their keys. */
  nested: Record<string, string[]>
  joins: string[]
  wave: number
  rowCount: number
  bytes: number
}

type SqlResolver = (ctx: Record<string, Row>) => unknown
type AggregateResolver = () => unknown

export type FakeDbState = {
  source: Record<string, Row[]>
  /** Per-row SQL expressions keyed by projection key (e.g. `tagIds`). */
  sqlFields: Record<string, SqlResolver>
  /** Aggregate SQL expressions (e.g. `c`, `count`); collapse to one row. */
  aggregates: Record<string, AggregateResolver>
  statements: Statement[]
  resolvedWaves: number
}

export function createFakeDbState(): FakeDbState {
  return {
    source: {},
    sqlFields: {},
    aggregates: {},
    statements: [],
    resolvedWaves: 0,
  }
}

export function resetFakeDb(state: FakeDbState) {
  state.source = {}
  state.sqlFields = {}
  state.aggregates = {}
  state.statements = []
  state.resolvedWaves = 0
}

function columnKey(column: Column) {
  const table = column.table
  const entry = Object.entries(getTableColumns(table)).find(
    ([, c]) => c === column,
  )
  if (!entry) throw new Error(`Unknown column ${column.name}`)
  return { table: getTableName(table), key: entry[0] }
}

function eqColumns(condition: unknown): [Column, Column] | null {
  if (!is(condition, SQL)) return null
  const cols = condition.queryChunks.filter((c): c is Column => is(c, Column))
  return cols.length === 2 ? [cols[0], cols[1]] : null
}

export function createFakeDb(state: FakeDbState) {
  function select(fields?: Record<string, unknown>) {
    const wave = state.resolvedWaves + 1
    let baseTable = ''
    const joins: {
      table: string
      on: [Column, Column] | null
      kind: 'left' | 'inner'
    }[] = []
    let limit: number | null = null

    function run(): Row[] {
      const base = state.source[baseTable] ?? []
      const contexts: Record<string, Row>[] = []
      for (const row of base) {
        const ctx: Record<string, Row> = { [baseTable]: row }
        let keep = true
        for (const join of joins) {
          const candidates = state.source[join.table] ?? []
          let match: Row | undefined
          if (join.on) {
            const [a, b] = join.on.map(columnKey)
            const [local, remote] = a.table === join.table ? [b, a] : [a, b]
            const value = ctx[local.table]?.[local.key]
            match = candidates.find((r) => r[remote.key] === value)
          }
          if (match) ctx[join.table] = match
          else if (join.kind === 'inner') keep = false
        }
        if (keep) contexts.push(ctx)
      }

      const keys = fields ? Object.keys(fields) : null
      const isAggregate =
        keys != null &&
        keys.length > 0 &&
        keys.every((k) => k in state.aggregates)
      if (isAggregate) {
        return [Object.fromEntries(keys.map((k) => [k, state.aggregates[k]()]))]
      }

      const project = (
        shape: Record<string, unknown>,
        ctx: Record<string, Row>,
      ): Row => {
        const out: Row = {}
        for (const [key, value] of Object.entries(shape)) {
          if (is(value, Table)) {
            const t = getTableName(value)
            out[key] = ctx[t] ? { ...ctx[t] } : null
          } else if (is(value, Column)) {
            const { table, key: col } = columnKey(value)
            out[key] = ctx[table]?.[col] ?? null
          } else if (key in state.sqlFields) {
            out[key] = state.sqlFields[key](ctx)
          } else if (value && typeof value === 'object' && !is(value, SQL)) {
            out[key] = project(value as Record<string, unknown>, ctx)
          } else {
            throw new Error(`No resolver for SQL field "${key}"`)
          }
        }
        return out
      }

      let rows = contexts.map((ctx) =>
        fields ? project(fields, ctx) : { ...ctx[baseTable] },
      )
      if (limit != null) rows = rows.slice(0, limit)
      return rows
    }

    const chain = {
      from(table: Table) {
        baseTable = getTableName(table)
        return chain
      },
      leftJoin(table: Table, on: unknown) {
        joins.push({
          table: getTableName(table),
          on: eqColumns(on),
          kind: 'left',
        })
        return chain
      },
      innerJoin(table: Table, on: unknown) {
        joins.push({
          table: getTableName(table),
          on: eqColumns(on),
          kind: 'inner',
        })
        return chain
      },
      where: () => chain,
      orderBy: () => chain,
      groupBy: () => chain,
      offset: () => chain,
      limit(n: number) {
        limit = n
        return chain
      },
      then<T>(onFulfilled: (rows: Row[]) => T, onRejected?: (e: unknown) => T) {
        try {
          const rows = run()
          const expanded: Record<string, string> = {}
          const nested: Record<string, string[]> = {}
          if (fields) {
            for (const [k, v] of Object.entries(fields)) {
              if (is(v, Table)) expanded[k] = getTableName(v)
              else if (
                v &&
                typeof v === 'object' &&
                !is(v, Column) &&
                !is(v, SQL)
              )
                nested[k] = Object.keys(v)
            }
          }
          state.statements.push({
            table: baseTable,
            fields: fields ? Object.keys(fields) : '*',
            expanded,
            nested,
            joins: joins.map((j) => j.table),
            wave,
            rowCount: rows.length,
            bytes: JSON.stringify(rows).length,
          })
          state.resolvedWaves = Math.max(state.resolvedWaves, wave)
          return Promise.resolve(rows).then(onFulfilled, onRejected)
        } catch (e) {
          return Promise.reject(e).then(onFulfilled, onRejected)
        }
      },
    }
    return chain
  }

  return { select }
}

export function summarize(state: FakeDbState) {
  return {
    statements: state.statements.length,
    waves: new Set(state.statements.map((s) => s.wave)).size,
    fetchedBytes: state.statements.reduce((sum, s) => sum + s.bytes, 0),
  }
}
