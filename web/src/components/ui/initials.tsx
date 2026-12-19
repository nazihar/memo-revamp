import { cn } from '@/lib/utils'

/** Up to two initials of [name] (its first and last words), as the avatar shows them. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = (word: string | undefined) => (word ? (Array.from(word)[0] ?? '') : '')
  const initials = words.length > 1 ? first(words[0]) + first(words.at(-1)) : first(words[0])
  return initials.toLocaleUpperCase()
}

const sizes = {
  /** In a row or a line of text: a person in a list, the account button. */
  sm: 'size-6 text-xs',
  /** Beside a name with a second line: the account menu, a user in a table, a note. */
  md: 'size-8 text-xs',
  /** The person's own page, beside its title. */
  lg: 'size-12 text-base',
}

/**
 * A person's initials in a circle (owner feedback 2026-12-19: one look everywhere): 24 or 32 px with 12 px letters, 48
 * on the person's page. Hidden from screen readers: the name always stands beside it.
 */
export function Initials({
  name,
  size = 'sm',
  className,
}: {
  name: string
  size?: keyof typeof sizes
  className?: string
}) {
  return (
    <span
      aria-hidden="true"
      data-slot="initials"
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full bg-chip font-medium text-text-2',
        sizes[size],
        className,
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
