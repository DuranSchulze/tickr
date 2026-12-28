import { usePickerSearch } from '#/components/ui/usePickerSearch'
import { memo, useId } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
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
} from './picker-styles'

export const MultiSelectCombobox = memo(function MultiSelectCombobox({
  label,
  values,
  onChange,
  options,
  placeholder = `All ${label.toLowerCase()}`,
}: {
  label: string
  placeholder?: string
  values: string[]
  onChange: (ids: string[]) => void
  options: { value: string; label: string; color?: string }[]
}) {
  const { open, setPickerOpen, search, setSearch, inputRef, focusSearch } =
    usePickerSearch()
  const triggerId = useId()

  function toggle(id: string) {
    if (values.includes(id)) {
      onChange(values.filter((v) => v !== id))
    } else {
      onChange([...values, id])
    }
  }

  const searchTerm = search.trim().toLowerCase()
  const filtered = searchTerm
    ? options.filter((o) => o.label.toLowerCase().includes(searchTerm))
    : options

  const buttonLabel =
    values.length === 0
      ? placeholder
      : values.length === 1
        ? (options.find((o) => o.value === values[0])?.label ?? label)
        : `${label} · ${values.length}`

  return (
    <div className="min-w-0 flex flex-col gap-1">
      <label htmlFor={triggerId} className="text-xs font-semibold text-smoke">
        {label}
      </label>
      <Popover open={open} onOpenChange={setPickerOpen}>
        <PopoverTrigger asChild>
          <button id={triggerId} type="button" className={filterTriggerClass}>
            <span
              className={cn(
                'min-w-0 flex-1 truncate',
                values.length === 0 && 'text-smoke',
              )}
            >
              {buttonLabel}
            </span>
            <ChevronsUpDown className="size-4 shrink-0 text-smoke" />
          </button>
        </PopoverTrigger>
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
            placeholder={`Search ${label.toLowerCase()}...`}
          />
          <div className={filterListClass}>
            {filtered.length === 0 ? (
              <div className="px-3 py-4 text-center text-sm text-smoke">
                No results
              </div>
            ) : (
              filtered.map((o) => {
                const selected = values.includes(o.value)
                return (
                  <button
                    key={o.value}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggle(o.value)}
                    className={cn(
                      filterOptionClass,
                      selected && selectedOptionClass,
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-4 shrink-0 items-center justify-center rounded border',
                        selected
                          ? 'border-primary bg-primary-action text-primary-action-foreground'
                          : 'border-stone',
                      )}
                    >
                      {selected && <Check className="size-3" />}
                    </span>
                    {o.color && (
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: o.color }}
                      />
                    )}
                    <span className={filterOptionLabelClass}>{o.label}</span>
                  </button>
                )
              })
            )}
          </div>
          {values.length > 0 && (
            <div className="flex shrink-0 items-center justify-between border-t border-stone px-3 py-2">
              <span className="text-xs text-smoke">
                {values.length} selected
              </span>
              <button
                type="button"
                onClick={() => onChange([])}
                className="text-xs font-medium text-smoke hover:text-foreground"
              >
                Clear
              </button>
            </div>
          )}
        </PopoverContent>
      </Popover>
    </div>
  )
})
