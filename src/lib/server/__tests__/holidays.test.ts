import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getHolidaysForRange,
  resetHolidayCacheForTests,
} from '../holidays.server'

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

const PH_2026 = [
  { date: '2026-12-25', name: 'Christmas Day', global: true },
  { date: '2026-12-30', name: 'Rizal Day', global: true },
]

describe('getHolidaysForRange', () => {
  afterEach(() => {
    resetHolidayCacheForTests()
    vi.restoreAllMocks()
  })

  it('merges API holidays with env dates and filters to the range', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse(PH_2026))
    const holidays = await getHolidaysForRange('2026-12-20', '2026-12-26', {
      env: { DAILY_REPORT_HOLIDAYS: '2026-12-21,2026-12-25,2027-01-02' },
      fetchImpl,
    })

    expect(fetchImpl).toHaveBeenCalledWith(
      'https://date.nager.at/api/v3/PublicHolidays/2026/PH',
      expect.any(Object),
    )
    expect(holidays).toEqual([
      { date: '2026-12-21', name: 'Holiday', source: 'env' },
      { date: '2026-12-25', name: 'Christmas Day', source: 'api' },
    ])
  })

  it('caches each year and fetches every year a range touches', async () => {
    const fetchImpl = vi.fn(async (url: string) =>
      jsonResponse(
        url.includes('/2027/')
          ? [{ date: '2027-01-01', name: "New Year's Day" }]
          : PH_2026,
      ),
    )
    const options = { env: {}, fetchImpl }

    const first = await getHolidaysForRange('2026-12-28', '2027-01-03', options)
    await getHolidaysForRange('2026-12-01', '2027-01-31', options)

    expect(first.map((h) => h.date)).toEqual(['2026-12-30', '2027-01-01'])
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('falls back to the env list when the API fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchImpl = vi.fn(async () => {
      throw new Error('network down')
    })
    const holidays = await getHolidaysForRange('2026-03-01', '2026-03-31', {
      env: { DAILY_REPORT_HOLIDAYS: '2026-03-20' },
      fetchImpl,
    })
    expect(holidays).toEqual([
      { date: '2026-03-20', name: 'Holiday', source: 'env' },
    ])
  })

  it('treats a non-OK response as a failure without throwing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const fetchImpl = vi.fn(async () => jsonResponse({}, 503))
    await expect(
      getHolidaysForRange('2026-12-01', '2026-12-31', { env: {}, fetchImpl }),
    ).resolves.toEqual([])
  })

  it('keeps serving the last good list after a later failure', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    let now = 0
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(PH_2026))
      .mockRejectedValueOnce(new Error('timeout'))
    const options = { env: {}, fetchImpl, now: () => now }

    await getHolidaysForRange('2026-12-01', '2026-12-31', options)
    now = 25 * 60 * 60 * 1000 // past the 24h success TTL
    const holidays = await getHolidaysForRange(
      '2026-12-01',
      '2026-12-31',
      options,
    )

    expect(fetchImpl).toHaveBeenCalledTimes(2)
    expect(holidays.map((h) => h.name)).toEqual(['Christmas Day', 'Rizal Day'])
  })

  it('skips the API entirely when HOLIDAY_COUNTRY_CODE is off', async () => {
    const fetchImpl = vi.fn()
    const holidays = await getHolidaysForRange('2026-12-01', '2026-12-31', {
      env: { HOLIDAY_COUNTRY_CODE: 'off', DAILY_REPORT_HOLIDAYS: '2026-12-08' },
      fetchImpl,
    })
    expect(fetchImpl).not.toHaveBeenCalled()
    expect(holidays).toEqual([
      { date: '2026-12-08', name: 'Holiday', source: 'env' },
    ])
  })

  it('uses a configured country code and API URL', async () => {
    const fetchImpl = vi.fn(async () => jsonResponse([]))
    await getHolidaysForRange('2026-01-01', '2026-01-31', {
      env: {
        HOLIDAY_COUNTRY_CODE: 'sg',
        HOLIDAY_API_URL: 'https://holidays.internal/api/v3/',
      },
      fetchImpl,
    })
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://holidays.internal/api/v3/PublicHolidays/2026/SG',
      expect.any(Object),
    )
  })
})
