import { memo, useId } from 'react'
import { cn } from '#/lib/utils'
import { filterTriggerClass } from './picker-styles'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './select'

export const FilterSelect = memo(function FilterSelect({
  label,
  value,
  onChange,
  options,
  className,
  id,
}: {
  id?: string
  className?: string
  label: string
  value: string
  onChange: (v: string) => void
  options: { value: string; label: string }[]
}) {
  const generatedId = useId()
  const triggerId = id ?? generatedId

  return (
    <div className="min-w-0 flex flex-col gap-1">
      <label htmlFor={triggerId} className="text-xs font-semibold text-smoke">
        {label}
      </label>
      <Select
        value={`option:${value}`}
        onValueChange={(option) => onChange(option.slice('option:'.length))}
      >
        <SelectTrigger
          id={triggerId}
          className={cn(
            filterTriggerClass,
            '[&_[data-slot=select-value]]:block [&_[data-slot=select-value]]:min-w-0 [&_[data-slot=select-value]]:truncate',
            className,
          )}
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent
          align="start"
          position="popper"
          collisionPadding={8}
          className="z-[60] w-[min(max(12rem,var(--radix-select-trigger-width)),calc(100vw-1rem))]"
        >
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option.value} value={`option:${option.value}`}>
                <span className="min-w-0 wrap-anywhere">{option.label}</span>
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  )
})
