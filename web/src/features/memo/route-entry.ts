import type { IntlShape } from 'react-intl'
import type { RouteEntry, RouteEntryView } from '@/api/generated/types.gen'
import { rmv } from './route-messages'

/** A person or a position on a route, or a member of a group. */
export interface RouteMember {
  kind: 'person' | 'position'
  id: string
  /** The person's name, or the position's title. */
  title: string
  /** Who holds a position now: null when vacant, undefined when not known. */
  holder?: string | null
  /** What the directory picker said under the name (a person's position, a position's unit and holder). */
  detail?: string
}

/** One entry of the route as the editor holds it (design E04 §4.7). */
export type RouteItem = RouteMember | { kind: 'group'; mode: 'ALL' | 'ANY'; members: RouteMember[] } | RouteCommittee

/** A committee on the route (ADR-0086): the memo waits there for its decision. Never a member of a group. */
export interface RouteCommittee {
  kind: 'committee'
  /** The committee's key, which the route API names it by. */
  id: string
  title: string
}

function member(view: RouteEntryView): RouteMember | undefined {
  if (view.approver) return { kind: 'person', id: view.approver.id, title: view.approver.name }
  if (view.position) {
    const { id, title, holder } = view.position
    return { kind: 'position', id, title, holder: holder?.name ?? null }
  }
  return undefined
}

/** The editor's entry for a route entry of the memo view. */
export function fromView(view: RouteEntryView): RouteItem | undefined {
  if (view.group) {
    const members = view.group.members.flatMap((m) => {
      const found = member(m)
      return found ? [found] : []
    })
    return { kind: 'group', mode: view.group.mode, members }
  }
  if (view.forum) return { kind: 'committee', id: view.forum.key, title: view.forum.name }
  return member(view)
}

/** The memo view's route as the editor's entries. */
export function itemsOf(route: readonly RouteEntryView[]): RouteItem[] {
  return route.flatMap((r) => {
    const item = fromView(r)
    return item ? [item] : []
  })
}

/** The entry as the route API takes it. */
export function toRequest(item: RouteItem): RouteEntry {
  if (item.kind === 'group') return { group: { mode: item.mode, members: item.members.map(toRequest) } }
  if (item.kind === 'committee') return { forumKey: item.id }
  return item.kind === 'person' ? { userId: item.id } : { positionId: item.id }
}

/** A stable key for a list of entries. */
export function itemKey(item: RouteItem): string {
  return item.kind === 'group' ? `group:${item.mode}:${item.members.map(itemKey).join('+')}` : `${item.kind}:${item.id}`
}

/** Whether two routes are the same entries in the same order (the draft's unsaved changes). */
export function sameRoute(a: readonly RouteItem[], b: readonly RouteItem[]): boolean {
  return a.length === b.length && a.every((item, i) => b[i] !== undefined && itemKey(item) === itemKey(b[i]))
}

/** Whether [items] name the position [positionId], alone or in a group. */
export function namesPosition(items: readonly RouteItem[], positionId: string): boolean {
  return items.some((item) =>
    item.kind === 'group'
      ? item.members.some((m) => m.kind === 'position' && m.id === positionId)
      : item.kind === 'position' && item.id === positionId,
  )
}

/** A member as the lists name it: the person, or the position with who holds it now when that is known. */
export function memberLabel(intl: IntlShape, m: RouteMember): string {
  if (m.kind === 'person' || m.holder === undefined) return m.title
  return m.holder === null
    ? intl.formatMessage(rmv.positionVacant, { title: m.title })
    : intl.formatMessage(rmv.positionLabel, { title: m.title, holder: m.holder })
}

/** A short label: the person, the position with who holds it now, or the group and its members. */
export function itemLabel(intl: IntlShape, item: RouteItem): string {
  if (item.kind === 'committee') return item.title
  if (item.kind !== 'group') return memberLabel(intl, item)
  return intl.formatMessage(rmv.groupLabel, {
    mode: item.mode,
    names: item.members.map((m) => memberLabel(intl, m)).join(', '),
  })
}

/** The label of a route entry of the memo view. */
export function routeEntryLabel(intl: IntlShape, entry: RouteEntryView): string {
  const item = fromView(entry)
  return item ? itemLabel(intl, item) : ''
}
