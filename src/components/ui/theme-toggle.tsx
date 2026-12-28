import { useAppTheme } from '#/hooks/useAppTheme'
import { Moon, Sun } from 'lucide-react'
import { applyTheme } from '#/lib/theme'
import type { ThemeMode } from '#/lib/theme'
import { cn } from '#/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useAppTheme()

  function toggle(): void {
    const next: ThemeMode = theme === 'light' ? 'dark' : 'light'
    applyTheme(next)
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={
        theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
      }
      className={cn(
        'inline-flex size-9 items-center justify-center rounded-full text-smoke transition-colors hover:bg-warm-taupe hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink/30',
        className,
      )}
    >
      <span
        className="t-icon-swap"
        data-state={theme === 'dark' ? 'b' : 'a'}
        aria-hidden="true"
      >
        <Moon className="t-icon size-4" data-icon="a" />
        <Sun className="t-icon size-4" data-icon="b" />
      </span>
    </button>
  )
}
