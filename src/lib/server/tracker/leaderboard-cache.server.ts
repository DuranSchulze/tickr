/**
 * Per-process cache of logging-reward standings (TIM-1).
 *
 * Best effort only: on serverless or multi-container hosting each instance
 * holds its own copy, and invalidation reaches only the instance that handled
 * the write. The TTL bounds staleness everywhere else, and the table read must
 * meet the cold-latency target without this cache.
 *
 * Holds workspace standings, never a per-viewer response: `you` is derived on
 * every request so one member can never see another member's standing.
 */
export const LEADERBOARD_CACHE_TTL_MS = 60_000

type CacheEntry<T> = { value: T; expiresAt: number }

const cache = new Map<string, CacheEntry<unknown>>()

export function leaderboardCacheKey(parts: {
  workspaceId: string
  periodStart: string
  periodEnd: string
  timezone: string
  expectedDailyHours: number
  payrollCutoffDays: number[]
  formula: string
}) {
  return [
    parts.workspaceId,
    parts.formula,
    parts.periodStart,
    parts.periodEnd,
    parts.timezone,
    parts.expectedDailyHours,
    [...parts.payrollCutoffDays].sort((a, b) => a - b).join(','),
  ].join('|')
}

export function readLeaderboardCache<T>(key: string, now = Date.now()) {
  const entry = cache.get(key)
  if (!entry) return null
  if (entry.expiresAt <= now) {
    cache.delete(key)
    return null
  }
  return entry.value as T
}

export function writeLeaderboardCache<T>(
  key: string,
  value: T,
  now = Date.now(),
) {
  cache.set(key, { value, expiresAt: now + LEADERBOARD_CACHE_TTL_MS })
}

/** Drop every cached standing for a workspace on this instance. */
export function invalidateLeaderboardCache(workspaceId: string) {
  const prefix = `${workspaceId}|`
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key)
  }
}

/** Test helper. */
export function clearLeaderboardCache() {
  cache.clear()
}
