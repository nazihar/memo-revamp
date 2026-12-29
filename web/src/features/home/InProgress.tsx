import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { PageSection, SECTION_BOX, SECTION_ROW, SectionLink } from '@/components/page/PageSection'
import { cn } from '@/lib/utils'
import { hm, hmv } from './home-messages'
import { IN_PROGRESS_LINK, whoseWords, type useInProgress } from './progress'
import { ReadError } from './states'

/** How many of the person's memos Home names. */
const SHOWN = 3

/** "Your memos in progress": who has each and for how long, the longest wait first. Left out when there is none. */
export function InProgress({ progress }: { progress: ReturnType<typeof useInProgress> }) {
  const intl = useIntl()
  const { query, memos, total } = progress
  if (!query.isError && !memos.length) return null
  return (
    <PageSection
      id="home-progress"
      title={intl.formatMessage(hm.progress)}
      link={
        memos.length ? (
          <SectionLink {...IN_PROGRESS_LINK}>
            {total === 1 ? intl.formatMessage(hm.seeInMemos) : intl.formatMessage(hmv.all, { count: total })}
          </SectionLink>
        ) : undefined
      }
    >
      {memos.length ? (
        <ul className={SECTION_BOX}>
          {memos.slice(0, SHOWN).map((memo) => (
            <li key={memo.id} className={cn(SECTION_ROW, 'relative flex flex-col gap-0.5 px-4 py-2.5 hover:bg-accent')}>
              <Link
                to="/memos/$memoId"
                params={{ memoId: memo.id }}
                className="truncate text-sm font-medium outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
              >
                <bdi>{memo.subject}</bdi>
              </Link>
              <span className="text-xs text-muted-foreground">{whoseWords(intl, memo)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ReadError
          title={intl.formatMessage(hm.progressFailed)}
          error={query.error}
          onRetry={() => void query.refetch()}
        />
      )}
    </PageSection>
  )
}
