import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CircleHelp, Medal, Trophy } from 'lucide-react'
import type {
  LeaderboardEntry,
  RewardLeaderboardFields,
  WorkspaceLeaderboard,
} from '#/lib/server/tracker/leaderboard.server'
import type { ExclusionReason } from '#/lib/time-tracker/leaderboard-eligibility'
import { getWorkspaceLeaderboardFn } from '#/lib/server/tracker'
import { trackerKeys } from '#/lib/time-tracker/query-keys'
import { cn } from '#/lib/utils'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTitle,
  DrawerTrigger,
} from '#/components/ui/drawer'
import { BADGE_COLORS } from './performance.utils'

type Row = LeaderboardEntry & Partial<RewardLeaderboardFields>

const RANK_STYLES: Record<number, string> = {
  1: 'bg-amber-400/20 text-amber-500 border-amber-400/50',
  2: 'bg-slate-400/20 text-slate-400 border-slate-400/50',
  3: 'bg-orange-400/20 text-orange-500 border-orange-400/50',
}

const EXCLUSION_LABELS: Record<ExclusionReason, string> = {
  leave: 'leave',
  holiday: 'holiday',
  weekend: 'weekend',
  not_saturday_worker: 'Saturday (not a Saturday worker)',
  before_join: 'before your join date',
}

const CELEBRATION_KEY = 'trackly:leaderboard-celebrated'

function initials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function isReward(data: WorkspaceLeaderboard) {
  return data.formula === 'reward'
}

function rowLabel(entry: Row, reward: boolean) {
  const parts = [
    `Rank ${entry.rank}`,
    entry.displayName,
    `score ${entry.score}`,
    `grade ${entry.grade}`,
  ]
  if (reward && entry.provisional) parts.push('provisional')
  return parts.join(', ')
}

function LeaderboardRow({
  entry,
  highlight,
  reward,
  index = 0,
  celebrate,
}: {
  entry: Row
  highlight?: boolean
  reward: boolean
  index?: number
  celebrate?: boolean
}) {
  const badgeStyle = BADGE_COLORS[entry.badge]
  const topThree = reward && entry.rank <= 3
  return (
    <li
      aria-label={rowLabel(entry, reward)}
      style={{ animationDelay: `${index * 30}ms` }}
      className={cn(
        'flex items-center gap-3 rounded-xl border px-3 animate-in fade-in slide-in-from-bottom-1 fill-mode-both duration-250 ease-out',
        topThree ? 'py-3.5' : 'py-2.5',
        highlight
          ? 'border-primary/60 bg-primary/8'
          : 'border-stone bg-eggshell',
        topThree && celebrate && 'animate-pulse [animation-iteration-count:1]',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'relative grid shrink-0 place-items-center rounded-full border font-black tabular-nums',
          topThree ? 'size-10 text-base' : 'size-8 text-sm',
          RANK_STYLES[entry.rank] ?? 'border-stone bg-warm-taupe text-smoke',
        )}
      >
        {topThree ? (
          <>
            <Medal className="absolute -top-1.5 -right-1.5 size-4" />
            {entry.rank}
          </>
        ) : (
          entry.rank
        )}
      </span>
      <span className="size-9 shrink-0 overflow-hidden rounded-full border border-primary/25 bg-primary/10">
        {entry.image ? (
          <img
            src={entry.image}
            alt=""
            className="size-full rounded-full object-cover"
          />
        ) : (
          <span className="grid size-full place-items-center text-xs font-black text-primary">
            {initials(entry.displayName)}
          </span>
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="truncate text-sm font-bold text-foreground">
            {entry.displayName}
          </span>
          {highlight && (
            <span className="shrink-0 rounded-full bg-primary-action px-1.5 py-0.5 text-[10px] font-black uppercase text-primary-action-foreground">
              You
            </span>
          )}
          {reward && entry.provisional && (
            <span className="shrink-0 rounded-full border border-stone px-1.5 py-0.5 text-[10px] font-bold text-smoke">
              Provisional
            </span>
          )}
        </div>
        {reward ? (
          <p className="m-0 mt-0.5 text-xs text-smoke tabular-nums">
            Coverage {entry.coverage ?? 0}/70 · On time {entry.onTime ?? 0}/30
          </p>
        ) : (
          <p className="m-0 mt-0.5 text-xs text-smoke tabular-nums">
            {entry.activeDays}/{entry.elapsedWorkdays} active days
          </p>
        )}
        <div
          role="progressbar"
          aria-label={reward ? 'Logging reward score' : 'Score'}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.min(100, entry.score)}
          className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-warm-taupe"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
            style={{ width: `${Math.min(100, entry.score)}%` }}
          />
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="m-0 font-heading text-lg font-black leading-none text-foreground tabular-nums">
          {entry.score}
        </p>
        <span
          className={cn(
            'mt-1 inline-flex rounded-xl border px-1.5 py-0.5 text-[10px] font-black',
            badgeStyle.bg,
            badgeStyle.text,
            badgeStyle.border,
          )}
        >
          {reward ? `${entry.grade} · ${entry.badge}` : entry.grade}
        </span>
      </div>
    </li>
  )
}

function formatDay(dateKey: string) {
  return new Date(`${dateKey}T00:00:00.000Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  })
}

/** How the reward works, plus the viewer's counted and excluded days. */
export function RewardExplanation({ data }: { data: WorkspaceLeaderboard }) {
  const rules = data.rules
  const counted = data.yourDays?.counted ?? []
  const excluded = (data.yourDays?.excluded ?? []).filter(
    (day) => day.reason !== 'weekend',
  )
  return (
    <details className="group rounded-xl border border-stone bg-eggshell px-3 py-2 text-xs text-smoke">
      <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/50">
        <CircleHelp className="size-3.5 text-primary" aria-hidden="true" />
        How the logging reward works
      </summary>
      <div className="grid gap-2 pb-2">
        <p className="m-0">
          This board rewards consistent, complete logging of your tasks and
          time. It does not rate the work itself.
        </p>
        <ul className="m-0 grid gap-1 pl-4">
          <li>
            <strong>Coverage ({rules?.coverageWeight ?? 70})</strong>: each
            counted day earns logged time ÷ expected time, capped at 100%, so a
            long day never makes up for a missed one.
          </li>
          <li>
            <strong>On time ({rules?.onTimeWeight ?? 30})</strong>: a day counts
            when its entries are complete within{' '}
            {rules?.onTimeWindowHours ?? 24} hours after the day (or after an
            overnight shift ends). Entries that sync within{' '}
            {rules?.syncGraceMinutes ?? 15} minutes after that deadline still
            count.
          </li>
          <li>Manual entries and timer entries both count in full.</li>
          <li>
            Not counted: leave, holidays, weekends, Saturdays unless you worked
            the previous Saturday, and days before your join date.
          </li>
          <li>
            Equal scores share a rank (for example 1, 1, 3). Scores stay
            Provisional until {rules?.minClosedDays ?? 3} counted days have
            closed.
          </li>
        </ul>
        {data.yourDays && (
          <div className="grid gap-1">
            <p className="m-0 font-bold text-foreground">
              Your days this period
            </p>
            <p className="m-0 tabular-nums">
              Counted: {counted.length} {counted.length === 1 ? 'day' : 'days'}
              {counted.length > 0 &&
                ` (${counted.filter((day) => day.onTime).length} on time)`}
            </p>
            {excluded.length > 0 && (
              <ul className="m-0 grid gap-0.5 pl-4">
                {excluded.map((day) => (
                  <li key={day.dateKey}>
                    {formatDay(day.dateKey)} — not counted:{' '}
                    {EXCLUSION_LABELS[day.reason]}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </details>
  )
}

export function LeaderboardList({
  data,
  celebrate = false,
}: {
  data: WorkspaceLeaderboard
  celebrate?: boolean
}) {
  const reward = isReward(data)
  const youId = data.you?.memberId
  if (data.top.length === 0) {
    return (
      <div className="grid gap-4 px-4">
        <p className="m-0 py-8 text-center text-sm font-semibold text-smoke">
          {reward
            ? 'No members have logged time in this pay period yet.'
            : 'No members with tracked time in this pay period yet.'}
        </p>
        {reward && <RewardExplanation data={data} />}
      </div>
    )
  }
  return (
    <div className="grid gap-4 px-4">
      <ul className="grid list-none gap-2 p-0">
        {data.top.map((entry, index) => (
          <LeaderboardRow
            key={entry.memberId}
            entry={entry}
            reward={reward}
            index={index}
            celebrate={celebrate}
            highlight={entry.memberId === youId}
          />
        ))}
      </ul>
      {data.you &&
        !data.top.some((entry) => entry.memberId === data.you?.memberId) && (
          <>
            <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wide text-smoke">
              <span className="h-px flex-1 bg-border" />
              Your standing
              <span className="h-px flex-1 bg-border" />
            </div>
            <ul className="grid list-none gap-2 p-0">
              <LeaderboardRow entry={data.you} reward={reward} highlight />
            </ul>
          </>
        )}
      <p className="m-0 text-center text-xs text-smoke tabular-nums">
        Ranked {data.totalRanked}{' '}
        {data.totalRanked === 1 ? 'member' : 'members'}{' '}
        {reward ? 'who logged time' : 'with tracked time'} in this pay period.
      </p>
      {reward && <RewardExplanation data={data} />}
    </div>
  )
}

function LeaderboardSkeleton() {
  return (
    <div aria-busy="true" aria-live="polite" className="grid gap-2 px-4">
      <span className="sr-only">Loading the leaderboard…</span>
      {Array.from({ length: 5 }, (_, index) => (
        <div
          key={index}
          aria-hidden="true"
          className="flex h-16 animate-pulse items-center gap-3 rounded-xl border border-stone bg-eggshell px-3 motion-reduce:animate-none"
        >
          <span className="size-8 rounded-full bg-warm-taupe" />
          <span className="size-9 rounded-full bg-warm-taupe" />
          <span className="grid flex-1 gap-1.5">
            <span className="h-3 w-2/3 rounded bg-warm-taupe" />
            <span className="h-1.5 w-full rounded bg-warm-taupe" />
          </span>
        </div>
      ))}
    </div>
  )
}

/** Celebrate the top 3 once per workspace pay period, then stay still. */
function useCelebrateOnce(key: string | null) {
  const [celebrate, setCelebrate] = useState(false)
  useEffect(() => {
    if (!key) return
    try {
      const seen = window.localStorage.getItem(CELEBRATION_KEY)
      if (seen === key) return
      window.localStorage.setItem(CELEBRATION_KEY, key)
    } catch {
      return
    }
    setCelebrate(true)
  }, [key])
  return celebrate
}

export function LeaderboardDrawer({
  workspaceId,
  periodStart,
}: {
  workspaceId?: string
  periodStart?: string
}) {
  const [open, setOpen] = useState(false)

  // Keyed by workspace and pay period so a reopen paints the last standing
  // for *this* board instantly, and another workspace or period never shows.
  const query = useQuery({
    queryKey: trackerKeys.workspaceLeaderboard(workspaceId, periodStart),
    queryFn: () => getWorkspaceLeaderboardFn(),
    enabled: open,
    staleTime: 60_000,
  })

  const reward = query.data ? isReward(query.data) : false
  const celebrate = useCelebrateOnce(
    open && reward && query.data
      ? `${workspaceId ?? ''}:${query.data.periodStart}`
      : null,
  )

  return (
    <Drawer direction="right" open={open} onOpenChange={setOpen}>
      <DrawerTrigger asChild>
        <button
          type="button"
          aria-label="Open leaderboard"
          className="inline-flex h-control items-center gap-1.5 rounded-full border border-stone px-3 text-sm font-semibold text-foreground outline-none transition-[background-color,transform] hover:bg-accent focus-visible:ring-2 focus-visible:ring-primary/50 active:scale-[0.97]"
        >
          <Trophy className="size-4 text-primary" aria-hidden="true" />
          Leaderboard
        </button>
      </DrawerTrigger>
      <DrawerContent>
        <DrawerHeader>
          <DrawerTitle className="flex flex-wrap items-center gap-2 font-heading text-lg font-black">
            <Trophy className="size-5 text-primary" aria-hidden="true" />
            {reward ? 'Logging reward' : 'Workspace leaderboard'}
            {reward && query.data?.pilot && (
              <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-black uppercase tracking-wide text-primary">
                Pilot
              </span>
            )}
          </DrawerTitle>
          <DrawerDescription>
            {query.data
              ? reward
                ? `Reward for consistent logging · pay period ${query.data.periodLabel}${query.data.inProgress ? ' (in progress)' : ' (final)'}. Coverage (70) + on time (30).`
                : `Pay period ${query.data.periodLabel} — top 10 by projected KPI. Standings reset at each cutoff and grades finalize when the period closes.`
              : 'Standings for the current pay period.'}
          </DrawerDescription>
        </DrawerHeader>

        <div className="min-h-0 flex-1 overflow-y-auto pb-2">
          {query.isPending ? (
            <LeaderboardSkeleton />
          ) : query.isError ? (
            <div className="grid gap-3 px-4 py-8 text-center">
              <p className="m-0 text-sm font-semibold text-smoke">
                Could not load the leaderboard.
              </p>
              <button
                type="button"
                onClick={() => void query.refetch()}
                className="mx-auto min-h-11 rounded-xl border border-stone px-4 text-sm font-semibold text-foreground hover:bg-accent active:scale-[0.97]"
              >
                Try again
              </button>
            </div>
          ) : (
            <LeaderboardList data={query.data} celebrate={celebrate} />
          )}
        </div>

        <DrawerFooter>
          <p className="m-0 flex items-start gap-1.5 text-xs leading-4 text-smoke">
            <CircleHelp
              className="mt-0.5 size-3.5 shrink-0 text-primary"
              aria-hidden="true"
            />
            {reward
              ? 'A reward for consistent, complete logging of your tasks and time. It does not rate the work itself.'
              : 'Ranked by tracking health: day span, consistency, and timely logging. It measures tracking health — not productivity or worth.'}
          </p>
          <DrawerClose asChild>
            <button
              type="button"
              className="min-h-11 rounded-xl border border-stone px-4 text-sm font-semibold text-foreground hover:bg-accent active:scale-[0.97]"
            >
              Close
            </button>
          </DrawerClose>
        </DrawerFooter>
      </DrawerContent>
    </Drawer>
  )
}
