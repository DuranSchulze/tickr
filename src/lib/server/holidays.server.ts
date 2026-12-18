import '@tanstack/react-start/server-only'
import { readDailyReportConfig } from '#/lib/time-tracker/daily-report'
import {
  filterHolidaysInRange,
  mergeHolidays,
  parseNagerHolidays,
  yearsInRange,
} from '#/lib/time-tracker/holidays'
import type { Holiday } from '#/lib/time-tracker/holidays'

/**
 * Holiday source for the tracker and exports (TIM-24).
 *
 * Public holidays come from Nager.Date (free, no API key) and are merged with
 * the `DAILY_REPORT_HOLIDAYS` env list for dates the API misses. The API is
 * best-effort: a slow or failing request never breaks the tracker or an
 * export — callers get the env list plus the last good API data, if any.
 *
 * Env:
 * - `HOLIDAY_COUNTRY_CODE` — ISO country code for the API (default `PH`).
 *   Set to `off` to use only the env list.
 * - `HOLIDAY_API_URL` — base URL override (default Nager.Date v3).
 */

const DEFAULT_COUNTRY_CODE = 'PH'
const DEFAULT_API_URL = 'https://date.nager.at/api/v3'
const FETCH_TIMEOUT_MS = 4000
/** Holidays rarely change; refresh a year's list once a day. */
const SUCCESS_TTL_MS = 24 * 60 * 60 * 1000
/** After a failure, wait before retrying so an outage isn't hammered. */
const FAILURE_TTL_MS = 10 * 60 * 1000
/** Guard against absurd ranges triggering many outbound calls. */
const MAX_YEARS_PER_REQUEST = 3

type CacheEntry = {
  holidays: Holiday[]
  expiresAt: number
  /** True when `holidays` is a fresh API result rather than a fallback. */
  ok: boolean
}

const yearCache = new Map<string, CacheEntry>()
const inFlight = new Map<string, Promise<Holiday[]>>()

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>

export type HolidaySourceOptions = {
  env?: Record<string, string | undefined>
  fetchImpl?: FetchLike
  now?: () => number
}

function readCountryCode(env: Record<string, string | undefined>) {
  const raw = env.HOLIDAY_COUNTRY_CODE?.trim()
  if (!raw) return DEFAULT_COUNTRY_CODE
  if (raw.toLowerCase() === 'off') return null
  return /^[a-z]{2}$/i.test(raw) ? raw.toUpperCase() : DEFAULT_COUNTRY_CODE
}

async function fetchYear(
  year: number,
  countryCode: string,
  options: Required<Omit<HolidaySourceOptions, 'env'>> & {
    apiUrl: string
  },
): Promise<Holiday[]> {
  const key = `${countryCode}:${year}`
  const now = options.now()
  const cached = yearCache.get(key)
  if (cached && cached.expiresAt > now) return cached.holidays

  const pending = inFlight.get(key)
  if (pending) return pending

  const request = (async () => {
    try {
      const response = await options.fetchImpl(
        `${options.apiUrl}/PublicHolidays/${year}/${countryCode}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        },
      )
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const holidays = parseNagerHolidays(await response.json())
      yearCache.set(key, {
        holidays,
        ok: true,
        expiresAt: options.now() + SUCCESS_TTL_MS,
      })
      return holidays
    } catch (error) {
      console.warn(
        `[holidays] Could not load ${countryCode} ${year} holidays; using fallback.`,
        error instanceof Error ? error.message : error,
      )
      // Keep serving the last good list if we had one; otherwise nothing from
      // the API (the env list still applies).
      const stale = cached?.ok ? cached.holidays : []
      yearCache.set(key, {
        holidays: stale,
        ok: cached?.ok ?? false,
        expiresAt: options.now() + FAILURE_TTL_MS,
      })
      return stale
    } finally {
      inFlight.delete(key)
    }
  })()

  inFlight.set(key, request)
  return request
}

/**
 * Holidays between startDate and endDate inclusive (YYYY-MM-DD). Never
 * throws for API problems.
 */
export async function getHolidaysForRange(
  startDate: string,
  endDate: string,
  options: HolidaySourceOptions = {},
): Promise<Holiday[]> {
  const env = options.env ?? process.env
  const envDates = readDailyReportConfig(env).holidays
  const countryCode = readCountryCode(env)

  let apiHolidays: Holiday[] = []
  if (countryCode) {
    const years = yearsInRange(startDate, endDate).slice(
      0,
      MAX_YEARS_PER_REQUEST,
    )
    const resolved = {
      fetchImpl: options.fetchImpl ?? fetch,
      now: options.now ?? Date.now,
      apiUrl: (env.HOLIDAY_API_URL?.trim() || DEFAULT_API_URL).replace(
        /\/+$/,
        '',
      ),
    }
    const perYear = await Promise.all(
      years.map((year) => fetchYear(year, countryCode, resolved)),
    )
    apiHolidays = perYear.flat()
  }

  return filterHolidaysInRange(
    mergeHolidays(apiHolidays, envDates),
    startDate,
    endDate,
  )
}

/** Test hook: clears the in-memory cache. */
export function resetHolidayCacheForTests() {
  yearCache.clear()
  inFlight.clear()
}
