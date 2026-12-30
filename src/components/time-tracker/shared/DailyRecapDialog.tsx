import { useRef, useState } from 'react'
import { Link } from '@tanstack/react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlarmClock, CalendarCheck, CalendarPlus, Sunrise } from 'lucide-react'
import { Button } from '#/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select'
import { getDailyRecapFn, setDailyLeaveFn } from '#/lib/server/daily-recap'
import { MissingWeekdayDialog } from './MissingWeekdayDialog'
import { DAILY_STATUS_LABELS } from '#/lib/time-tracker/daily-report'
import { LEAVE_TYPES, LEAVE_TYPE_LABELS } from '#/lib/time-tracker/leave'
import type { LeaveType } from '#/lib/time-tracker/leave'
import { trackerKeys } from '#/lib/time-tracker/query-keys'
import { useNetworkStatus } from '#/lib/time-tracker/useNetworkStatus'

type Recap = NonNullable<Awaited<ReturnType<typeof getDailyRecapFn>>>

/** The recap date the member already closed, so it shows once per day. */
function seenKey(workspaceId: string, userId: string) {
  return `trackly_daily_recap:${workspaceId}:${userId}`
}
/** The last Monday-Friday closed here, so the N/A prompt never repeats it. */
function seenWeekdayKey(workspaceId: string, userId: string) {
  return `${seenKey(workspaceId, userId)}:weekday`
}
function readStorage(key: string) {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function writeStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value)
  } catch {
    // Without storage the check-in may show again; that is harmless.
  }
}

function greeting() {
  const hour = new Date().getHours()
  return hour < 12
    ? 'Good morning'
    : hour < 18
      ? 'Good afternoon'
      : 'Good evening'
}

const dayNameFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC',
  weekday: 'long',
  month: 'short',
  day: 'numeric',
})

function dayName(recap: Recap) {
  return dayNameFormatter.format(new Date(`${recap.date}T12:00:00Z`))
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-stone bg-eggshell px-3 py-2.5">
      <p className="m-0 text-[11px] font-medium uppercase tracking-wide text-smoke">
        {label}
      </p>
      <p className="m-0 mt-0.5 truncate text-sm font-semibold tabular-nums">
        {value}
      </p>
    </div>
  )
}

function RecapBody({ recap }: { recap: Recap }) {
  const progress =
    recap.minimumSeconds > 0
      ? Math.min(
          100,
          Math.round((recap.workedSeconds / recap.minimumSeconds) * 100),
        )
      : 100
  const tone =
    recap.status === 'MET'
      ? 'bg-success'
      : recap.status === 'LEAVE'
        ? 'bg-violet-500'
        : 'bg-warning'
  return (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
          <span className="font-semibold tabular-nums">
            {recap.worked}{' '}
            <span className="font-normal text-smoke">of {recap.minimum}</span>
          </span>
          <span className="text-xs font-medium text-graphite">
            {DAILY_STATUS_LABELS[recap.status]}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label="Logged time against the daily minimum"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress}
          className="h-2 overflow-hidden rounded-full bg-stone"
        >
          <div className={`h-full ${tone}`} style={{ width: `${progress}%` }} />
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Stat
          label="In–out"
          value={
            recap.timeIn && recap.timeOut
              ? `${recap.timeIn}–${recap.timeOut}`
              : '—'
          }
        />
        <Stat label="Billable" value={recap.billable} />
        <Stat label="Entries" value={String(recap.entryCount)} />
      </div>
      {recap.topEntries.length > 0 && (
        <ul className="m-0 list-none divide-y divide-stone rounded-xl border border-stone p-0">
          {recap.topEntries.map((entry, index) => (
            <li
              key={`${entry.description}-${index}`}
              className="flex items-start justify-between gap-3 px-3 py-2"
            >
              <div className="min-w-0">
                <p className="m-0 truncate text-sm">
                  {entry.description || '(no description)'}
                </p>
                {entry.project && (
                  <p className="m-0 truncate text-xs text-smoke">
                    {entry.project}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-xs font-medium tabular-nums text-graphite">
                {entry.duration}
              </span>
            </li>
          ))}
        </ul>
      )}
      {recap.runningCount > 0 && (
        <p className="m-0 flex items-start gap-2 rounded-xl bg-warning/10 px-3 py-2.5 text-xs leading-5 text-warning">
          <AlarmClock className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          A timer from that day is still running and is not counted until you
          stop it.
        </p>
      )}
    </div>
  )
}

/**
 * Morning check-in: shows the member's previous working day once per day
 * when they open the app, and asks whether they were on leave when the day
 * is under the minimum (Mon–Fri expected hours less the break allowance,
 * Saturday's half-day minimum for people who worked the previous Saturday;
 * Sundays and holidays are skipped).
 */
export function DailyRecapDialog({
  workspaceId,
  userId,
}: {
  workspaceId: string
  userId: string
}) {
  const { isOnline } = useNetworkStatus()
  const queryClient = useQueryClient()
  const queryKey = ['daily-recap', workspaceId, userId] as const
  const storageKey = seenKey(workspaceId, userId)
  const [closedDate, setClosedDate] = useState<string | null>(null)
  const [leaveType, setLeaveType] = useState<LeaveType | ''>('')
  const [leaveTypeError, setLeaveTypeError] = useState<string | null>(null)
  const leaveTypeRef = useRef<HTMLButtonElement>(null)
  const recapQuery = useQuery({
    queryKey,
    queryFn: () => getDailyRecapFn({ data: { workspaceId } }),
    enabled: isOnline && typeof window !== 'undefined',
    retry: false,
    staleTime: 5 * 60_000,
  })
  const leave = useMutation({
    mutationFn: (input: {
      date: string
      onLeave: boolean
      leaveType?: LeaveType | null
    }) => setDailyLeaveFn({ data: { workspaceId, userId, ...input } }),
    onSuccess: async (_result, input) => {
      if (!input.onLeave) {
        setLeaveType('')
        setLeaveTypeError(null)
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey }),
        queryClient.invalidateQueries({ queryKey: trackerKeys.timesheets }),
      ])
    },
  })

  const pending = leave.isPending

  const recap = recapQuery.data
  if (!isOnline) return null
  const seen =
    recap &&
    (closedDate === recap.date || readStorage(storageKey) === recap.date)
  if (!recap || seen) {
    // One prompt at a time: once the check-in is closed (or there is none),
    // the missing-weekday N/A prompt may ask about an earlier weekday, e.g.
    // Friday on a Monday whose check-in covered Saturday.
    return recapQuery.isPending ? null : (
      <MissingWeekdayDialog
        workspaceId={workspaceId}
        userId={userId}
        skipDates={[
          recap?.date,
          readStorage(seenWeekdayKey(workspaceId, userId)),
        ]}
      />
    )
  }

  function finish() {
    if (!recap || pending) return
    writeStorage(storageKey, recap.date)
    if (recap.dayKind === 'weekday')
      writeStorage(seenWeekdayKey(workspaceId, userId), recap.date)
    setClosedDate(recap.date)
  }
  function submitLeave() {
    if (!recap || pending) return
    if (!leaveType) {
      setLeaveTypeError('Select Sick Leave or Vacation Leave to continue.')
      leaveTypeRef.current?.focus()
      return
    }
    setLeaveTypeError(null)
    leave.mutate({ date: recap.date, onLeave: true, leaveType })
  }

  const day = dayName(recap)
  const onLeave = recap.status === 'LEAVE'
  const minimumNote =
    recap.dayKind === 'saturday'
      ? `the ${recap.minimum} Saturday minimum`
      : `the ${recap.minimum} weekday minimum`

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) finish()
      }}
    >
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden rounded-[24px] p-0 sm:max-w-[460px]">
        <DialogHeader className="shrink-0 gap-3 px-6 pt-6 pb-4 sm:px-7 sm:pt-7">
          <div className="flex items-start gap-3 pr-5">
            <span
              aria-hidden="true"
              className="flex size-10 shrink-0 items-center justify-center rounded-2xl border border-stone bg-warm-taupe"
            >
              <Sunrise className="size-5 text-graphite" strokeWidth={1.5} />
            </span>
            <div className="space-y-1.5">
              <DialogTitle className="text-[22px] font-normal leading-tight tracking-tight">
                {greeting()}, {recap.firstName}
              </DialogTitle>
              <DialogDescription className="text-[13px] leading-5">
                Here is your {recap.dateLabel} in {recap.workspaceName}.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="min-h-0 space-y-4 overflow-y-auto px-6 pb-5 sm:px-7">
          <RecapBody recap={recap} />

          {recap.needsAnswer && (
            <div className="rounded-xl border border-warning/30 bg-warning/10 px-4 py-3.5 text-warning">
              <p className="m-0 text-sm font-semibold">
                Were you on leave on {day}?
              </p>
              <p className="m-0 mt-1 text-xs leading-5">
                {recap.status === 'NO_TIME'
                  ? `You have no time logged for ${day}.`
                  : `You logged ${recap.worked}, ${recap.missing} below ${minimumNote}.`}{' '}
                Add your time or mark the day as leave. If neither applies, just
                close this and we won’t ask about this day again.
              </p>
              <div className="mt-3 grid gap-1.5">
                <label
                  htmlFor="daily-recap-leave-type"
                  className="text-xs font-semibold text-foreground"
                >
                  Leave type
                </label>
                <Select
                  value={leaveType}
                  onValueChange={(value) => {
                    setLeaveType(value as LeaveType)
                    setLeaveTypeError(null)
                  }}
                  disabled={pending}
                >
                  <SelectTrigger
                    ref={leaveTypeRef}
                    id="daily-recap-leave-type"
                    aria-invalid={leaveTypeError ? true : undefined}
                    aria-describedby={
                      leaveTypeError
                        ? 'daily-recap-leave-type-error'
                        : undefined
                    }
                    className="w-full"
                  >
                    <SelectValue placeholder="Select leave type…" />
                  </SelectTrigger>
                  <SelectContent
                    position="popper"
                    align="start"
                    collisionPadding={8}
                    className="z-[60] w-(--radix-select-trigger-width)"
                  >
                    <SelectGroup>
                      {LEAVE_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {LEAVE_TYPE_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
              {leaveTypeError && (
                <span
                  id="daily-recap-leave-type-error"
                  role="alert"
                  className="mt-1.5 block text-xs font-normal text-destructive"
                >
                  {leaveTypeError}
                </span>
              )}
            </div>
          )}

          {onLeave && (
            <p className="m-0 flex items-start gap-2 rounded-xl bg-warm-taupe px-3.5 py-3 text-xs leading-5 text-graphite">
              <CalendarCheck
                className="mt-0.5 size-4 shrink-0"
                aria-hidden="true"
              />
              {day} is marked as{' '}
              {recap.leaveType ? LEAVE_TYPE_LABELS[recap.leaveType] : 'leave'}.
              It will not be flagged in daily reports.
            </p>
          )}

          {leave.isError && (
            <p role="alert" className="m-0 text-xs text-destructive">
              Could not save your answer. Please try again.
            </p>
          )}
          {leave.data === 'ineligible' && (
            <p role="alert" className="m-0 text-xs text-destructive">
              This day can no longer be changed here. Contact your Admin.
            </p>
          )}
        </div>

        <DialogFooter className="shrink-0 flex-col gap-2 border-t border-stone bg-warm-taupe/50 px-6 py-4 sm:flex-row sm:flex-wrap sm:justify-end sm:px-7">
          {recap.needsAnswer ? (
            <>
              <Button
                type="button"
                variant="outline"
                asChild
                disabled={pending}
              >
                <Link
                  to="/app/timesheet"
                  search={{ weekStart: recap.timesheetWeekStart }}
                  onClick={finish}
                >
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  Add my time
                </Link>
              </Button>
              <Button type="button" onClick={submitLeave} disabled={pending}>
                {leave.isPending
                  ? 'Saving…'
                  : leaveType
                    ? `Mark as ${LEAVE_TYPE_LABELS[leaveType]}`
                    : 'Mark as leave'}
              </Button>
            </>
          ) : onLeave ? (
            <>
              <Button
                type="button"
                variant="ghost"
                onClick={() =>
                  leave.mutate({ date: recap.date, onLeave: false })
                }
                disabled={leave.isPending}
              >
                {leave.isPending ? 'Saving…' : 'Undo leave'}
              </Button>
              <Button type="button" onClick={finish} disabled={leave.isPending}>
                Start my day
              </Button>
            </>
          ) : (
            <Button type="button" onClick={finish}>
              Start my day
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
