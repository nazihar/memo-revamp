import type { ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import {
  EmptyState,
  ErrorState,
  LoadingState,
  MissingState,
  NoAccessState,
  NotFoundState,
  PageSkeleton,
  SectionError,
} from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'

const m = defineMessages({
  title: { id: 'patterns.pageStates', defaultMessage: 'Page states' },
  lead: {
    id: 'patterns.pageStates.lead',
    defaultMessage:
      'What a page or a section shows while it loads, when it has nothing, when it fails, and when the link is no good. Each sits in the content area; the sidebar and the top bar stay.',
  },
  loadingList: { id: 'patterns.pageStates.loadingList', defaultMessage: 'Loading a list' },
  loadingListLead: {
    id: 'patterns.pageStates.loadingList.lead',
    defaultMessage:
      'Skeleton rows in the shape of the list; no spinner. After 10 seconds a line says “Still loading…”.',
  },
  loadingPage: { id: 'patterns.pageStates.loadingPage', defaultMessage: 'Loading a memo' },
  loadingPageLead: {
    id: 'patterns.pageStates.loadingPage.lead',
    defaultMessage: 'The page’s own layout in grey: header, tabs, cards, right column.',
  },
  empty: { id: 'patterns.pageStates.empty', defaultMessage: 'Empty: nothing yet' },
  emptyLead: {
    id: 'patterns.pageStates.empty.lead',
    defaultMessage: 'Says what will appear here, and the one action that fills it.',
  },
  emptyTitle: { id: 'patterns.pageStates.empty.title', defaultMessage: 'You have no drafts.' },
  emptyDescription: {
    id: 'patterns.pageStates.empty.description',
    defaultMessage: 'Memos you start but have not submitted yet appear here.',
  },
  newMemo: { id: 'patterns.pageStates.empty.action', defaultMessage: 'New memo' },
  noMatch: { id: 'patterns.pageStates.noMatch', defaultMessage: 'Empty: filters match nothing' },
  noMatchLead: {
    id: 'patterns.pageStates.noMatch.lead',
    defaultMessage: 'Keeps the filters on screen and offers to clear them.',
  },
  noMatchTitle: { id: 'patterns.pageStates.noMatch.title', defaultMessage: 'No task matches.' },
  noMatchDescription: {
    id: 'patterns.pageStates.noMatch.description',
    defaultMessage: 'Change the unit, status or person to see more.',
  },
  cleared: { id: 'patterns.pageStates.noMatch.cleared', defaultMessage: 'Filters cleared' },
  error: { id: 'patterns.pageStates.error', defaultMessage: 'Error: the page could not load' },
  errorLead: {
    id: 'patterns.pageStates.error.lead',
    defaultMessage: 'A plain title and the reference for support, never technical details.',
  },
  section: { id: 'patterns.pageStates.section', defaultMessage: 'Error: one part could not load' },
  sectionLead: {
    id: 'patterns.pageStates.section.lead',
    defaultMessage: 'The rest of the page stays usable; only that section shows the error.',
  },
  sectionTitle: { id: 'patterns.pageStates.section.title', defaultMessage: 'The note sheet could not be loaded.' },
  sectionDescription: {
    id: 'patterns.pageStates.section.description',
    defaultMessage: 'The rest of the memo is fine.',
  },
  missing: { id: 'patterns.pageStates.missing', defaultMessage: 'Memo not found or not yours to see' },
  missingLead: {
    id: 'patterns.pageStates.missing.lead',
    defaultMessage: 'The same message for both, so a link never reveals that a memo exists.',
  },
  notFound: { id: 'patterns.pageStates.notFound', defaultMessage: 'Page not found' },
  notFoundLead: { id: 'patterns.pageStates.notFound.lead', defaultMessage: 'For an address the app does not know.' },
  noAccess: { id: 'patterns.pageStates.noAccess', defaultMessage: 'No access to this page' },
  noAccessLead: {
    id: 'patterns.pageStates.noAccess.lead',
    defaultMessage:
      'For a page that needs a permission the person does not have, reached from a shared link or a bookmark. The menu never shows it to them.',
  },
  retried: { id: 'patterns.pageStates.retried', defaultMessage: 'Trying again' },
})

/** A synthetic correlation id, as `X-Request-Id` carries one. */
const REFERENCE = '7f3a9c2e-5b1d-4e8a-9c0f-2d6b8a1e4f73'

/** One state with the board's caption above it, on a card. */
function Example({
  title,
  lead,
  wide,
  children,
}: {
  title: string
  lead: string
  wide?: boolean
  children: ReactNode
}) {
  return (
    <figure className={wide ? 'm-0 flex flex-col gap-2 md:col-span-2' : 'm-0 flex flex-col gap-2'}>
      <figcaption className="flex flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-[0.8125rem] text-muted-foreground">{lead}</span>
      </figcaption>
      <div className="rounded-xl border bg-card p-5">{children}</div>
    </figure>
  )
}

/**
 * The Page states boards (`States`, `StatesPhone`; redesign E03 T5) with the kit's states: every state in the boards'
 * words, in light and dark and both languages through the top bar's menus. The offline bar and the signed-out dialog
 * are the frame's (E03 T6).
 */
export function PageStatesSection() {
  const intl = useIntl()
  const toast = useToast()
  const t = (descriptor: (typeof m)[keyof typeof m]) => intl.formatMessage(descriptor)
  const retry = () => {
    toast.show(t(m.retried))
  }
  return (
    <section aria-labelledby="patterns-states" className="flex flex-col gap-3">
      <h2 id="patterns-states" className="text-lg font-semibold">
        {t(m.title)}
      </h2>
      <p className="text-sm text-muted-foreground">{t(m.lead)}</p>
      <div className="grid gap-x-6 gap-y-7 md:grid-cols-2">
        <Example wide title={t(m.loadingList)} lead={t(m.loadingListLead)}>
          <div className="overflow-hidden rounded-lg border">
            <LoadingState rows={6} />
          </div>
        </Example>
        <Example wide title={t(m.loadingPage)} lead={t(m.loadingPageLead)}>
          <PageSkeleton />
        </Example>
        <Example title={t(m.empty)} lead={t(m.emptyLead)}>
          <EmptyState
            title={t(m.emptyTitle)}
            description={t(m.emptyDescription)}
            action={<Button onClick={retry}>{t(m.newMemo)}</Button>}
          />
        </Example>
        <Example title={t(m.noMatch)} lead={t(m.noMatchLead)}>
          <EmptyState
            title={t(m.noMatchTitle)}
            description={t(m.noMatchDescription)}
            onClearFilters={() => {
              toast.show(t(m.cleared))
            }}
          />
        </Example>
        <Example title={t(m.error)} lead={t(m.errorLead)}>
          <ErrorState correlationId={REFERENCE} onRetry={retry} />
        </Example>
        <Example title={t(m.section)} lead={t(m.sectionLead)}>
          <SectionError
            title={t(m.sectionTitle)}
            description={t(m.sectionDescription)}
            correlationId={REFERENCE}
            onRetry={retry}
          />
        </Example>
        <Example title={t(m.missing)} lead={t(m.missingLead)}>
          <MissingState level={3} />
        </Example>
        <Example title={t(m.notFound)} lead={t(m.notFoundLead)}>
          <NotFoundState level={3} />
        </Example>
        <Example title={t(m.noAccess)} lead={t(m.noAccessLead)}>
          <NoAccessState level={3} />
        </Example>
      </div>
    </section>
  )
}
