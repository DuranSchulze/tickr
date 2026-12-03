import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useCallback, useMemo } from 'react'
import { TimesheetScreen } from '#/components/time-tracker/timesheet/TimesheetScreen'
import { Button } from '#/components/ui/button'
import { getTimesheetFn } from '#/lib/server/tracker'
import { fetchFreshWorkspaceAuthorization } from '#/lib/time-tracker/workspace-authorization'
import { trackerKeys } from '#/lib/time-tracker/query-keys'
import { isValidDateKey } from '#/lib/time-tracker/timesheet'

export type TimesheetSearch = {
  weekStart?: string
  memberId?: string
  departmentId?: string
  q?: string
  page?: number
  pageSize?: number
}

function parsePositiveNumber(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isInteger(parsed) && parsed >= 1 ? parsed : undefined
}

export const Route = createFileRoute('/app/timesheet')({
  validateSearch: (search: Record<string, unknown>): TimesheetSearch => ({
    weekStart: isValidDateKey(search.weekStart) ? search.weekStart : undefined,
    memberId: typeof search.memberId === 'string' ? search.memberId : undefined,
    departmentId:
      typeof search.departmentId === 'string' ? search.departmentId : undefined,
    q:
      typeof search.q === 'string' && search.q.trim().length > 0
        ? search.q.trim().slice(0, 120)
        : undefined,
    page: parsePositiveNumber(search.page),
    pageSize: parsePositiveNumber(search.pageSize),
  }),
  loaderDeps: ({ search }) => search,
  beforeLoad: async ({ context }) => {
    if (!context.offlineSnapshot) {
      await fetchFreshWorkspaceAuthorization(context.queryClient)
    }
  },
  loader: async ({ context, deps }) => {
    const queryKey = trackerKeys.timesheet(deps)
    if (context.offlineSnapshot) {
      type Timesheet = Awaited<ReturnType<typeof getTimesheetFn>>
      const { memberId, workspace } = context.offlineSnapshot.data
      const isOwnView =
        (!deps.memberId || deps.memberId === memberId) &&
        !deps.departmentId &&
        !deps.q
      const ownQuery = { ...deps, memberId }
      const cached = isOwnView
        ? (context.queryClient.getQueryData<Timesheet>(queryKey) ??
          context.queryClient.getQueryData<Timesheet>(
            trackerKeys.timesheet(ownQuery),
          ))
        : undefined
      const timesheet =
        cached?.viewer?.workspaceId === workspace.id &&
        cached.viewer.memberId === memberId
          ? cached
          : undefined
      if (!timesheet)
        throw new Error('This timesheet week is not saved offline.')
      return { timesheet }
    }
    const timesheet = await context.queryClient.ensureQueryData({
      queryKey,
      queryFn: () => getTimesheetFn({ data: deps }),
      staleTime: 30_000,
    })
    return { timesheet }
  },
  staleTime: 30_000,
  component: TimesheetRoute,
  errorComponent: ({ reset }) => (
    <div className="mx-auto grid max-w-lg gap-4 rounded-xl bg-eggshell p-6 text-center shadow-[var(--shadow-whisper)]">
      <div>
        <p className="m-0 text-sm font-semibold text-destructive">
          Timesheet unavailable
        </p>
        <h1 className="m-0 mt-1 font-display text-heading-sm text-foreground">
          We couldn&apos;t load this week
        </h1>
        <p className="m-0 mt-2 text-sm text-smoke">
          Check your connection and try loading the timesheet again.
        </p>
      </div>
      <Button type="button" onClick={reset} className="mx-auto">
        Try again
      </Button>
    </div>
  ),
})

function TimesheetRoute() {
  const { timesheet } = Route.useLoaderData()
  const search = Route.useSearch()
  const navigate = useNavigate()
  const query = useMemo(
    () => ({
      weekStart: search.weekStart,
      memberId: search.memberId,
      departmentId: search.departmentId,
      q: search.q,
      page: search.page,
      pageSize: search.pageSize,
    }),
    [
      search.weekStart,
      search.memberId,
      search.departmentId,
      search.q,
      search.page,
      search.pageSize,
    ],
  )

  const changeQuery = useCallback(
    (updates: Partial<TimesheetSearch>) => {
      void navigate({
        to: '/app/timesheet',
        search: (previous) => ({ ...previous, ...updates }),
      })
    },
    [navigate],
  )

  return (
    <TimesheetScreen
      initialData={timesheet}
      query={query}
      onChangeQuery={changeQuery}
    />
  )
}
