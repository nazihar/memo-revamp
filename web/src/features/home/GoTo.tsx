import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { listMyForumsOptions } from '@/api/generated/@tanstack/react-query.gen'
import { SectionLink } from '@/components/page/PageSection'
import { inboxSearch } from '@/features/inbox/inbox-params'
import { memoCountOptions } from '@/features/inbox/memo-list'
import { useTerms } from '@/features/terms/terms'
import { hm, hmv } from './home-messages'

const drafts = memoCountOptions('DRAFTS')

/** "Go to": the person's drafts with how many, their committees when they sit on one, and their saved searches. */
export function GoTo() {
  const intl = useIntl()
  const terms = useTerms()
  const count = useQuery(drafts).data ?? 0
  const forums = useQuery(listMyForumsOptions()).data ?? []
  const seated = forums.some((f) => f.state === 'IN_OFFICE' || f.state === 'UPCOMING')
  return (
    <nav
      aria-labelledby="home-goto"
      className="flex flex-wrap items-baseline gap-x-6 gap-y-3 border-t pt-5 max-sm:gap-x-5"
    >
      <h2 id="home-goto" className="text-sm font-semibold max-sm:w-full">
        {intl.formatMessage(hm.goTo)}
      </h2>
      <SectionLink to="/inbox" search={inboxSearch('drafts', {})}>
        {intl.formatMessage(hmv.drafts, { count })}
      </SectionLink>
      {seated ? <SectionLink to="/committees">{intl.formatMessage(hmv.committees, terms)}</SectionLink> : null}
      <SectionLink to="/search/saved">{intl.formatMessage(hm.saved)}</SectionLink>
    </nav>
  )
}
