import { useCallback, useMemo } from 'react'
import { Search, X } from 'lucide-react'
import type { TrackerState } from '#/lib/time-tracker/types'
import { Button } from '#/components/ui/button'
import { FilterSelect } from '#/components/ui/filter-select'
import { MultiSelectCombobox } from '#/components/ui/multi-select-combobox'
import { ClientProjectFilter } from '#/components/time-tracker/shared/ClientProjectFilter'
import type { AnalyticsScopeSearch } from './analytics.utils'

export type AnalyticsFilters = {
  projectId?: string
  clientId?: string
  tagIds?: string // comma-separated
  memberIds?: string // comma-separated
  billable?: 'true' | 'false'
  page?: number
  pageSize?: number
}

export function AnalyticsFilterBar({
  state,
  filters,
  selectedScope,
  onChange,
  onSearch,
  onClear,
}: {
  state: TrackerState
  filters: AnalyticsFilters
  selectedScope: AnalyticsScopeSearch
  onChange: (updates: Partial<AnalyticsFilters>) => void
  onSearch: () => void
  onClear: () => void
}) {
  const currentMember = state.members.find(
    (m) => m.id === state.currentMemberId,
  )
  const permissionLevel = currentMember?.permissionLevel ?? 'EMPLOYEE'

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
    filters.tagIds ||
    filters.memberIds ||
    filters.billable,
  )

  const showMemberFilter =
    selectedScope !== 'personal' &&
    (permissionLevel === 'OWNER' ||
      permissionLevel === 'ADMIN' ||
      permissionLevel === 'MANAGER')

  const billableOptions = useMemo(
    () => [
      { value: '', label: 'All entries' },
      { value: 'true', label: 'Billable only' },
      { value: 'false', label: 'Non-billable only' },
    ],
    [],
  )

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
        items.push({ value: m.id, label: m.name || m.email })
        return items
      }, []),
    [state.members],
  )

  const handleBillableChange = useCallback(
    (v: string) =>
      onChange({
        billable: v === 'true' ? 'true' : v === 'false' ? 'false' : undefined,
        page: undefined,
      }),
    [onChange],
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
    <div className="grid min-w-0 grid-cols-1 gap-3 rounded-xl bg-warm-taupe p-3 sm:grid-cols-2 sm:p-4 lg:flex lg:flex-wrap lg:items-end">
      <FilterSelect
        label="Billable"
        className="lg:min-w-44"
        value={filters.billable ?? ''}
        onChange={handleBillableChange}
        options={billableOptions}
      />

      <ClientProjectFilter
        className="sm:col-span-2 lg:w-80"
        clients={state.clients}
        projects={state.projects}
        clientId={filters.clientId ?? ''}
        projectId={filters.projectId ?? ''}
        onChange={handleClientProjectChange}
      />

      <div className="min-w-0 lg:w-44">
        <MultiSelectCombobox
          label="Tags"
          values={tagIdList}
          onChange={handleTagsChange}
          options={tagOptions}
        />
      </div>

      {showMemberFilter && (
        <div className="min-w-0 lg:w-44">
          <MultiSelectCombobox
            label="Members"
            values={memberIdList}
            onChange={handleMembersChange}
            options={memberOptions}
          />
        </div>
      )}

      {hasActiveFilters && (
        <Button
          type="button"
          variant="ghost"
          onClick={onClear}
          className="h-control self-end"
        >
          <X className="size-3.5" />
          Clear filters
        </Button>
      )}

      {/* Search / Apply button — commits draft filters to URL */}
      <button
        type="button"
        onClick={onSearch}
        className="inline-flex h-control w-full items-center justify-center gap-1.5 self-end rounded-full bg-primary-action px-4 text-sm font-bold text-primary-action-foreground shadow-[var(--shadow-whisper)] transition-all sm:w-auto"
      >
        <Search className="size-3.5" />
        Search
      </button>
    </div>
  )
}
