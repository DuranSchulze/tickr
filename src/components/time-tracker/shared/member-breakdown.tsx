import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'

const PAGE_SIZE = 10
type SortKey =
  | 'totalSeconds'
  | 'billableSeconds'
  | 'billableAmount'
  | 'entryCount'

export function SortButton({
  label,
  sortKey,
  currentKey,
  ascending,
  onSort,
}: {
  label: string
  sortKey: SortKey
  currentKey: SortKey
  ascending: boolean
  onSort: (key: SortKey) => void
}) {
  const active = currentKey === sortKey
  return (
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold uppercase tracking-wide text-smoke hover:text-foreground"
    >
      {label}
      {active ? (
        ascending ? (
          <ChevronUp className="size-3" />
        ) : (
          <ChevronDown className="size-3" />
        )
      ) : (
        <ChevronDown className="size-3 opacity-30" />
      )}
    </button>
  )
}

export function useMemberBreakdown<T extends Record<SortKey, number>>(
  members: T[],
) {
  const [sortKey, setSortKey] = useState<SortKey>('totalSeconds')
  const [ascending, setAscending] = useState(false)
  const [page, setPage] = useState(1)

  function handleSort(key: SortKey) {
    if (sortKey === key) {
      setAscending((a) => !a)
    } else {
      setSortKey(key)
      setAscending(false)
    }
    setPage(1)
  }

  const sorted = members.toSorted((a, b) => {
    const diff = a[sortKey] - b[sortKey]
    return ascending ? diff : -diff
  })

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE))
  const paginated = sorted.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  return {
    page,
    setPage,
    totalPages,
    paginated,
    sortProps: { currentKey: sortKey, ascending, onSort: handleSort },
  }
}
