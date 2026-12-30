import { useCallback, useMemo } from 'react'
import { Search, SlidersHorizontal, X } from 'lucide-react'
import type { TrackerState } from '#/lib/time-tracker/types'
import { FilterSelect } from '#/components/ui/filter-select'
import { MultiSelectCombobox } from '#/components/ui/multi-select-combobox'
import { ClientProjectFilter } from '#/components/time-tracker/shared/ClientProjectFilter'

export type ReportsFilters = {
  departmentId?: string
  clientId?: string
  projectId?: string
  taskId?: string
  tagIds?: string // comma-separated
  memberIds?: string // comma-separated
  status?: 'all' | 'completed' | 'running'
  description?: string
  billable?: 'true' | 'false'
  page?: number
  pageSize?: number
}

export function ReportsFilterBar({
  state,
  filters,
  onChange,
  onSearch,
  onClear,
  selectedMemberId: _selectedMemberId,
}: {
  state: TrackerState
  filters: ReportsFilters
  selectedMemberId?: string
  onChange: (updates: Partial<ReportsFilters>) => void
  onSearch: () => void
  onClear: () => void
}) {
  void _selectedMemberId
  const currentMember = state.members.find(
    (m) => m.id === state.currentMemberId,
  )
  const permissionLevel = currentMember?.permissionLevel ?? 'EMPLOYEE'
  const isManagerOrAbove = permissionLevel !== 'EMPLOYEE'
  const isOwnerOrAdmin =
    permissionLevel === 'OWNER' || permissionLevel === 'ADMIN'

  const tagIdList = useMemo(
    () => (filters.tagIds ? filters.tagIds.split(',').filter(Boolean) : []),
    [filters.tagIds],
  )
  const memberIdList = useMemo(
    () =>
      filters.memberIds ? filters.memberIds.split(',').filter(Boolean) : [],
    [filters.memberIds],
  )

  const hasActiveFilters = Boolean(
    filters.projectId ||
    filters.clientId ||
    filters.departmentId ||
    filters.taskId ||
    filters.tagIds ||
    filters.memberIds ||
    filters.status ||
    filters.description ||
    filters.billable,
  )

  const activeFilterCount = useMemo(
    () =>
      [
        filters.projectId,
        filters.clientId,
        filters.departmentId,
        filters.taskId,
        filters.tagIds,
        filters.memberIds,
        filters.status,
        filters.description,
        filters.billable,
      ].filter(Boolean).length,
    [filters],
  )

  const statusOptions = useMemo(
    () => [
      { value: '', label: 'All entries' },
      { value: 'completed', label: 'Completed only' },
      { value: 'running', label: 'Running only' },
    ],
    [],
  )

  const billableOptions = useMemo(
    () => [
      { value: '', label: 'All entries' },
      { value: 'true', label: 'Billable only' },
      { value: 'false', label: 'Non-billable only' },
    ],
    [],
  )

  const departmentOptions = useMemo(() => {
    const items: { value: string; label: string }[] = [
      { value: '', label: 'All departments' },
    ]
    for (const d of state.departments) {
      items.push({ value: d.id, label: d.name })
    }
    return items
  }, [state.departments])

  const tagOptions = useMemo(
    () =>
      state.tags.map((t) => ({
        value: t.id,
        label: t.name,
        color: t.color,
      })),
    [state.tags],
  )

  const memberOptions = useMemo(
    () =>
      state.members.reduce<{ value: string; label: string }[]>((items, m) => {
        if (m.status !== 'ACTIVE') return items
        // When a department is selected, only offer members of that department.
        if (filters.departmentId && m.departmentId !== filters.departmentId) {
          return items
        }
        items.push({ value: m.id, label: m.name || m.email })
        return items
      }, []),
    [filters.departmentId, state.members],
  )

  const handleDescriptionChange = useCallback(
    (v: string) =>
      onChange({
        description: v || undefined,
        page: undefined,
      }),
    [onChange],
  )

  const handleStatusChange = useCallback(
    (v: string) =>
      onChange({
        status:
          v === 'completed'
            ? 'completed'
            : v === 'running'
              ? 'running'
              : undefined,
        page: undefined,
      }),
    [onChange],
  )

  const handleBillableChange = useCallback(
    (v: string) =>
      onChange({
        billable: v === 'true' ? 'true' : v === 'false' ? 'false' : undefined,
        page: undefined,
      }),
    [onChange],
  )

  const handleDepartmentChange = useCallback(
    (v: string) => {
      const departmentId = v || undefined
      // Keep only member selections that belong to the newly chosen
      // department so the Members filter stays consistent with it.
      const nextMemberIds = departmentId
        ? memberIdList.filter((memberId) =>
            state.members.some(
              (m) => m.id === memberId && m.departmentId === departmentId,
            ),
          )
        : memberIdList
      onChange({
        departmentId,
        memberIds:
          nextMemberIds.length > 0 ? nextMemberIds.join(',') : undefined,
        page: undefined,
      })
    },
    [memberIdList, onChange, state.members],
  )

  const handleClientProjectChange = useCallback(
    (clientId: string, projectId: string) =>
      onChange({
        clientId: clientId || undefined,
        projectId: projectId || undefined,
        page: undefined,
      }),
    [onChange],
  )

  const handleTagsChange = useCallback(
    (ids: string[]) =>
      onChange({
        tagIds: ids.length > 0 ? ids.join(',') : undefined,
        page: undefined,
      }),
    [onChange],
  )

  const handleMembersChange = useCallback(
    (ids: string[]) =>
      onChange({
        memberIds: ids.length > 0 ? ids.join(',') : undefined,
        page: undefined,
      }),
    [onChange],
  )

  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-warm-taupe">
      {/* Bar header — title + active count, actions on the right */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone px-4 py-2.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <SlidersHorizontal className="size-4 shrink-0 text-smoke" />
          <h2 className="m-0 text-sm font-bold text-foreground">Filters</h2>
          {activeFilterCount > 0 && (
            <span className="shrink-0 rounded-full bg-primary/15 px-2 py-0.5 text-xs font-semibold text-primary">
              {activeFilterCount} active
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {hasActiveFilters && (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex h-control items-center gap-1.5 rounded-xl px-2.5 text-xs font-semibold text-smoke transition-colors hover:bg-accent hover:text-foreground"
            >
              <X className="size-3.5" />
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onSearch}
            className="inline-flex h-control items-center gap-1.5 rounded-full bg-primary-action px-3.5 text-sm font-bold text-primary-action-foreground shadow-[var(--shadow-whisper)] transition-all active:translate-y-px"
          >
            <Search className="size-3.5" />
            Search
          </button>
        </div>
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-3 p-4 sm:grid-cols-2 sm:p-5 lg:grid-cols-3">
        {/* Description — full width */}
        <div className="min-w-0 flex flex-col gap-1 sm:col-span-2 lg:col-span-3">
          <label className="text-xs font-semibold text-smoke">
            Description
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-smoke" />
            <input
              type="text"
              value={filters.description ?? ''}
              onChange={(e) => handleDescriptionChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSearch()
              }}
              placeholder="Search by description…"
              className="h-control w-full rounded-xl border border-stone bg-eggshell pl-9 pr-8 text-sm text-foreground placeholder:text-smoke transition-colors focus:outline-none focus:ring-2 focus:ring-primary/40"
            />
            {filters.description && (
              <button
                type="button"
                onClick={() => handleDescriptionChange('')}
                aria-label="Clear description search"
                className="absolute right-2 top-1/2 grid size-6 -translate-y-1/2 place-items-center rounded-full text-smoke transition-colors hover:bg-accent hover:text-foreground"
              >
                <X className="size-3.5" />
              </button>
            )}
          </div>
        </div>
        <FilterSelect
          label="Status"
          value={filters.status === 'all' ? '' : (filters.status ?? '')}
          onChange={handleStatusChange}
          options={statusOptions}
        />

        {/* Department — only for managers and above */}
        {(isOwnerOrAdmin || (isManagerOrAbove && !filters.departmentId)) && (
          <FilterSelect
            label="Department"
            value={filters.departmentId ?? ''}
            onChange={handleDepartmentChange}
            options={departmentOptions}
          />
        )}
        <ClientProjectFilter
          clients={state.clients}
          projects={state.projects}
          clientId={filters.clientId ?? ''}
          projectId={filters.projectId ?? ''}
          onChange={handleClientProjectChange}
        />
        <MultiSelectCombobox
          label="Tags"
          values={tagIdList}
          onChange={handleTagsChange}
          options={tagOptions}
        />

        {/* Members — managers and above */}
        {isManagerOrAbove && (
          <MultiSelectCombobox
            placeholder="All members"
            label={
              filters.departmentId
                ? `Members · ${
                    state.departments.find((d) => d.id === filters.departmentId)
                      ?.name ?? ''
                  }`
                : 'Members'
            }
            values={memberIdList}
            onChange={handleMembersChange}
            options={memberOptions}
          />
        )}
        <FilterSelect
          label="Billable"
          value={filters.billable ?? ''}
          onChange={handleBillableChange}
          options={billableOptions}
        />
      </div>
    </div>
  )
}
