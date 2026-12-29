import { createFileRoute } from '@tanstack/react-router'
import { defineMessages } from 'react-intl'
import { OpenTasksPage, type OpenTasksTab } from '@/features/admin/tasks/OpenTasksPage'

const crumbs = defineMessages({
  page: { id: 'nav.workflowTasks', defaultMessage: 'Open tasks' },
})

/** The menu shows it only to holders of `workflow.tasks.reassign`; the API answers 403 to anyone else. */
export const Route = createFileRoute('/_shell/_signedIn/admin/workflow/tasks')({
  // The overview's links open on the stuck or the overdue ones.
  validateSearch: (search: Record<string, unknown>): { show?: OpenTasksTab } =>
    search.show === 'BLOCKED' || search.show === 'OVERDUE' ? { show: search.show } : {},
  component: OpenTasksRoute,
  staticData: { crumb: crumbs.page },
})

function OpenTasksRoute() {
  const { show } = Route.useSearch()
  return <OpenTasksPage {...(show ? { show } : {})} />
}
