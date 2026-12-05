import type { MessageDescriptor } from 'react-intl'
import { adminSections, navigation, visibleTo, type AdminSection, type Viewer } from '@/app/navigation'
import { sectionMessages as m } from './section-messages'

/** Each section's name, for the section links and the overview's groups. */
export const sectionLabels: Record<AdminSection, MessageDescriptor> = {
  overview: m.sectionOverview,
  people: m.sectionPeople,
  memos: m.sectionMemos,
  committeeTypes: m.sectionCommitteeTypes,
  workflows: m.sectionWorkflows,
  openTasks: m.sectionOpenTasks,
  settings: m.sectionSettings,
  records: m.sectionRecords,
}

export interface SectionLink {
  id: string
  to: string
  label: MessageDescriptor
  current: boolean
}

/**
 * The section and its links for the page at [pathname], or undefined when the page shows none: it is not one of a
 * section's pages, or [viewer] may open fewer than two of them. A page counts when the viewer may open it (`audience`,
 * as the overview lists pages), not only when the menu shows it.
 */
export function sectionLinksFor(
  viewer: Viewer,
  pathname: string,
): { section: AdminSection; links: SectionLink[] } | undefined {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  for (const section of adminSections) {
    const pages = section.pages.flatMap((id) => {
      const item = navigation.find((i) => i.id === id)
      return item?.enabled ? [item] : []
    })
    if (!pages.some((p) => p.to === path)) continue
    const links = pages
      .filter((p) => visibleTo(viewer, p.audience))
      .map((p) => ({ id: p.id, to: p.to, label: p.label, current: p.to === path }))
    return links.length > 1 ? { section: section.id, links } : undefined
  }
  return undefined
}
