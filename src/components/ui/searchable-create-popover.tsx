import { usePickerSearch } from '#/components/ui/usePickerSearch'
import {
  filterPopoverClass,
  filterListClass,
  filterOptionClass,
  filterOptionLabelClass,
  filterTriggerClass,
  PickerSearch,
  selectedOptionClass,
} from '#/components/ui/picker-styles'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, ChevronsUpDown, Plus } from 'lucide-react'
import { cn } from '#/lib/utils'
import { useCanHover } from './overflow-reveal'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

export type SearchableItem = { id: string; name: string; color: string }

// Cap how many items mount at once. Opening the popover commits every row
// synchronously, so an uncapped list is what makes a large catalog slow.
const MAX_VISIBLE_ITEMS = 50

type Props = {
  items: SearchableItem[]
  value?: string
  onChange: (id: string | undefined) => void
  onCreate?: (name: string, color: string) => Promise<void>
  disabled?: boolean
  /** Borderless trigger variant for use inside the unified timer bar / rows. */
  bare?: boolean
  wrapTrigger?: boolean
  searchPlaceholder?: string
  emptyText?: string
  createLabel: string
  newNamePlaceholder: string
  defaultColor: string
  renderTrigger: (selected: SearchableItem | undefined) => ReactNode
}

export function SearchableCreatePopover({
  items,
  value,
  onChange,
  onCreate,
  disabled = false,
  bare = false,
  wrapTrigger = false,
  searchPlaceholder = 'Search…',
  emptyText = 'Nothing found',
  createLabel,
  newNamePlaceholder,
  defaultColor,
  renderTrigger,
}: Props) {
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState(defaultColor)
  const [createPending, setCreatePending] = useState(false)
  const canHover = useCanHover()
  const { open, setPickerOpen, search, setSearch, inputRef, focusSearch } =
    usePickerSearch(canHover)

  function handleOpenChange(nextOpen: boolean) {
    setPickerOpen(nextOpen)
    if (!nextOpen) setCreating(false)
  }

  const selectedItem = items.find((item) => item.id === value)

  const { filtered, truncated } = useMemo(() => {
    if (!open) return { filtered: [] as SearchableItem[], truncated: false }
    const q = search.toLowerCase()
    const matches = items.filter((i) => i.name.toLowerCase().includes(q))
    return {
      filtered: matches.slice(0, MAX_VISIBLE_ITEMS),
      truncated: matches.length > MAX_VISIBLE_ITEMS,
    }
  }, [open, items, search])

  function handleSelect(id: string) {
    onChange(value === id ? undefined : id)
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault()
    if (!onCreate || !newName.trim()) return
    setCreatePending(true)
    try {
      await onCreate(newName.trim(), newColor)
      setNewName('')
      setNewColor(defaultColor)
      setCreating(false)
    } finally {
      setCreatePending(false)
    }
  }

  return (
    <Popover open={open} onOpenChange={disabled ? undefined : handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={
            bare
              ? 'flex h-full w-full min-w-0 items-center gap-2 px-3 text-sm font-semibold text-foreground transition-colors hover:bg-accent/50 disabled:cursor-not-allowed disabled:text-smoke'
              : cn(
                  filterTriggerClass,
                  'font-semibold',
                  wrapTrigger ? 'h-auto min-h-control py-1.5' : 'h-control',
                )
          }
        >
          <span className="flex min-w-0 flex-1 items-center gap-1 overflow-hidden">
            {renderTrigger(selectedItem)}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-smoke" />
        </button>
      </PopoverTrigger>

      {/* Dropdown — rendered in a portal so it's never clipped by an
          overflow-hidden ancestor (timer bar) or overflow-x-auto table. */}
      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={8}
        onOpenAutoFocus={focusSearch}
        className={filterPopoverClass}
      >
        <PickerSearch
          ref={inputRef}
          value={search}
          onChange={setSearch}
          placeholder={searchPlaceholder}
        />
        <div className={filterListClass}>
          {filtered.length === 0 ? (
            <p className="px-3 py-2 text-xs text-smoke">{emptyText}</p>
          ) : (
            filtered.map((item) => {
              const checked = item.id === value
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={checked}
                  onClick={() => handleSelect(item.id)}
                  className={cn(
                    filterOptionClass,
                    checked && selectedOptionClass,
                  )}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className={filterOptionLabelClass}>{item.name}</span>
                  {checked && (
                    <Check className="size-3.5 shrink-0 text-primary" />
                  )}
                </button>
              )
            })
          )}
          {truncated && (
            <p className="px-3 py-2 text-xs text-smoke">
              Showing first {MAX_VISIBLE_ITEMS} — type to narrow results.
            </p>
          )}
        </div>
        {onCreate && (
          <div className="border-t border-stone p-2">
            {creating ? (
              <form onSubmit={handleCreate} className="grid gap-2">
                <div className="flex gap-2">
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder={newNamePlaceholder}
                    aria-label={newNamePlaceholder}
                    className="h-10 flex-1 scroll-mt-24 rounded-md border border-stone bg-eggshell px-2 text-sm text-foreground outline-none focus:border-ink sm:h-8"
                  />
                  <input
                    type="color"
                    value={newColor}
                    onChange={(e) => setNewColor(e.target.value)}
                    title="Pick a color"
                    aria-label="Color"
                    className="h-8 w-10 cursor-pointer rounded-md border border-stone bg-eggshell p-0.5"
                  />
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="submit"
                    disabled={createPending || !newName.trim()}
                    className="flex-1 rounded-full bg-primary-action py-1.5 text-xs font-semibold text-primary-action-foreground hover:bg-primary-action/85 disabled:bg-muted disabled:text-smoke"
                  >
                    {createPending ? 'Creating…' : 'Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreating(false)
                      setNewName('')
                    }}
                    className="rounded-full border border-stone px-2.5 py-1.5 text-xs font-semibold text-graphite hover:bg-warm-taupe"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreating(true)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-semibold text-primary hover:bg-primary/15"
              >
                <Plus className="size-3.5" />
                {createLabel}
              </button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
