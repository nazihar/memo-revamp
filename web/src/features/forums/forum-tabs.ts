/**
 * The committee page's tabs (2026-12-15: five); `?tab=meetings` opens the meetings, `?tab=submissions` the papers
 * (notifications, a paper's page), `?tab=resolutions` its decisions, `?tab=rooms` its review rooms (Phase 5 E09). The tab chosen goes in the address too, so a reload,
 * Back and a change of language keep it. History is now Members' second view (`?view=every`) and the policy is in
 * About (`?about=true`); the old `?tab=history` and `?tab=policy` lead there.
 */
export const FORUM_TABS = ['members', 'meetings', 'submissions', 'resolutions', 'rooms', 'actions'] as const
export type ForumTab = (typeof FORUM_TABS)[number]

/** Members' views: who is in office on a date, or every term of office. */
export type MembersView = 'inOffice' | 'every'

/** What the committee page keeps in its address. */
export interface ForumSearch {
  tab?: ForumTab
  view?: 'every'
  about?: true
  /** On the actions tab, the meeting its actions are shown for ("From this meeting" on the meeting page). */
  meeting?: string
}

/** The address's search as the page reads it; unknown values are dropped and the old tabs are mapped. */
export function forumSearchOf(search: Record<string, unknown>): ForumSearch {
  if (search.tab === 'history') return { view: 'every' }
  if (search.tab === 'policy') return { about: true }
  const tab = FORUM_TABS.find((t) => t === search.tab)
  return {
    ...(tab && tab !== 'members' ? { tab } : {}),
    ...(search.view === 'every' && (!tab || tab === 'members') ? { view: 'every' as const } : {}),
    ...(search.about === true || search.about === 'true' ? { about: true as const } : {}),
    ...(tab === 'actions' && typeof search.meeting === 'string' && search.meeting ? { meeting: search.meeting } : {}),
  }
}
