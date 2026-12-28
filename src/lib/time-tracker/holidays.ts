import { addDateKeyDays, isValidDateKey } from './dates'

/**
 * Holiday recognition shared by the tracker UI and report exports (TIM-24).
 *
 * Holidays come from a public holiday API (Nager.Date) merged with the
 * `DAILY_REPORT_HOLIDAYS` env list, which covers proclamation-based dates the
 * API misses (Eid'l Fitr, Eid'l Adha, special non-working days). Everything
 * here is pure; fetching and caching live in `holidays.server.ts`.
 *
 * Holidays are calendar dates (YYYY-MM-DD), compared against workspace-local
 * date keys. They never block time entry — they only label days.
 */

export type HolidaySource = 'api' | 'env'

export type Holiday = {
  date: string // YYYY-MM-DD
  name: string
  source: HolidaySource
}

/** Label used for env-only dates, which carry no name. */
export const GENERIC_HOLIDAY_NAME = 'Holiday'

/** Hard cap on report/display day grids, mirroring the 365-day report clamp. */
const MAX_RANGE_DAYS = 400

/**
 * Parses a Nager.Date `PublicHolidays` response. Invalid items are skipped
 * rather than failing the whole list.
 */
export function parseNagerHolidays(payload: unknown): Holiday[] {
  if (!Array.isArray(payload)) return []
  const holidays: Holiday[] = []
  for (const item of payload) {
    if (typeof item !== 'object' || item === null) continue
    const record = item as Record<string, unknown>
    // Regional holidays (global === false) don't apply nationwide.
    if (record.global === false) continue
    const date = record.date
    if (!isValidDateKey(date)) continue
    const name =
      typeof record.name === 'string' && record.name.trim()
        ? record.name.trim()
        : typeof record.localName === 'string' && record.localName.trim()
          ? record.localName.trim()
          : GENERIC_HOLIDAY_NAME
    holidays.push({ date, name, source: 'api' })
  }
  return holidays
}

/**
 * Merges API holidays with env dates. One entry per date; when the API and the
 * env list both have a date the API name wins. When the API lists two
 * holidays on one date their names are joined. Sorted by date.
 */
export function mergeHolidays(
  apiHolidays: Holiday[],
  envDates: Iterable<string>,
): Holiday[] {
  const byDate = new Map<string, Holiday>()
  for (const holiday of apiHolidays) {
    const existing = byDate.get(holiday.date)
    if (!existing) {
      byDate.set(holiday.date, { ...holiday })
    } else if (!existing.name.split(' / ').includes(holiday.name)) {
      existing.name = `${existing.name} / ${holiday.name}`
    }
  }
  for (const date of envDates) {
    if (!isValidDateKey(date) || byDate.has(date)) continue
    byDate.set(date, { date, name: GENERIC_HOLIDAY_NAME, source: 'env' })
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

/** Holidays whose date falls inside [startDate, endDate] (inclusive). */
export function filterHolidaysInRange(
  holidays: Holiday[],
  startDate: string,
  endDate: string,
): Holiday[] {
  return holidays.filter(
    (holiday) => holiday.date >= startDate && holiday.date <= endDate,
  )
}

/** Calendar years touched by an inclusive date range. */
export function yearsInRange(startDate: string, endDate: string): number[] {
  const first = Number(startDate.slice(0, 4))
  const last = Number(endDate.slice(0, 4))
  const years: number[] = []
  for (let year = first; year <= last; year++) years.push(year)
  return years
}

/**
 * Every date key from startDate to endDate inclusive. Returns [] for an
 * invalid or inverted range and stops at MAX_RANGE_DAYS.
 */
export function buildDateKeyRange(startDate: string, endDate: string) {
  if (!isValidDateKey(startDate) || !isValidDateKey(endDate)) return []
  const keys: string[] = []
  for (
    let key = startDate;
    key <= endDate && keys.length < MAX_RANGE_DAYS;
    key = addDateKeyDays(key, 1)
  ) {
    keys.push(key)
  }
  return keys
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const

/** "Monday" … "Sunday" for a YYYY-MM-DD key, independent of timezone. */
export function weekdayName(dateKey: string): string {
  return WEEKDAY_NAMES[new Date(`${dateKey}T00:00:00.000Z`).getUTCDay()]
}

/**
 * Short in-app badge text: "Holiday · <name>", or just "Holiday" for env-only
 * dates that have no name (avoids "Holiday · Holiday").
 */
export function holidayBadgeLabel(holidayName: string): string {
  return holidayName === GENERIC_HOLIDAY_NAME
    ? 'Holiday'
    : `Holiday · ${holidayName}`
}

/** Tooltip / accessible text: "Holiday: <name>", or "Holiday" when unnamed. */
export function holidayTitle(holidayName: string): string {
  return holidayName === GENERIC_HOLIDAY_NAME
    ? 'Holiday'
    : `Holiday: ${holidayName}`
}

/**
 * Per-day explanation shown in exports:
 * - a holiday is always labelled (even when time was logged), with the
 *   weekday appended when it falls on a weekend;
 * - an empty Saturday/Sunday says so;
 * - an empty working day says "No logs";
 * - a normal working day with logs is blank.
 */
export function describeDay(
  dateKey: string,
  holidayName: string | null,
  hasLogs: boolean,
): string {
  const weekday = weekdayName(dateKey)
  const isWeekend = weekday === 'Saturday' || weekday === 'Sunday'
  if (holidayName) {
    // Env-only dates have no name; avoid "Holiday – Holiday".
    const label =
      holidayName === GENERIC_HOLIDAY_NAME
        ? 'Holiday'
        : `Holiday – ${holidayName}`
    return isWeekend ? `${label} (${weekday})` : label
  }
  if (hasLogs) return ''
  return isWeekend ? weekday : 'No logs'
}

export type ReportDay = {
  date: string // YYYY-MM-DD, workspace-local
  weekday: string
  entryCount: number
  totalSeconds: number
  billableSeconds: number
  holidayName: string | null
  details: string
}

/**
 * Builds one row per calendar day in the range for a single member, filling
 * empty days with zeros. Entries are the report's per-day slices, so an
 * overnight entry already contributes to each local day it touches. Slices
 * outside the range are ignored; totals reconcile with the entry list.
 */
export function buildReportDays(
  startDate: string,
  endDate: string,
  entries: ReadonlyArray<{
    date: string
    durationSeconds: number
    billable: boolean
  }>,
  holidays: ReadonlyArray<Holiday>,
): ReportDay[] {
  const holidayByDate = new Map(holidays.map((h) => [h.date, h.name]))
  const days = new Map<string, ReportDay>()
  for (const date of buildDateKeyRange(startDate, endDate)) {
    days.set(date, {
      date,
      weekday: weekdayName(date),
      entryCount: 0,
      totalSeconds: 0,
      billableSeconds: 0,
      holidayName: holidayByDate.get(date) ?? null,
      details: '',
    })
  }
  for (const entry of entries) {
    const day = days.get(entry.date)
    if (!day) continue
    day.entryCount++
    day.totalSeconds += entry.durationSeconds
    if (entry.billable) day.billableSeconds += entry.durationSeconds
  }
  for (const day of days.values()) {
    day.details = describeDay(day.date, day.holidayName, day.entryCount > 0)
  }
  return [...days.values()]
}
