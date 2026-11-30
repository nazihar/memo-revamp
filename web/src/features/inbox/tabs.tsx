import { lazy, type ComponentType } from 'react'
import type { MessageDescriptor } from 'react-intl'
import { am } from '@/features/actions/messages'
import { fm, im } from './inbox-messages'
import type { InboxSearch, InboxTab } from './inbox-params'

/** What every tab gets from the frame. */
export interface TabProps {
  /** The address, parsed (`inbox-params.ts`): each tab reads its own parameters. */
  search: InboxSearch
  /** The fragment without "#": My tasks' words (`wordsOf`). */
  hash: string
  /** Shows another address of the Inbox (build it with `inboxSearch`); the fragment is dropped unless given. */
  go: (search: InboxSearch, options?: { hash?: string; replace?: boolean }) => void
}

/** Who sees a tab: everyone; people with actions (or who open it by its address); people with a team view. */
export type TabAudience = 'everyone' | 'actions' | 'team'

export interface TabEntry {
  label: MessageDescriptor
  audience: TabAudience
  /** The tab's content, a lazy chunk of the Inbox route (design §13). */
  Component: ComponentType<TabProps>
}

/**
 * The tabs, in the board's order (design §4.1). The tab tasks (E04 T6–T9) each change their own entry; the frame
 * (`InboxPage`) stays as it is.
 */
export const TABS: Record<InboxTab, TabEntry> = {
  tasks: { label: fm.tabTasks, audience: 'everyone', Component: lazy(() => import('./TaskList')) },
  actions: { label: am.tabActions, audience: 'actions', Component: lazy(() => import('./ActionsTab')) },
  drafts: {
    label: fm.tabDrafts,
    audience: 'everyone',
    Component: lazy(() => import('./BoxTab').then((m) => ({ default: m.DraftsTab }))),
  },
  sent: {
    label: fm.tabSent,
    audience: 'everyone',
    Component: lazy(() => import('./BoxTab').then((m) => ({ default: m.SentTab }))),
  },
  closed: {
    label: fm.tabClosed,
    audience: 'everyone',
    Component: lazy(() => import('./BoxTab').then((m) => ({ default: m.ClosedTab }))),
  },
  watching: {
    label: im.tabWatching,
    audience: 'everyone',
    Component: lazy(() => import('./WatchingList').then((m) => ({ default: m.WatchingList }))),
  },
  team: { label: im.tabTeam, audience: 'team', Component: lazy(() => import('./TeamTab')) },
}
