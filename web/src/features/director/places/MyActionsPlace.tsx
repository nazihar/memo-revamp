import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import type { ActionSummary } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { whereFrom } from '@/features/actions/open/where-from'
import { RagBadge } from '@/features/actions/RagBadge'
import { day, referenceWords } from '@/features/actions/words'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { cn } from '@/lib/utils'
import { dm, dmv } from './messages'
import { daysUntil, useMyOpenActions } from './reads'
import { PlaceSection } from './Section'

/** "Due Fri 27 Nov (in 3 days)", "Due 24 Nov (today)" or "Overdue by 3 days". */
function DueLine({ action: a }: { action: ActionSummary }) {
  const intl = useIntl()
  if (!a.dueDate) return null
  const days = daysUntil(a.dueDate)
  const date = day(intl, a.dueDate, 'medium')
  const text =
    days < 0
      ? intl.formatMessage(dmv.overdueBy, { days: -days })
      : days === 0
        ? intl.formatMessage(dmv.dueToday, { date })
        : intl.formatMessage(dmv.dueIn, { date, days })
  return <p className={cn('text-base font-medium', days < 0 && 'text-status-danger-fg')}>{text}</p>
}

/** One action as a card (board D5): where it stands, its reference and committee, its title, when it is due, and Open. */
function ActionCard({ action: a }: { action: ActionSummary }) {
  const intl = useIntl()
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-card p-4 text-card-foreground max-sm:flex-col max-sm:items-stretch">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2">
          <RagBadge rag={a.rag} />
          <span className="text-sm text-text-2">
            {intl.formatMessage(dmv.actionRef, {
              reference: referenceWords(intl, a.reference),
              committee: whereFrom(intl, a).name,
            })}
          </span>
        </span>
        <p className="text-base font-medium" dir="auto">
          {a.title}
        </p>
        <DueLine action={a} />
      </div>
      <Button
        variant="outline"
        aria-label={intl.formatMessage(dmv.openActionAria, { title: a.title })}
        render={<Link to="/actions/$actionId" params={{ actionId: a.id }} />}
      >
        {intl.formatMessage(dm.open)}
      </Button>
    </li>
  )
}

function ActionList({ items, label }: { items: ActionSummary[]; label: string }) {
  return (
    <ul aria-label={label} className="flex flex-col gap-2.5">
      {items.map((a) => (
        <ActionCard key={a.id} action={a} />
      ))}
    </ul>
  )
}

function Actions() {
  const intl = useIntl()
  const mine = useMyOpenActions()
  const items = mine.data?.items ?? []
  // `GET /me/actions` lists open actions only: Done is what the person marked as done, until it is verified.
  const open = items.filter((a) => a.status !== 'DONE_PENDING')
  const done = items.filter((a) => a.status === 'DONE_PENDING')
  const section = (which: 'open' | 'done', list: ActionSummary[]) => (
    <PlaceSection
      id={`director-actions-${which}`}
      title={intl.formatMessage(which === 'open' ? dm.tabOpen : dm.tabDone)}
      className="[&>h2]:sr-only"
      loading={mine.isPending}
      error={mine.error}
      errorTitle={intl.formatMessage(dm.actionsError)}
      onRetry={() => void mine.refetch()}
      empty={list.length ? undefined : intl.formatMessage(which === 'open' ? dm.noOpenActions : dm.noDoneActions)}
    >
      <ActionList items={list} label={intl.formatMessage(which === 'open' ? dm.tabOpen : dm.tabDone)} />
    </PlaceSection>
  )
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={intl.formatMessage(dm.actionsTitle)}
        description={intl.formatMessage(dm.actionsLead)}
        className="mb-0"
      />
      <Tabs defaultValue="open">
        <TabsList look="segmented" aria-label={intl.formatMessage(dm.whichActions)} activateOnFocus={false}>
          <TabsTrigger value="open">{intl.formatMessage(dm.tabOpen)}</TabsTrigger>
          <TabsTrigger value="done">{intl.formatMessage(dm.tabDone)}</TabsTrigger>
        </TabsList>
        <TabsContent value="open" className="text-base">
          {section('open', open)}
        </TabsContent>
        <TabsContent value="done" className="flex flex-col gap-3 text-base">
          <p className="text-sm text-muted-foreground">{intl.formatMessage(dm.doneNote)}</p>
          {section('done', done)}
        </TabsContent>
      </Tabs>
    </div>
  )
}

/**
 * My actions (Phase 5 E08 T4, board D5): `GET /me/actions` as cards, Open and Done, no filters. Open goes to the
 * action's own page, where the owner posts an update or marks it as done.
 */
export function MyActionsPlace() {
  return (
    <CatalogueGate parts={['director', 'actions']}>
      <Actions />
    </CatalogueGate>
  )
}
