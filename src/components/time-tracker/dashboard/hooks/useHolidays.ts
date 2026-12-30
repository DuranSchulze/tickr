import { useMemo } from 'react'
import { useQueries } from '@tanstack/react-query'
import { getHolidaysFn } from '#/lib/server/tracker'
import { trackerKeys } from '#/lib/time-tracker/query-keys'
import { useNetworkStatus } from '#/lib/time-tracker/useNetworkStatus'

/** Only label the most recent few years; older history rarely needs it. */
const MAX_YEARS = 3
const HOLIDAY_STALE_MS = 60 * 60 * 1000

/**
 * Holiday names by date key for the given visible days (TIM-24).
 *
 * Fetches whole calendar years so the cache stays stable as more entry pages
 * load. Purely informational: while loading, offline, or on failure it
 * returns an empty map and the tracker works exactly as before.
 */
export function useHolidays(dateKeys: readonly string[]): Map<string, string> {
  const { isOnline } = useNetworkStatus()

  const years = useMemo(() => {
    const unique = new Set<number>()
    for (const key of dateKeys) {
      const year = Number(key.slice(0, 4))
      if (Number.isInteger(year)) unique.add(year)
    }
    return [...unique].sort((a, b) => b - a).slice(0, MAX_YEARS)
  }, [dateKeys])

  const results = useQueries({
    queries: years.map((year) => {
      const startDate = `${year}-01-01`
      const endDate = `${year}-12-31`
      return {
        queryKey: trackerKeys.holidays(startDate, endDate),
        queryFn: () => getHolidaysFn({ data: { startDate, endDate } }),
        staleTime: HOLIDAY_STALE_MS,
        gcTime: HOLIDAY_STALE_MS * 6,
        retry: 1,
        enabled: isOnline,
      }
    }),
  })

  const dataKey = results.map((result) => result.dataUpdatedAt).join('|')
  return useMemo(() => {
    const byDate = new Map<string, string>()
    for (const result of results) {
      for (const holiday of result.data ?? []) {
        byDate.set(holiday.date, holiday.name)
      }
    }
    return byDate
    // `results` is a new array every render; rebuild only when data changes.
  }, [dataKey])
}
