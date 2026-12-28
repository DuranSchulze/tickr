import { useRef, useState } from 'react'

export function usePickerSearch(focusSearchOnOpen = true) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  function setPickerOpen(nextOpen: boolean) {
    setOpen(nextOpen)
    if (!nextOpen) setSearch('')
  }

  function focusSearch(event: Event) {
    event.preventDefault()
    if (focusSearchOnOpen) inputRef.current?.focus()
  }

  return { open, setPickerOpen, search, setSearch, inputRef, focusSearch }
}
