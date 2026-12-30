import { isAuthorizedCronRequest } from '#/lib/server/cron-request.server'
import { createFileRoute } from '@tanstack/react-router'
import { recomputeQueuedLeaderboardDays } from '#/lib/server/tracker/leaderboard-rollups.server'

/**
 * Repairs the logging-reward rollup (TIM-1): recomputes local days whose
 * refresh failed during an entry write and were left in
 * `pending_leaderboard_rollups`.
 */
export async function handleLeaderboardRollupsCron(request: Request) {
  if (!isAuthorizedCronRequest(request)) {
    return new Response('Unauthorized', { status: 401 })
  }
  try {
    const result = await recomputeQueuedLeaderboardDays()
    console.info('[cron/leaderboard-rollups]', JSON.stringify(result))
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error(
      '[cron/leaderboard-rollups] Run failed.',
      error instanceof Error ? error.message : error,
    )
    return Response.json(
      { error: 'Leaderboard rollup repair failed' },
      { status: 500 },
    )
  }
}

export const Route = createFileRoute('/api/cron/leaderboard-rollups')({
  server: {
    handlers: {
      GET: ({ request }) => handleLeaderboardRollupsCron(request),
      POST: ({ request }) => handleLeaderboardRollupsCron(request),
    },
  },
})
