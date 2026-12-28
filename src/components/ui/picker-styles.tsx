import type { Ref } from 'react'
import { Search, X } from 'lucide-react'

export const pickerAppearanceClass =
  'rounded-lg border border-stone bg-eggshell text-sm text-foreground outline-none transition-colors hover:bg-warm-taupe focus-visible:ring-2 focus-visible:ring-primary/40 data-[state=open]:border-primary/50 disabled:cursor-not-allowed disabled:opacity-50'
export const filterTriggerClass = `flex h-control w-full min-w-0 items-center justify-between gap-2 px-3 text-left ${pickerAppearanceClass}`
export const filterPopoverClass =
  'z-[60] w-[min(max(24rem,var(--radix-popover-trigger-width)),calc(100vw-1rem))] max-h-[min(var(--radix-popover-content-available-height),20rem)] gap-0 overflow-hidden rounded-xl p-0'
const filterSearchClass =
  'flex shrink-0 items-center gap-2 border-b border-stone px-3 py-1.5 focus-within:bg-warm-taupe/40'
export const filterListClass =
  'min-h-0 flex-auto overflow-y-auto overscroll-contain p-1.5 [touch-action:pan-y]'
export const filterOptionClass =
  'flex min-h-control w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-warm-taupe focus-visible:bg-warm-taupe focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40 disabled:cursor-not-allowed disabled:opacity-50'
export const filterOptionLabelClass =
  'min-w-0 flex-1 whitespace-normal wrap-anywhere'
export const selectedOptionClass = 'bg-warm-taupe/70 font-semibold'

export function PickerSearch({
  ref,
  value,
  onChange,
  placeholder,
  ariaLabel = placeholder,
}: {
  ref?: Ref<HTMLInputElement>
  value: string
  onChange: (value: string) => void
  placeholder: string
  ariaLabel?: string
}) {
  return (
    <div className={filterSearchClass}>
      <Search className="size-4 shrink-0 text-smoke" aria-hidden />
      <input
        ref={ref}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="h-8 min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-smoke"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={(event) => {
            const input = event.currentTarget.previousElementSibling
            onChange('')
            if (input instanceof HTMLInputElement) input.focus()
          }}
          className="grid size-7 shrink-0 place-items-center rounded-md text-smoke hover:bg-warm-taupe hover:text-foreground focus-visible:outline-2 focus-visible:outline-primary"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  )
}
