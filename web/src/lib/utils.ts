import { clsx, type ClassValue } from 'clsx'
import { extendTailwindMerge } from 'tailwind-merge'

/**
 * tailwind-merge with our own font sizes (index.css): `text-room` (redesign E09 T1) and the type scale's named steps
 * `text-meta`, `text-title` and `text-figure`. Without them tailwind-merge takes these for colours and drops one
 * beside `text-muted-foreground`.
 */
const twMerge = extendTailwindMerge({ extend: { theme: { text: ['room', 'meta', 'title', 'figure'] } } })

/** shadcn/ui class helper: conditional classes with Tailwind conflict resolution. */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs))
}
