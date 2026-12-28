// @vitest-environment jsdom

import { act } from 'react'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TimeEntry } from '#/lib/time-tracker/types'
import { EntryCard } from './EntryCard'
import { EntryRow } from './EntryRow'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

vi.mock('../pickers/ClientProjectPicker', () => ({
  ClientProjectPicker: () => null,
}))
vi.mock('../pickers/TagPicker', () => ({ TagPicker: () => null }))
vi.mock('./BillableToggleButton', () => ({ BillableToggleButton: () => null }))
vi.mock('#/components/ui/popover', () => ({
  Popover: () => null,
  PopoverContent: () => null,
  PopoverTrigger: () => null,
}))
// Render menu items inline; Radix menus need real pointer events.
vi.mock('#/components/ui/dropdown-menu', () => {
  const Pass = ({ children }: { children?: ReactNode }) => <>{children}</>
  return {
    DropdownMenu: Pass,
    DropdownMenuContent: Pass,
    DropdownMenuTrigger: () => null,
    DropdownMenuSeparator: () => null,
    DropdownMenuItem: ({
      children,
      onClick,
    }: {
      children?: ReactNode
      onClick?: () => void
    }) => (
      <button type="button" onClick={onClick}>
        {children}
      </button>
    ),
  }
})
vi.mock('#/components/ui/confirm-dialog', () => ({
  ConfirmDialog: (props: {
    open: boolean
    description: string
    onConfirm: () => void
  }) =>
    props.open ? (
      <div role="dialog">
        {props.description}
        <button type="button" onClick={props.onConfirm}>
          Confirm
        </button>
      </div>
    ) : null,
}))

const completed: TimeEntry = {
  id: 'entry-1',
  workspaceMemberId: 'member-1',
  description: 'Site visit',
  projectId: 'project-1',
  taskId: null,
  tagIds: [],
  billable: false,
  startedAt: '2026-08-25T09:05:00.000Z',
  endedAt: '2026-08-25T09:35:00.000Z',
  durationSeconds: 1800,
  notes: '',
  entrySource: 'TIMER',
  createdAt: '2026-08-25T09:05:00.000Z',
}

describe.each(['row', 'card'] as const)('Duplicate action (%s)', (layout) => {
  let container: HTMLDivElement
  let root: ReturnType<typeof createRoot>
  const onDuplicate = vi.fn()

  beforeEach(() => {
    onDuplicate.mockReset()
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
  })

  function render(entry: TimeEntry, isSubEntry = false) {
    const shared = {
      entry,
      isSubEntry,
      projects: [],
      tags: [],
      currency: 'USD',
      rateLookup: () => 0,
      pending: false,
      formatTime: String,
      onStartEdit: vi.fn(),
      onResume: vi.fn(),
      onDuplicate,
      onDelete: vi.fn(),
    }
    act(() => {
      root.render(
        layout === 'card' ? (
          <EntryCard {...shared} />
        ) : (
          <table>
            <tbody>
              <EntryRow
                {...shared}
                clients={[]}
                projectTasks={[]}
                onUpdate={vi.fn()}
              />
            </tbody>
          </table>
        ),
      )
    })
  }

  const button = (label: string) =>
    Array.from(container.querySelectorAll('button')).find(
      (element) => element.textContent.trim() === label,
    )

  it.each([false, true])(
    'confirms with same date and time copy (grouped child: %s)',
    (isSubEntry) => {
      render(completed, isSubEntry)
      act(() => button('Duplicate')?.click())

      expect(container.querySelector('[role="dialog"]')?.textContent).toContain(
        'same date and time as the original',
      )

      act(() => button('Confirm')?.click())
      expect(onDuplicate).toHaveBeenCalledWith('entry-1')
    },
  )

  it('hides Duplicate but keeps Delete for a running entry', () => {
    render({ ...completed, endedAt: null, durationSeconds: 0 })

    expect(button('Duplicate')).toBeUndefined()
    expect(button('Delete')).toBeDefined()
  })
})
