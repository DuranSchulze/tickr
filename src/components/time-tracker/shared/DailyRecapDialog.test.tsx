// @vitest-environment jsdom
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { DailyRecapDialog } from './DailyRecapDialog'

const { getRecap, setLeave, confirmMissing } = vi.hoisted(() => ({
  getRecap: vi.fn(),
  setLeave: vi.fn(),
  confirmMissing: vi.fn(),
}))

vi.mock('#/lib/server/daily-recap', () => ({
  getDailyRecapFn: getRecap,
  setDailyLeaveFn: setLeave,
}))
vi.mock('#/lib/server/missing-weekday', () => ({
  confirmMissingWeekdayFn: confirmMissing,
}))
vi.mock('#/lib/time-tracker/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true }),
}))
vi.mock('./MissingWeekdayDialog', () => ({
  MissingWeekdayDialog: () => null,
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

afterEach(() => {
  cleanup()
  getRecap.mockReset()
  setLeave.mockReset()
  confirmMissing.mockReset()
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

    const select = await screen.findByLabelText<HTMLSelectElement>('Leave type')
    expect(select.value).toBe('')

    fireEvent.click(screen.getByRole('button', { name: 'Mark as leave' }))
    expect((await screen.findByRole('alert')).textContent).toContain(
      'Select Sick Leave or Vacation Leave to continue.',
    )
    expect(setLeave).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(select)

    fireEvent.change(select, { target: { value: 'SICK_LEAVE' } })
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
