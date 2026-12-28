const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/

export function getUtcDateKey(date: Date): string {
  return date.toISOString().slice(0, 10)
}

export function isValidDateKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DATE_KEY_PATTERN.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  )
}

export function addDateKeyDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T00:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

const dateKeyFormatters = new Map<string, Intl.DateTimeFormat>()

function getDateKeyFormatter(timeZone: string): Intl.DateTimeFormat {
  const existing = dateKeyFormatters.get(timeZone)
  if (existing) return existing

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  })
  dateKeyFormatters.set(timeZone, formatter)
  return formatter
}

export function dateKeyInTimeZone(value: Date | string, timeZone: string) {
  const date = value instanceof Date ? value : new Date(value)
  return getDateKeyFormatter(timeZone).format(date)
}

export function getLocalDateKey(date = new Date()): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseLocalDateKey(dateKey: string): Date {
  const [year, month, day] = dateKey.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  date.setHours(0, 0, 0, 0)
  return date
}

export function dateTimeLocalValue(date: Date) {
  const offset = date.getTimezoneOffset()
  const local = new Date(date.getTime() - offset * 60 * 1000)
  return local.toISOString().slice(0, 19)
}

export function isSameLocalDate(a: Date, b: Date) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  )
}

export function selectCalendarRangeDay(
  draft: { from?: Date; to?: Date } | undefined,
  day: Date,
): { from: Date; to: Date | undefined } {
  if (!draft?.from || draft.to) return { from: day, to: undefined }
  return day < draft.from
    ? { from: day, to: draft.from }
    : { from: draft.from, to: day }
}
