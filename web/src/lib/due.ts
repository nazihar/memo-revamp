const DAY = 86_400_000

/** Whole calendar days from [from] to [to], on the browser's calendar. */
export function daysBetween(from: Date, to: Date): number {
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate()).getTime()
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate()).getTime()
  return Math.round((end - start) / DAY)
}

/**
 * The due badge's tone, the same everywhere (feature updates, item 14): red once overdue; amber when due before
 * [soonBefore], the server's "soon" (the end of the next working day); neutral otherwise. Where the server does not say
 * what is soon, today and tomorrow are.
 */
export function dueTone(
  dueAt: string,
  soonBefore?: string | null,
  now: Date = new Date(),
): 'overdue' | 'warn' | 'neutral' {
  const due = new Date(dueAt)
  if (due.getTime() < now.getTime()) return 'overdue'
  const soon = soonBefore ? due.getTime() < new Date(soonBefore).getTime() : daysBetween(now, due) <= 1
  return soon ? 'warn' : 'neutral'
}
