/** The views of Committees (2026-12-15): Mine has no parameter, `?tab=all` and `?tab=former` the others. */
export const FORUMS_TABS = ['mine', 'all', 'former'] as const
export type ForumsTab = (typeof FORUMS_TABS)[number]
