import { OverflowReveal } from '#/components/ui/overflow-reveal'
import { SearchableCreatePopover } from '#/components/ui/searchable-create-popover'
import type { SearchableItem } from '#/components/ui/searchable-create-popover'
import { singleTagIds } from '#/lib/time-tracker/entry-draft'

export function TagPicker({
  tags,
  value,
  onChange,
  onCreate,
  disabled = false,
  bare = false,
  wrap = false,
}: {
  tags: SearchableItem[]
  value: string[]
  onChange: (ids: string[]) => void
  onCreate?: (name: string, color: string) => Promise<void>
  disabled?: boolean
  /** Borderless trigger variant for use inside the unified timer bar. */
  bare?: boolean
  wrap?: boolean
}) {
  const [selectedId] = singleTagIds(value)
  const sortedTags = selectedId
    ? [
        ...tags.filter((tag) => tag.id === selectedId),
        ...tags.filter((tag) => tag.id !== selectedId),
      ]
    : tags

  return (
    <SearchableCreatePopover
      items={sortedTags}
      value={selectedId}
      onChange={(id) => onChange(id ? [id] : [])}
      onCreate={onCreate}
      disabled={disabled}
      bare={bare}
      wrapTrigger={wrap}
      searchPlaceholder="Search tags…"
      emptyText="No tags found"
      createLabel="New tag"
      newNamePlaceholder="Tag name"
      defaultColor="#14b8a6"
      renderTrigger={(tag) => {
        if (!tag) {
          return <span className="text-smoke">No tag</span>
        }
        return (
          <OverflowReveal
            label={
              <span className="flex items-start gap-1.5">
                <span
                  aria-hidden="true"
                  className="mt-1 size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: tag.color }}
                />
                <span className="min-w-0 break-words">{tag.name}</span>
              </span>
            }
            className="flex min-w-0 flex-1 items-center"
            disabled={wrap}
          >
            <span
              data-overflow-check
              className={`min-w-0 max-w-full rounded-full px-1.5 py-0.5 text-left text-xs font-bold ${wrap ? 'line-clamp-2 [overflow-wrap:anywhere]' : 'block truncate'}`}
              style={{ backgroundColor: tag.color + '22', color: tag.color }}
            >
              {tag.name}
            </span>
          </OverflowReveal>
        )
      }}
    />
  )
}
