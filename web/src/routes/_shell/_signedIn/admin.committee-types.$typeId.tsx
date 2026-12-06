import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { ForumTypePage } from '@/features/forum-types/ForumTypePage'

const crumbs = defineMessages({
  page: { id: 'nav.forumType', defaultMessage: '{Forum} type' },
  forumTypes: { id: 'nav.forumTypes', defaultMessage: '{Forum} types' },
})

/**
 * One committee type and its versions; the version shown is in the address (`?version=`, which the administration
 * overview links to), so a link opens it (ADR-0043). Back to the list (redesign E09 T12).
 */
export const Route = createFileRoute('/_shell/_signedIn/admin/committee-types/$typeId')({
  validateSearch: (search: Record<string, unknown>): { version?: number } =>
    typeof search.version === 'number' && Number.isInteger(search.version) ? { version: search.version } : {},
  component: ForumTypeRoute,
  staticData: { crumb: crumbs.page, back: { to: '/admin/committee-types', label: crumbs.forumTypes } },
})

function ForumTypeRoute() {
  const { typeId } = Route.useParams()
  const { version } = Route.useSearch()
  return <ForumTypePage typeId={typeId} {...(version ? { version } : {})} />
}
