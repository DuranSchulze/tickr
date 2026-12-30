// @vitest-environment jsdom

import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type {
  LeaderboardEntry,
  RewardLeaderboardFields,
  WorkspaceLeaderboard,
} from '#/lib/server/tracker/leaderboard.server'
import { LeaderboardList } from './LeaderboardDrawer'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

function entry(
  overrides: Partial<LeaderboardEntry> & { memberId: string },
): LeaderboardEntry {
  return {
    displayName: 'Member',
    image: null,
    rank: 1,
    score: 90,
    grade: 'A',
    badge: 'Platinum',
    activeDays: 5,
    elapsedWorkdays: 6,
    ...overrides,
  }
}

describe('LeaderboardList', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('renders ranked members and highlights your row when you are in the top 10', () => {
    act(() =>
      root.render(
        <LeaderboardList
          data={{
            month: '2026-09',
            periodLabel: 'Sep 1 – 15',
            periodStart: '2026-09-01',
            periodEnd: '2026-09-15',
            inProgress: true,
            totalRanked: 2,
            top: [
              entry({
                memberId: 'm1',
                displayName: 'Alice Santos',
                rank: 1,
                score: 98,
              }),
              entry({
                memberId: 'm2',
                displayName: 'Beto Cruz',
                rank: 2,
                score: 91,
                grade: 'B',
                badge: 'Gold',
              }),
            ],
            you: entry({
              memberId: 'm2',
              displayName: 'Beto Cruz',
              rank: 2,
              score: 91,
            }),
          }}
        />,
      ),
    )

    expect(container.textContent).toContain('Alice Santos')
    expect(container.textContent).toContain('Beto Cruz')
    expect(container.textContent).toContain('Ranked 2 members')
    expect(
      container.querySelector('span')?.textContent !== undefined &&
        Array.from(container.querySelectorAll('span')).some(
          (span) => span.textContent === 'You',
        ),
    ).toBe(true)
  })

  it('pins your standing below the list when you are outside the top 10', () => {
    act(() =>
      root.render(
        <LeaderboardList
          data={{
            month: '2026-09',
            periodLabel: 'Sep 1 – 15',
            periodStart: '2026-09-01',
            periodEnd: '2026-09-15',
            inProgress: true,
            totalRanked: 12,
            top: [
              entry({
                memberId: 'm1',
                displayName: 'Alice Santos',
                rank: 1,
                score: 98,
              }),
            ],
            you: entry({
              memberId: 'm12',
              displayName: 'Zoe Reyes',
              rank: 12,
              score: 61,
              grade: 'C',
              badge: 'Silver',
            }),
          }}
        />,
      ),
    )

    expect(container.textContent).toContain('Your standing')
    expect(container.textContent).toContain('Zoe Reyes')
    expect(container.textContent).toContain('Ranked 12 members')
  })

  it('renders an empty state when nobody has tracked time yet', () => {
    act(() =>
      root.render(
        <LeaderboardList
          data={{
            month: '2026-09',
            periodLabel: 'Sep 1 – 15',
            periodStart: '2026-09-01',
            periodEnd: '2026-09-15',
            inProgress: true,
            totalRanked: 0,
            top: [],
            you: null,
          }}
        />,
      ),
    )

    expect(container.textContent).toContain(
      'No members with tracked time in this pay period yet.',
    )
  })
})

function rewardEntry(
  overrides: Partial<LeaderboardEntry & RewardLeaderboardFields> & {
    memberId: string
  },
) {
  return {
    ...entry(overrides),
    coverage: 70,
    onTime: 30,
    provisional: false,
    closedDays: 6,
    onTimeDays: 6,
    ...overrides,
  }
}

function rewardBoard(
  overrides: Partial<WorkspaceLeaderboard> = {},
): WorkspaceLeaderboard {
  return {
    formula: 'reward',
    pilot: true,
    rules: {
      coverageWeight: 70,
      onTimeWeight: 30,
      onTimeWindowHours: 24,
      syncGraceMinutes: 15,
      minClosedDays: 3,
    },
    yourDays: {
      counted: [
        { dateKey: '2026-09-01', coverage: 1, onTime: true, closed: true },
      ],
      excluded: [
        { dateKey: '2026-09-02', reason: 'leave' },
        { dateKey: '2026-09-03', reason: 'holiday' },
      ],
    },
    month: '2026-09',
    periodLabel: 'Sep 1 – 15',
    periodStart: '2026-09-01',
    periodEnd: '2026-09-15',
    inProgress: true,
    totalRanked: 3,
    top: [
      rewardEntry({
        memberId: 'm1',
        displayName: 'Alice Santos',
        rank: 1,
        score: 100,
      }),
      rewardEntry({
        memberId: 'm2',
        displayName: 'Beto Cruz',
        rank: 1,
        score: 100,
      }),
      rewardEntry({
        memberId: 'm3',
        displayName: 'Cara Lim',
        rank: 3,
        score: 64,
        grade: 'C',
        badge: 'Silver',
        coverage: 34,
        onTime: 30,
        provisional: true,
      }),
    ],
    you: rewardEntry({
      memberId: 'm1',
      displayName: 'Alice Santos',
      rank: 1,
      score: 100,
    }),
    ...overrides,
  }
}

describe('LeaderboardList — logging reward (TIM-1)', () => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>

  beforeEach(() => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  it('shows shared ranks, coverage and on-time parts, grades, and provisional text (REQ-6, REQ-8)', () => {
    act(() => root.render(<LeaderboardList data={rewardBoard()} />))
    const rows = Array.from(container.querySelectorAll('li[aria-label]'))
    const labels = rows.map((row) => row.getAttribute('aria-label'))
    expect(labels).toEqual([
      'Rank 1, Alice Santos, score 100, grade A',
      'Rank 1, Beto Cruz, score 100, grade A',
      'Rank 3, Cara Lim, score 64, grade C, provisional',
    ])
    expect(container.textContent).toContain('Coverage 34/70 · On time 30/30')
    expect(container.textContent).toContain('Provisional')
    expect(container.textContent).toContain('C · Silver')
    const bars = container.querySelectorAll('[role="progressbar"]')
    expect(bars[2].getAttribute('aria-valuenow')).toBe('64')
    expect(bars[2].getAttribute('aria-valuemax')).toBe('100')
  })

  it('explains the reward, the deadline and grace, and your excluded days (REQ-1, REQ-3, REQ-4, REQ-5)', () => {
    act(() => root.render(<LeaderboardList data={rewardBoard()} />))
    const text = container.textContent
    expect(text).toContain(
      'This board rewards consistent, complete logging of your tasks and time.',
    )
    expect(text).toContain('24 hours after the day')
    expect(text).toContain('15 minutes after that deadline')
    expect(text).toContain(
      'Manual entries and timer entries both count in full.',
    )
    expect(text).toContain('Equal scores share a rank')
    expect(text).toMatch(/Sep 2 — not counted: leave/)
    expect(text).toMatch(/Sep 3 — not counted: holiday/)
  })

  it('uses logging language, never performance or productivity wording (REQ-1)', () => {
    act(() => root.render(<LeaderboardList data={rewardBoard()} />))
    expect(container.textContent).not.toMatch(/performance|productivity|worst/i)
  })

  it('has a reward empty state with the explanation', () => {
    act(() =>
      root.render(
        <LeaderboardList
          data={rewardBoard({
            top: [],
            you: null,
            totalRanked: 0,
            yourDays: undefined,
          })}
        />,
      ),
    )
    expect(container.textContent).toContain(
      'No members have logged time in this pay period yet.',
    )
    expect(container.textContent).toContain('How the logging reward works')
  })
})
