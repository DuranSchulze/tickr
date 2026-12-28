import { useEffect, useRef, useState } from 'react'

export function DescriptionAutocomplete({
  value,
  onChange,
  onBlur,
  suggestions,
  onApplySuggestion,
  onSubmit,
  disabled = false,
  placeholder = 'What are you working on?',
  bare = false,
  dropdownUp = false,
}: {
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  suggestions: string[]
  onApplySuggestion: (description: string) => void
  onSubmit?: () => void
  disabled?: boolean
  placeholder?: string
  /** Borderless variant for use inside the unified timer bar. */
  bare?: boolean
  /** Open the suggestion dropdown above the input instead of below. */
  dropdownUp?: boolean
}) {
  const [open, setOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  return (
    <div ref={wrapperRef} className={bare ? 'relative h-full' : 'relative'}>
      <input
        value={value}
        onChange={(e) => {
          onChange(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={onBlur}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            onBlur?.()
            onSubmit?.()
          }
          if (e.key === 'Escape') setOpen(false)
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        disabled={disabled}
        className={
          bare
            ? 'h-full w-full bg-transparent px-3 text-sm font-medium text-foreground outline-none placeholder:font-normal placeholder:text-smoke disabled:text-smoke'
            : 'h-control w-full rounded-md border border-stone bg-eggshell text-foreground px-3 text-sm outline-none focus:border-primary disabled:bg-warm-taupe disabled:text-smoke'
        }
      />
      {open && suggestions.length > 0 && !disabled && (
        <div
          className={
            dropdownUp
              ? 'absolute bottom-full left-0 right-0 z-50 mb-1 overflow-hidden rounded-xl border border-stone bg-eggshell shadow-[var(--shadow-whisper)]'
              : 'absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-stone bg-eggshell shadow-[var(--shadow-whisper)]'
          }
        >
          {suggestions.map((desc) => (
            <button
              key={desc}
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                onApplySuggestion(desc)
                setOpen(false)
              }}
              className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left text-sm text-foreground hover:bg-accent"
            >
              <span className="min-w-0 truncate">{desc}</span>
              <span className="shrink-0 text-xs font-semibold text-smoke">
                Use
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
