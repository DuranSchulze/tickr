// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DailyRecapDialog } from './DailyRecapDialog'

const { getRecap, setLeave, missingDialog } = vi.hoisted(() => ({
  getRecap: vi.fn(),
  setLeave: vi.fn(),
  missingDialog: vi.fn((_props: { skipDates?: unknown[] }) => null),
}))

vi.mock('#/lib/server/daily-recap', () => ({
  getDailyRecapFn: getRecap,
  setDailyLeaveFn: setLeave,
}))
vi.mock('#/lib/time-tracker/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true }),
}))
vi.mock('./MissingWeekdayDialog', () => ({
  MissingWeekdayDialog: missingDialog,
}))
vi.mock('@tanstack/react-router', () => ({
  Link: ({
    children,
    onClick,
  }: {
    children: ReactNode
    onClick?: () => void
  }) => (
    <a
      href="/app/timesheet"
      onClick={(event) => {
        event.preventDefault()
        onClick?.()
      }}
    >
      {children}
    </a>
  ),
}))

const baseRecap = {
  date: '2026-12-21',
  dateLabel: 'Monday, Dec 21',
  dayKind: 'weekday',
  firstName: 'Zack',
  workspaceName: 'Work',
  timezone: 'Asia/Manila',
  status: 'NO_TIME',
  needsAnswer: true,
  leaveType: null,
  worked: '0h 0m',
  workedSeconds: 0,
  minimum: '8h 0m',
  minimumSeconds: 28_800,
  missing: '8h 0m',
  billable: '0h 0m',
  timeIn: '',
  timeOut: '',
  entryCount: 0,
  runningCount: 0,
  topEntries: [],
  timesheetWeekStart: '2026-12-21',
}

function renderDialog() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <DailyRecapDialog workspaceId="ws-1" userId="user-1" />
    </QueryClientProvider>,
  )
}

beforeAll(() => {
  // jsdom has no layout APIs, which the Radix select needs to open.
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterEach(() => {
  cleanup()
  getRecap.mockReset()
  setLeave.mockReset()
  missingDialog.mockClear()
  localStorage.clear()
})

describe('DailyRecapDialog leave type', () => {
  it('requires a leave type before saving the selected typed leave', async () => {
    getRecap.mockResolvedValueOnce(baseRecap)
    getRecap.mockResolvedValueOnce({
      ...baseRecap,
      status: 'LEAVE',
      needsAnswer: false,
      leaveType: 'SICK_LEAVE',
    })
    setLeave.mockResolvedValue('saved')
    renderDialog()

    const select = await screen.findByRole('combobox', {
      name: 'Leave type',
    })
    expect(select.textContent).toContain('Select leave type…')

    fireEvent.click(screen.getByRole('button', { name: 'Mark as leave' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Select Sick Leave or Vacation Leave to continue.',
    )
    expect(setLeave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(select)

    fireEvent.keyDown(select, { key: 'ArrowDown' })
    fireEvent.keyDown(
      await screen.findByRole('option', { name: 'Sick Leave' }),
      { key: 'Enter' },
    )
    expect(select.textContent).toContain('Sick Leave')
    expect(screen.queryByRole('alert')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Mark as Sick Leave' }))

    await waitFor(() =>
      expect(setLeave).toHaveBeenCalledWith({
        data: {
          workspaceId: 'ws-1',
          userId: 'user-1',
          date: '2026-12-21',
          onLeave: true,
          leaveType: 'SICK_LEAVE',
        },
      }),
    )
    expect(await screen.findByText(/is marked as Sick Leave/)).toBeTruthy()
  })

  it('shows the recorded leave type and withdraws it', async () => {
    getRecap.mockResolvedValueOnce({
      ...baseRecap,
      status: 'LEAVE',
      needsAnswer: false,
      leaveType: 'VACATION_LEAVE',
    })
    getRecap.mockResolvedValue(baseRecap)
    setLeave.mockResolvedValue('saved')
    renderDialog()

    expect(await screen.findByText(/is marked as Vacation Leave/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Undo leave' }))

    await waitFor(() =>
      expect(setLeave).toHaveBeenCalledWith({
        data: {
          workspaceId: 'ws-1',
          userId: 'user-1',
          date: '2026-12-21',
          onLeave: false,
        },
      }),
    )
  })
})

describe('DailyRecapDialog closing', () => {
  it('offers only adding time or marking leave for an unanswered day', async () => {
    getRecap.mockResolvedValue(baseRecap)
    renderDialog()

    expect(
      await screen.findByRole('link', { name: 'Add my time' }),
    ).toBeTruthy()
    expect(
      screen.getAllByRole('button').map((button) => button.textContent),
    ).toEqual(['Mark as leave', 'Close'])
  })

  it('does not ask again about a day that was closed unanswered', async () => {
    getRecap.mockResolvedValue(baseRecap)
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(setLeave).not.toHaveBeenCalled()

    // Reopening the app: neither prompt may repeat the date.
    cleanup()
    missingDialog.mockClear()
    renderDialog()
    await waitFor(() => expect(missingDialog).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).toBeNull()

    // A later check-in for Saturday still skips the closed weekday.
    cleanup()
    getRecap.mockResolvedValue({
      ...baseRecap,
      date: '2026-12-26',
      dayKind: 'saturday',
    })
    renderDialog()
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(missingDialog.mock.lastCall?.[0].skipDates).toEqual([
        '2026-12-26',
        '2026-12-21',
      ]),
    )
  })
})
