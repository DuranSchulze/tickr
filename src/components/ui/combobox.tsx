import { usePickerSearch } from '#/components/ui/usePickerSearch'
import { useMemo } from 'react'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cn } from '#/lib/utils'
import { Popover, PopoverContent, PopoverTrigger } from './popover'
import {
  PickerSearch,
  filterTriggerClass,
  filterPopoverClass,
  filterListClass,
  filterOptionClass,
  filterOptionLabelClass,
  selectedOptionClass,
} from './picker-styles'

export type ComboboxOption = {
  value: string
  label: string
  description?: string
  disabled?: boolean
}

type ComboboxProps = {
  id?: string
  options: ComboboxOption[]
  value: string
  onValueChange: (value: string) => void
  placeholder?: string
  searchPlaceholder?: string
  emptyText?: string
  disabled?: boolean
  className?: string
  contentClassName?: string
  maxVisibleOptions?: number
}

export function filterComboboxOptions(
  options: ComboboxOption[],
  search: string,
  maxVisibleOptions: number,
) {
  const query = search.trim().toLowerCase()
  const matches = query
    ? options.filter((option) => {
        const haystack = `${option.label} ${option.description ?? ''}`
        return haystack.toLowerCase().includes(query)
      })
    : options

  return {
    filteredOptions: matches.slice(0, maxVisibleOptions),
    truncated: matches.length > maxVisibleOptions,
  }
}

export function Combobox({
  id,
  options,
  value,
  onValueChange,
  placeholder = 'Select an option',
  searchPlaceholder = 'Search...',
  emptyText = 'No results found.',
  disabled = false,
  className,
  contentClassName,
  maxVisibleOptions = 80,
}: ComboboxProps) {
  const { open, setPickerOpen, search, setSearch, inputRef, focusSearch } =
    usePickerSearch()

  const selectedOption = options.find((option) => option.value === value)

  const { filteredOptions, truncated } = useMemo(() => {
    if (!open) {
      return { filteredOptions: [] as ComboboxOption[], truncated: false }
    }

    return filterComboboxOptions(options, search, maxVisibleOptions)
  }, [maxVisibleOptions, open, options, search])

  function handleSelect(nextValue: string) {
    onValueChange(nextValue)
    setPickerOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={disabled ? undefined : setPickerOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          disabled={disabled}
          className={cn(filterTriggerClass, className)}
        >
          <span
            className={cn(
              'min-w-0 flex-1 truncate',
              !selectedOption && 'text-smoke',
            )}
          >
            {selectedOption?.label ?? placeholder}
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-smoke" />
        </button>
      </PopoverTrigger>

      <PopoverContent
        align="start"
        sideOffset={4}
        collisionPadding={8}
        onOpenAutoFocus={focusSearch}
        className={cn(filterPopoverClass, contentClassName)}
      >
        <PickerSearch
          ref={inputRef}
          value={search}
          onChange={setSearch}
          placeholder={searchPlaceholder}
        />

        <div className={filterListClass}>
          {filteredOptions.length === 0 ? (
            <p className="m-0 px-3 py-3 text-sm text-smoke">{emptyText}</p>
          ) : (
            filteredOptions.map((option) => {
              const selected = option.value === value
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={option.disabled}
                  onClick={() => handleSelect(option.value)}
                  className={cn(
                    filterOptionClass,
                    selected && selectedOptionClass,
                  )}
                >
                  <Check
                    className={cn(
                      'size-4 shrink-0 text-primary',
                      !selected && 'opacity-0',
                    )}
                  />
                  <span className={filterOptionLabelClass}>
                    <span className="block">{option.label}</span>
                    {option.description && (
                      <span className="block text-xs font-normal text-smoke">
                        {option.description}
                      </span>
                    )}
                  </span>
                </button>
              )
            })
          )}
          {truncated && (
            <p className="m-0 border-t border-stone px-3 py-2 text-xs text-smoke">
              Showing first {maxVisibleOptions}. Type to narrow results.
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
