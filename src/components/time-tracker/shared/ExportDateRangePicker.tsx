import {
  getLocalDateKey,
  selectCalendarRangeDay,
} from '#/lib/time-tracker/dates'
import { useMediaQuery } from '#/hooks/useMediaQuery'
import { useMemo, useRef, useState } from 'react'
import type { DateRange } from 'react-day-picker'
import { CalendarDays, Check } from 'lucide-react'
import { Calendar } from '#/components/ui/calendar'

const DESKTOP_QUERY = '(min-width: 768px)'

const presets = [
  { label: 'Today', kind: 'today' },
  { label: '1 Week', kind: 'week' },
  { label: '1 Month', kind: 'month' },
] as const

function parseDateKey(value: string): Date | undefined {
  if (!value) return undefined
  const date = new Date(`${value}T00:00:00`)
  return Number.isNaN(date.getTime()) ? undefined : date
}

function formatDateLabel(value: string) {
  const date = parseDateKey(value)
  if (!date) return value
  return date.toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
}

function getPresetRange(kind: (typeof presets)[number]['kind']) {
  const end = new Date()
  const start = new Date(end)
  if (kind === 'week') {
    start.setDate(end.getDate() - 6)
  } else if (kind === 'month') {
    start.setMonth(end.getMonth() - 1)
  }
  return {
    startDate: getLocalDateKey(start),
    endDate: getLocalDateKey(end),
  }
}

export function ExportDateRangePicker({
  startDate,
  endDate,
  onChangeRange,
}: {
  startDate: string
  endDate: string
  onChangeRange: (range: { startDate: string; endDate: string }) => void
}) {
  const isDesktop = useMediaQuery(DESKTOP_QUERY, true)
  const selected = useMemo<DateRange | undefined>(() => {
    const from = parseDateKey(startDate)
    const to = parseDateKey(endDate)
    return from && to ? { from, to } : undefined
  }, [endDate, startDate])
  const [draft, setDraft] = useState<DateRange | undefined>(selected)
  const draftRef = useRef<DateRange | undefined>(selected)
  const today = useMemo(() => new Date(), [])

  const label =
    startDate && endDate
      ? `${formatDateLabel(startDate)} - ${formatDateLabel(endDate)}`
      : 'Select date range'

  function commitRange(nextDraft: DateRange) {
    if (!nextDraft.from || !nextDraft.to) return
    const next = {
      startDate: getLocalDateKey(nextDraft.from),
      endDate: getLocalDateKey(nextDraft.to),
    }
    onChangeRange(next)
  }

  function selectDraftDay(day: Date) {
    const next = selectCalendarRangeDay(draft, day)
    draftRef.current = next
    setDraft(next)
    if (next.to) commitRange(next)
  }

  function applyPreset(kind: (typeof presets)[number]['kind']) {
    const next = getPresetRange(kind)
    const nextDraft = {
      from: parseDateKey(next.startDate),
      to: parseDateKey(next.endDate),
    }
    draftRef.current = nextDraft
    setDraft(nextDraft)
    onChangeRange(next)
  }

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-3 rounded-full border border-stone bg-eggshell p-1">
        {presets.map((preset) => (
          <button
            key={preset.kind}
            type="button"
            onClick={() => applyPreset(preset.kind)}
            className="h-control rounded-xl px-2 text-xs font-bold text-smoke transition-colors hover:bg-accent hover:text-foreground"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="rounded-xl border border-stone bg-eggshell">
        <div className="flex items-center gap-2 border-b border-stone px-3 py-2 text-sm font-bold text-foreground">
          <CalendarDays className="size-4 text-primary" />
          <span className="min-w-0 truncate">{label}</span>
        </div>
        <Calendar
          mode="range"
          selected={draft}
          onSelect={() => undefined}
          onDayClick={selectDraftDay}
          numberOfMonths={isDesktop ? 2 : 1}
          defaultMonth={draft?.from ?? selected?.from}
          disabled={{ after: today }}
          className="w-full bg-eggshell p-3 [--cell-size:--spacing(10)]"
          classNames={{
            root: 'w-full',
            months: 'relative flex flex-col gap-4 sm:flex-row',
            month: 'flex w-full min-w-0 flex-col gap-4',
            day: 'group/day relative aspect-square size-full rounded-(--cell-radius) p-0 text-center select-none',
          }}
        />
        <div className="flex items-center gap-2 border-t border-stone px-3 py-2 text-xs text-smoke">
          <Check className="size-3.5 text-primary" />
          Tap a start date, then an end date to apply.
        </div>
      </div>
    </div>
  )
}
