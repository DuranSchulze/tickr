import { clsx } from 'clsx'
import type { ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

// `control` is a custom spacing token (src/styles.css). Registering it lets
// `h-control` and `h-9` override each other like any built-in size.
const twMerge = extendTailwindMerge({
  extend: { theme: { spacing: ['control'] } },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}
