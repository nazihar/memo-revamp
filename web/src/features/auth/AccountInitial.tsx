import { cn } from '@/lib/utils'
import { initialsOf } from './account-menu'

/** The signed-in person's initials in a circle: the account menu's avatar (28 px in the trigger, 32 px in the menu). */
export function AccountInitial({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-chip font-medium text-foreground',
        size === 'sm' ? 'size-7 text-[11px]' : 'size-8 text-xs',
      )}
    >
      {initialsOf(name)}
    </span>
  )
}
