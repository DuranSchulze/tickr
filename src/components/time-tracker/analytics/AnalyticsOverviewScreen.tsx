import { Link } from '@tanstack/react-router'
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  Clock3,
  DollarSign,
  ListChecks,
  Minus,
  Users,
} from 'lucide-react'
import { useMemo } from 'react'
import { Button } from '#/components/ui/button'
import type {
  AnalyticsOverviewMetric,
  AnalyticsOverviewPayload,
} from '#/lib/server/tracker/analytics-overview.server'
import { formatCurrency } from '#/lib/time-tracker/billing'
import { formatDurationDdhms } from '#/lib/time-tracker/store'
import { formatChartDate } from './analytics.utils'

const scopeLabels = {
  personal: 'My analytics',
  organization: 'Organization',
  department: 'Department',
} as const

function formatPercent(value: number | null) {
  if (value === null) return 'New'
  if (value === 0) return '0%'
  const prefix = value > 0 ? '+' : ''
  return `${prefix}${value.toFixed(Math.abs(value) >= 10 ? 0 : 1)}%`
}

function DeltaIcon({ value }: { value: number }) {
  if (value > 0) return <ArrowUpRight className="size-4 text-success" />
  if (value < 0) return <ArrowDownRight className="size-4 text-rose-600" />
  return <Minus className="size-4 text-smoke" />
}

function MetricCard({
  label,
  value,
  helper,
  icon: Icon,
}: {
  label: string
  value: string
  helper: string
  icon: typeof Clock3
}) {
  return (
    <section className="flex min-w-0 flex-col rounded-xl border border-stone bg-eggshell p-4 shadow-[var(--shadow-whisper)]">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 text-xs font-bold uppercase tracking-wide text-smoke">
            {label}
          </p>
          <p className="m-0 mt-2 break-words text-xl font-black text-foreground sm:text-2xl">
            {value}
          </p>
        </div>
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary sm:size-9">
          <Icon className="size-4" />
        </span>
      </div>
      <p className="m-0 mt-3 text-sm font-medium text-smoke">{helper}</p>
    </section>
  )
}

function metricCards(metric: AnalyticsOverviewMetric, currency: string) {
  return [
    {
      label: 'Entries',
      value: metric.entryCount.toLocaleString(),
      helper: 'Recorded today',
      icon: ListChecks,
    },
    {
      label: 'Total hours',
      value: formatDurationDdhms(metric.totalSeconds),
      helper: 'Completed time',
      icon: Clock3,
    },
    {
      label: 'Billable',
      value: formatDurationDdhms(metric.billableSeconds),
      helper: `${formatDurationDdhms(metric.nonBillableSeconds)} non-billable`,
      icon: DollarSign,
    },
    {
      label: 'Amount',
      value: formatCurrency(metric.billableAmount, currency),
      helper: 'Billable estimate',
      icon: BarChart3,
    },
    ...(metric.activeMembers == null
      ? []
      : [
          {
            label: 'Active members',
            value: metric.activeMembers.toLocaleString(),
            helper: 'With entries today',
            icon: Users,
          },
        ]),
  ]
}

export function AnalyticsOverviewScreen({
  overview,
  onChangeScope,
}: {
  overview: AnalyticsOverviewPayload
  onChangeScope: (scope: AnalyticsOverviewPayload['selectedScope']) => void
}) {
  const cards = metricCards(overview.summary, overview.currency)
  const trendData = useMemo(
    () =>
      overview.dailyTrend.map((day) => ({
        date: day.date,
        label: formatChartDate(day.date),
        billableSeconds: day.billableSeconds,
        nonBillableSeconds: day.nonBillableSeconds,
        totalSeconds: day.totalSeconds,
        entries: day.entryCount,
      })),
    [overview.dailyTrend],
  )
  const lastUpdated = overview.lastUpdatedAt
    ? new Date(overview.lastUpdatedAt).toLocaleString(undefined, {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })
    : 'No rollups yet'

  return (
    <div className="mx-auto grid w-full max-w-7xl min-w-0 gap-4 sm:gap-5">
      <section className="min-w-0 rounded-xl border border-stone bg-eggshell p-4 shadow-[var(--shadow-whisper)] sm:p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-stone bg-eggshell px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-primary">
              <BarChart3 className="size-3.5" />
              Analytics overview
            </div>
            <h1 className="m-0 font-display text-heading-sm text-foreground">
              Simplified analytics
            </h1>
            <p className="m-0 mt-2 max-w-2xl text-sm leading-6 text-smoke">
              {overview.scopeLabel} · {overview.asOfDate}
            </p>
            <p className="m-0 mt-3 inline-flex items-center gap-2 text-sm font-bold text-foreground">
              <CalendarDays className="size-4 text-smoke" />
              Updated {lastUpdated}
            </p>
          </div>

          <div className="flex min-w-0 flex-col gap-3 sm:items-start lg:items-end">
            {overview.availableScopes.length > 1 && (
              <div className="grid w-full grid-cols-1 gap-1 rounded-2xl border border-stone bg-eggshell p-1 min-[420px]:grid-cols-3 min-[420px]:rounded-full sm:w-auto sm:flex sm:flex-wrap">
                {overview.availableScopes.map((scope) => (
                  <button
                    key={scope}
                    type="button"
                    onClick={() => onChangeScope(scope)}
                    className={`h-control rounded-xl px-2.5 text-sm font-bold transition-colors sm:px-3 ${
                      overview.selectedScope === scope
                        ? 'bg-primary-action text-primary-action-foreground'
                        : 'text-smoke hover:bg-accent hover:text-foreground'
                    }`}
                  >
                    {scopeLabels[scope]}
                  </button>
                ))}
              </div>
            )}
            <Button asChild variant="outline">
              <Link
                to="/app/analytics"
                search={{ scope: overview.selectedScope }}
              >
                Detailed analytics
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {overview.notice && (
        <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-sm font-medium text-foreground">
          {overview.notice}
        </div>
      )}

      <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {cards.map((card) => (
          <MetricCard key={card.label} {...card} />
        ))}
      </div>

      <section className="min-w-0 rounded-xl border border-stone bg-eggshell p-4 shadow-[var(--shadow-whisper)]">
        <div className="mb-4">
          <h2 className="m-0 text-base font-black text-foreground">
            Last 30 days
          </h2>
          <p className="m-0 mt-1 text-sm text-smoke">
            Hours and entries by day.
          </p>
        </div>
        <TrendBars data={trendData} />
      </section>

      <div className="grid min-w-0 gap-4 lg:grid-cols-2">
        {overview.comparisons.map((comparison) => (
          <section
            key={comparison.id}
            className="min-w-0 rounded-xl border border-stone bg-eggshell p-4 shadow-[var(--shadow-whisper)]"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="m-0 text-base font-black text-foreground">
                  {comparison.label}
                </h2>
                <p className="m-0 mt-1 text-sm text-smoke">
                  {comparison.currentLabel} vs {comparison.previousLabel}
                </p>
              </div>
              <div className="flex items-center gap-1 rounded-xl bg-eggshell px-2 py-1 text-sm font-black">
                <DeltaIcon value={comparison.delta.totalSeconds} />
                {formatPercent(comparison.percentChange.totalSeconds)}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <ComparisonValue
                label="Entries"
                current={comparison.current.entryCount.toLocaleString()}
                previous={comparison.previous.entryCount.toLocaleString()}
                delta={comparison.delta.entryCount.toLocaleString()}
                percent={comparison.percentChange.entryCount}
              />
              <ComparisonValue
                label="Hours"
                current={formatDurationDdhms(comparison.current.totalSeconds)}
                previous={formatDurationDdhms(comparison.previous.totalSeconds)}
                delta={formatDurationDdhms(
                  Math.abs(comparison.delta.totalSeconds),
                )}
                percent={comparison.percentChange.totalSeconds}
              />
              <ComparisonValue
                label="Billable"
                current={formatDurationDdhms(
                  comparison.current.billableSeconds,
                )}
                previous={formatDurationDdhms(
                  comparison.previous.billableSeconds,
                )}
                delta={formatDurationDdhms(
                  Math.abs(comparison.delta.billableSeconds),
                )}
                percent={comparison.percentChange.billableSeconds}
              />
              <ComparisonValue
                label="Amount"
                current={formatCurrency(
                  comparison.current.billableAmount,
                  overview.currency,
                )}
                previous={formatCurrency(
                  comparison.previous.billableAmount,
                  overview.currency,
                )}
                delta={formatCurrency(
                  Math.abs(comparison.delta.billableAmount),
                  overview.currency,
                )}
                percent={comparison.percentChange.billableAmount}
              />
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function TrendBars({
  data,
}: {
  data: Array<{
    date: string
    label: string
    billableSeconds: number
    nonBillableSeconds: number
    totalSeconds: number
    entries: number
  }>
}) {
  const maxSeconds = Math.max(1, ...data.map((day) => day.totalSeconds))

  return (
    <div className="min-w-0 overflow-x-auto">
      <div className="grid h-[260px] min-w-[720px] grid-cols-[repeat(30,minmax(14px,1fr))] items-end gap-2 border-b border-stone pb-7 sm:h-[320px]">
        {data.map((day, index) => {
          const totalHeight = Math.max(4, (day.totalSeconds / maxSeconds) * 100)
          const billableHeight =
            day.totalSeconds === 0
              ? 0
              : (day.billableSeconds / day.totalSeconds) * 100
          const nonBillableHeight = Math.max(0, 100 - billableHeight)
          return (
            <div
              key={day.date}
              className="group relative flex h-full min-w-0 flex-col justify-end"
              title={`${day.date}: ${formatDurationDdhms(day.totalSeconds)}, ${day.entries.toLocaleString()} entries`}
            >
              <div
                className="flex w-full min-w-0 flex-col justify-end overflow-hidden rounded-t-[10px] bg-warm-taupe"
                style={{ height: `${totalHeight}%` }}
              >
                <div
                  className="w-full bg-slate-500"
                  style={{ height: `${nonBillableHeight}%` }}
                />
                <div
                  className="w-full bg-emerald-600"
                  style={{ height: `${billableHeight}%` }}
                />
              </div>
              {(index === 0 ||
                index === data.length - 1 ||
                index % 7 === 0) && (
                <span className="absolute left-1/2 top-full mt-2 -translate-x-1/2 whitespace-nowrap text-[11px] font-bold text-smoke">
                  {day.label}
                </span>
              )}
            </div>
          )
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-bold text-smoke">
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-emerald-600" />
          Billable
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="size-2 rounded-full bg-slate-500" />
          Non-billable
        </span>
      </div>
    </div>
  )
}

function ComparisonValue({
  label,
  current,
  previous,
  delta,
  percent,
}: {
  label: string
  current: string
  previous: string
  delta: string
  percent: number | null
}) {
  const direction = percent == null ? 1 : percent > 0 ? 1 : percent < 0 ? -1 : 0
  return (
    <div className="min-w-0 rounded-xl border border-stone bg-eggshell p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 text-xs font-bold uppercase tracking-wide text-smoke">
          {label}
        </p>
        <span className="inline-flex items-center gap-1 text-xs font-black">
          <DeltaIcon value={direction} />
          {formatPercent(percent)}
        </span>
      </div>
      <p className="m-0 mt-2 truncate text-xl font-black text-foreground">
        {current}
      </p>
      <p className="m-0 mt-1 truncate text-xs font-semibold text-smoke">
        {delta} change · {previous} before
      </p>
    </div>
  )
}
