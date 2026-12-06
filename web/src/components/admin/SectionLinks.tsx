// Section links (redesign E07 T1, Rules §9 "Section links"): the pages of one area of Administration share a row of
// underlined links under the top bar (People and access: Users, Roles, Classification). The current page is underlined
// and marked `aria-current="page"`. The row shows on a section's own pages (the addresses in `navigation`), not on the
// pages under them (a user, a memo type), which have "Back to …" instead; and only when the viewer may open more than
// one page of the section.
import { Link, useRouterState } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { Viewer } from '@/app/navigation'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { sectionLabels, sectionLinksFor, type SectionLink } from './sections'

/** The row itself: a `nav` named by the section, one link per page. */
export function SectionLinksNav({ label, links }: { label: string; links: SectionLink[] }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <nav aria-label={label} data-slot="section-links" className="-mt-1 mb-4 border-b">
      <ul className="no-scrollbar -mb-px flex gap-5 overflow-x-auto">
        {links.map((link) => (
          <li key={link.id} className="shrink-0">
            <Link
              to={link.to}
              aria-current={link.current ? 'page' : undefined}
              className={cn(
                'inline-flex min-h-9 items-center justify-center border-b-2 text-sm whitespace-nowrap touch:min-h-11 touch:min-w-11',
                link.current
                  ? 'border-primary font-medium text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {intl.formatMessage(link.label, terms)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** The section links of the current page, if it has any (mounted once, by the shell's route, above every page). */
export function SectionLinks({ viewer }: { viewer: Viewer }) {
  const intl = useIntl()
  const terms = useTerms()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const found = sectionLinksFor(viewer, pathname)
  if (!found) return null
  return <SectionLinksNav label={intl.formatMessage(sectionLabels[found.section], terms)} links={found.links} />
}
