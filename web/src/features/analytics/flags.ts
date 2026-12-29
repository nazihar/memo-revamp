import type { CommitteeSummaryResponse, ReportLimits } from '@/api/generated/types.gen'

/** Which of a committee's figures pass the organisation's limits (feature updates round 2, item 36). */
export interface Flags {
  attendance: boolean
  papers: boolean
  overdue: boolean
}

export function flagsOf(c: CommitteeSummaryResponse, limits: ReportLimits): Flags {
  return {
    attendance: c.attendance.ratePercent != null && c.attendance.ratePercent < limits.attendancePercent,
    papers: c.papers.onTimePercent != null && c.papers.onTimePercent < limits.papersPercent,
    overdue: c.actions.overdueOverLimit > 0,
  }
}

export const flagged = (f: Flags) => f.attendance || f.papers || f.overdue

const count = (f: Flags) => Number(f.attendance) + Number(f.papers) + Number(f.overdue)

/** The committees with problem figures first: most problems, then most actions long overdue; the others by name. */
export function worstFirst(rows: readonly CommitteeSummaryResponse[], limits: ReportLimits, locale: string) {
  return [...rows].sort(
    (a, b) =>
      count(flagsOf(b, limits)) - count(flagsOf(a, limits)) ||
      b.actions.overdueOverLimit - a.actions.overdueOverLimit ||
      a.name.localeCompare(b.name, locale) ||
      a.forumId.localeCompare(b.forumId),
  )
}
