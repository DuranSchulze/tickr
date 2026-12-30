export const pageSizeOptions = [25, 50, 100] as const

export function buildPageNumbers(
  current: number,
  total: number,
): (number | 'ellipsis')[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1)
  }

  const pages: (number | 'ellipsis')[] = [1]

  if (current > 3) {
    pages.push('ellipsis')
  }

  const start = Math.max(2, current - 1)
  const end = Math.min(total - 1, current + 1)

  for (let p = start; p <= end; p++) {
    pages.push(p)
  }

  if (current < total - 2) {
    pages.push('ellipsis')
  }

  pages.push(total)

  return pages
}

export function formatTimeRange(
  entry: { startedAt: string; endedAt: string | null },
  timezone: string,
): string {
  const format = (value: string) =>
    new Date(value).toLocaleTimeString([], {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
    })
  return `${format(entry.startedAt)} – ${
    entry.endedAt ? format(entry.endedAt) : 'Now'
  }`
}
