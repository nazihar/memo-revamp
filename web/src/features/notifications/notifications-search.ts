/**
 * The Notifications page's address (redesign E06 §4.2): `show=unread` and one `category`, fixed words only. The route
 * validates it in the shell's bundle, so this module imports nothing.
 */
export const CATEGORIES = ['WORKFLOW', 'CALENDAR', 'WATCHING', 'SECURITY', 'ADMINISTRATION'] as const

export type Category = (typeof CATEGORIES)[number]

export interface NotificationsSearch {
  show?: 'unread'
  category?: Category
}

export function parseNotificationsSearch(search: Record<string, unknown>): NotificationsSearch {
  const category = CATEGORIES.find((c) => c === search.category)
  return { ...(search.show === 'unread' ? { show: 'unread' as const } : {}), ...(category ? { category } : {}) }
}
