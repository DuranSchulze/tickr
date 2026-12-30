export function Overtime25ToggleButton({
  pressed,
  onPressedChange,
  className = '',
}: {
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={() => onPressedChange(!pressed)}
      aria-pressed={pressed}
      aria-label="25% overtime"
      title={
        pressed
          ? '25% overtime (worked beyond 6:00 PM)'
          : 'Mark as 25% overtime (worked beyond 6:00 PM)'
      }
      className={`inline-flex items-center justify-center rounded-full text-xs font-bold tabular-nums transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 disabled:pointer-events-none disabled:opacity-50 ${className} ${
        pressed
          ? 'bg-primary/10 text-primary hover:bg-primary/15'
          : 'text-smoke hover:bg-warm-taupe hover:text-foreground'
      }`}
    >
      25%
    </button>
  )
}
