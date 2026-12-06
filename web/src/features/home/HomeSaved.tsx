import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Bookmark } from 'lucide-react'
import { useIntl } from 'react-intl'
import { listSavedSearchesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { locationOf } from '@/features/search/search-params'
import { hm } from './home-messages'
import { CARD_LIST, CARD_ROW, CardEmpty, CardError, CardSkeleton, HeaderLink, HomeSection } from './HomeSection'

/** How many saved searches the card lists before "All". */
const SHOWN = 5

/**
 * "Saved searches" on Home (design §3.2): the person's own, at most five, each opening the Search page with its
 * filters (the words go in the fragment, never the query string), then "All" (`/search/saved`). Not on phones: there
 * it is in the sidebar (HomePhone).
 */
export function HomeSaved() {
  const intl = useIntl()
  const saved = useQuery(listSavedSearchesOptions())
  const items = (saved.data ?? []).slice(0, SHOWN)
  return (
    <HomeSection
      id="home-saved"
      title={intl.formatMessage(hm.savedTitle)}
      link={<HeaderLink to="/search/saved">{intl.formatMessage(hm.savedAll)}</HeaderLink>}
    >
      {saved.isPending ? (
        <CardSkeleton rows={3} />
      ) : saved.isError ? (
        <CardError
          title={intl.formatMessage(hm.savedFailed)}
          error={saved.error}
          onRetry={() => void saved.refetch()}
        />
      ) : items.length === 0 ? (
        <CardEmpty>{intl.formatMessage(hm.savedEmpty)}</CardEmpty>
      ) : (
        <ul className={CARD_LIST}>
          {items.map((s) => {
            const target = locationOf(s.criteria)
            return (
              <li key={s.id} className={CARD_ROW}>
                <Link
                  to="/search"
                  search={target.search}
                  hash={target.hash}
                  className="flex min-h-10 items-center gap-2.5 px-3.5 text-[0.8125rem] hover:bg-accent touch:min-h-11"
                >
                  <Bookmark aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
                  <span dir="auto" className="min-w-0 flex-1 truncate [text-align:match-parent]">
                    {s.name}
                  </span>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </HomeSection>
  )
}
