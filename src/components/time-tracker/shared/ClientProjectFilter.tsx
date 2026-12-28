import { usePickerSearch } from '#/components/ui/usePickerSearch'
import { memo, useId, useMemo } from 'react'
import { Building2, Check, ChevronsUpDown, FolderKanban } from 'lucide-react'
import type { TrackerState } from '#/lib/time-tracker/types'
import { cn } from '#/lib/utils'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover'
import {
  filterTriggerClass,
  filterPopoverClass,
  PickerSearch,
  filterListClass,
  filterOptionClass,
  filterOptionLabelClass,
  selectedOptionClass,
} from '#/components/ui/picker-styles'

type ClientProjectFilterClient = TrackerState['clients'][number]
type ClientProjectFilterProject = TrackerState['projects'][number]

export type ClientProjectFilterRow =
  | { kind: 'client'; client: ClientProjectFilterClient }
  | {
      kind: 'project'
      client: ClientProjectFilterClient
      project: ClientProjectFilterProject
    }

const MAX_VISIBLE_PROJECTS = 80

export function buildClientProjectFilterRows(
  clients: ClientProjectFilterClient[],
  projects: ClientProjectFilterProject[],
  search: string,
  maxVisibleProjects = MAX_VISIBLE_PROJECTS,
): { rows: ClientProjectFilterRow[]; truncated: boolean } {
  const tokens = search.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const projectsByClient = new Map<string, ClientProjectFilterProject[]>()

  for (const project of projects) {
    const clientProjects = projectsByClient.get(project.clientId)
    if (clientProjects) clientProjects.push(project)
    else projectsByClient.set(project.clientId, [project])
  }

  const matches = (...values: string[]) => {
    if (tokens.length === 0) return true
    const haystack = values.join(' ').toLowerCase()
    return tokens.every((token) => haystack.includes(token))
  }

  const rows: ClientProjectFilterRow[] = []
  let visibleProjectCount = 0
  let truncated = false

  for (const client of clients) {
    const clientProjects = projectsByClient.get(client.id) ?? []
    const clientMatches = matches(client.name)
    const matchingProjects =
      tokens.length === 0 || clientMatches
        ? clientProjects
        : clientProjects.filter((project) => matches(client.name, project.name))

    if (!clientMatches && matchingProjects.length === 0) continue
    if (
      matchingProjects.length > 0 &&
      visibleProjectCount >= maxVisibleProjects
    ) {
      truncated = true
      break
    }

    rows.push({ kind: 'client', client })
    for (const project of matchingProjects) {
      if (visibleProjectCount >= maxVisibleProjects) {
        truncated = true
        break
      }
      rows.push({ kind: 'project', client, project })
      visibleProjectCount++
    }
    if (truncated) break
  }

  return { rows, truncated }
}

export const ClientProjectFilter = memo(function ClientProjectFilter({
  clients,
  projects,
  clientId,
  projectId,
  onChange,
  className,
}: {
  className?: string
  clients: ClientProjectFilterClient[]
  projects: ClientProjectFilterProject[]
  clientId: string
  projectId: string
  onChange: (clientId: string, projectId: string) => void
}) {
  const { open, setPickerOpen, search, setSearch, inputRef, focusSearch } =
    usePickerSearch()
  const triggerId = useId()

  const selectedProject = projects.find((project) => project.id === projectId)
  const selectedClient = clients.find(
    (client) => client.id === (selectedProject?.clientId || clientId),
  )
  const triggerLabel = selectedProject
    ? `${selectedClient?.name ?? 'Unknown client'} / ${selectedProject.name}`
    : (selectedClient?.name ?? 'All clients & projects')

  const { rows, truncated } = useMemo(
    () =>
      open
        ? buildClientProjectFilterRows(clients, projects, search)
        : { rows: [] as ClientProjectFilterRow[], truncated: false },
    [clients, open, projects, search],
  )

  function handleSelect(nextClientId: string, nextProjectId: string) {
    onChange(nextClientId, nextProjectId)
    setPickerOpen(false)
  }

  return (
    <div className={cn('min-w-0 flex flex-col gap-1', className)}>
      <label htmlFor={triggerId} className="text-xs font-semibold text-smoke">
        Client / Project
      </label>
      <Popover open={open} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <button id={triggerId} type="button" className={filterTriggerClass}>
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                !selectedClient && 'text-smoke',
              )}
            >
              {triggerLabel}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-smoke" />
          </button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          sideOffset={4}
          collisionPadding={8}
          onOpenAutoFocus={focusSearch}
          className={cn(
            filterPopoverClass,
            'max-h-[min(var(--radix-popover-content-available-height),24rem)]',
          )}
        >
          <PickerSearch
            ref={inputRef}
            value={search}
            onChange={setSearch}
            placeholder="Search clients or projects..."
          />

          <div className={filterListClass}>
            {!search && (
              <button
                type="button"
                aria-pressed={!clientId && !projectId}
                onClick={() => handleSelect('', '')}
                className={cn(
                  filterOptionClass,
                  !clientId && !projectId && selectedOptionClass,
                )}
              >
                <Check
                  className={cn(
                    'size-4 shrink-0 text-primary',
                    (clientId || projectId) && 'opacity-0',
                  )}
                />
                <span>All clients &amp; projects</span>
              </button>
            )}

            {rows.length === 0 ? (
              <p className="m-0 px-3 py-4 text-center text-sm text-smoke">
                No clients or projects found.
              </p>
            ) : (
              rows.map((row) => {
                if (row.kind === 'client') {
                  const selected = row.client.id === clientId && !projectId
                  return (
                    <button
                      key={`client-${row.client.id}`}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => handleSelect(row.client.id, '')}
                      className={cn(
                        filterOptionClass,
                        'mt-1 font-semibold first:mt-0',
                        selected && selectedOptionClass,
                      )}
                    >
                      <Check
                        className={cn(
                          'size-4 shrink-0 text-primary',
                          !selected && 'opacity-0',
                        )}
                      />
                      <Building2 className="size-4 shrink-0 text-smoke" />
                      <span className={filterOptionLabelClass}>
                        {row.client.name}
                      </span>
                    </button>
                  )
                }

                const selected = row.project.id === projectId
                return (
                  <button
                    key={`project-${row.project.id}`}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => handleSelect(row.client.id, row.project.id)}
                    className={cn(
                      filterOptionClass,
                      'pl-8',
                      selected && selectedOptionClass,
                    )}
                  >
                    <Check
                      className={cn(
                        'size-4 shrink-0 text-primary',
                        !selected && 'opacity-0',
                      )}
                    />
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: row.project.color }}
                    />
                    <FolderKanban className="size-3.5 shrink-0 text-smoke" />
                    <span className={filterOptionLabelClass}>
                      {row.project.name}
                    </span>
                  </button>
                )
              })
            )}
            {truncated && (
              <p className="m-0 border-t border-stone px-3 py-2 text-xs text-smoke">
                Showing first {MAX_VISIBLE_PROJECTS} projects. Search to narrow
                results.
              </p>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </div>
  )
})
