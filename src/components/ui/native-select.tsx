import type { ComponentProps } from 'react'
import { ChevronsUpDown } from 'lucide-react'
import { cn } from '#/lib/utils'
import { pickerAppearanceClass } from './picker-styles'

export function NativeSelect({
  className,
  containerClassName,
  ...props
}: ComponentProps<'select'> & { containerClassName?: string }) {
  return (
    <span
      className={cn(
        'relative inline-grid min-w-0 max-w-full',
        containerClassName,
      )}
    >
      <select
        {...props}
        className={cn(
          pickerAppearanceClass,
          'h-control w-full min-w-0 appearance-none pl-3 pr-9 forced-colors:appearance-auto',
          className,
        )}
      />
      <ChevronsUpDown
        aria-hidden
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-smoke forced-colors:hidden"
      />
    </span>
  )
}
