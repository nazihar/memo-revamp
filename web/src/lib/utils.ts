import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge with our own font size, `text-room` (index.css, redesign E09 T1): without it, tailwind-merge takes
 * `text-room` for a colour and drops it beside `text-muted-foreground`.
 */
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['room'] } } })

/** shadcn/ui class helper: conditional classes with Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
