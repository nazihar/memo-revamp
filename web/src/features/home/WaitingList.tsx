import { useState } from 'react'
import { useIntl } from 'react-intl'
import { PageSection, SectionEmpty, SectionLink } from '@/components/page/PageSection'
import { TodoList } from '@/components/page/TodoList'
import { Button } from '@/components/ui/button'
import { usePhone } from '@/lib/use-media-query'
import { hm, hmv } from './home-messages'
import { ReadError, RowsSkeleton } from './states'
import type { Waiting } from './waiting'

/** The section's id: the "Waiting for you" figure's link goes to it, and opens the whole list. */
export const WAITING_ID = 'home-waiting'

const LIST_ID = `${WAITING_ID}-list`

/**
 * "Waiting for you": one line for each thing, most urgent first; the first six (five on a phone), then "Show all 16",
 * which opens the rest in place. [opened] when the reader came by the figure. A read that failed says so above the rest.
 */
export function WaitingList({ waiting, opened }: { waiting: Waiting; opened: boolean }) {
  const intl = useIntl()
  const first = usePhone() ? 5 : 6
  const [chosen, setChosen] = useState<boolean>()
  const all = chosen ?? opened
  const { items, total } = waiting
  const beyond = total - items.length
  return (
    <PageSection id={WAITING_ID} title={intl.formatMessage(hm.waiting)}>
      {waiting.failed ? (
        <ReadError title={intl.formatMessage(hm.waitingFailed)} error={waiting.error} onRetry={waiting.retry} />
      ) : null}
      {waiting.pending ? (
        <RowsSkeleton rows={3} />
      ) : items.length ? (
        <TodoList id={LIST_ID} labelledBy={WAITING_ID} items={all ? items : items.slice(0, first)} />
      ) : waiting.failed ? null : (
        <SectionEmpty>{intl.formatMessage(hm.nothingWaiting)}</SectionEmpty>
      )}
      {!waiting.pending && items.length > first ? (
        <div className="flex flex-wrap items-center gap-4">
          <Button
            variant="outline"
            size="sm"
            aria-expanded={all}
            aria-controls={LIST_ID}
            onClick={() => {
              setChosen(!all)
            }}
          >
            {all ? intl.formatMessage(hm.showFewer) : intl.formatMessage(hmv.showAll, { count: total })}
          </Button>
          {all && beyond > 0 ? (
            <SectionLink to="/inbox">{intl.formatMessage(hmv.moreInMemos, { count: beyond })}</SectionLink>
          ) : null}
        </div>
      ) : null}
    </PageSection>
  )
}
