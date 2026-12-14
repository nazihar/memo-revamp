import { Link, useNavigate } from '@tanstack/react-router'
import { FilePlus2 } from 'lucide-react'
import { Suspense } from 'react'
import { useIntl } from 'react-intl'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMyActionCounts } from '@/features/actions/my-actions'
import { memoTitles } from '@/features/memo/memo-messages'
import { usePhone } from '@/lib/use-media-query'
import { fm, fmv } from './inbox-messages'
import { INBOX_TABS, inboxSearch, tabOf, type InboxSearch, type InboxTab } from './inbox-params'
import { useInboxSummary } from './summary'
import { TABS, type TabProps } from './tabs'
import { useTeamAccess } from './team-access'

/**
 * `/inbox` (redesign E04 design §4.1; tabs of 2026-12-14): the header, then the tabs in the board's order, segmented (pills that scroll on
 * phones), each an address. Team shows only with team access, My actions only to people with actions or who open it by
 * its address. A tab's count is part of its name ("My actions, 3"), shown only where the server returns a total. Each
 * tab is a lazy chunk (`tabs.tsx`).
 */
export function InboxPage({ search, hash }: { search: InboxSearch; hash: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const phone = usePhone()
  const tab = tabOf(search)
  const team = useTeamAccess()
  const actions = useMyActionCounts()
  const summary = useInboxSummary()
  const shown = (t: InboxTab) => {
    const audience = TABS[t].audience
    return (
      audience === 'everyone' ||
      (audience === 'actions' && (actions.visible || tab === 'actions')) ||
      (audience === 'team' && team.visible)
    )
  }
  const tabs = INBOX_TABS.filter(shown)
  // The counts in the tabs' names. Waiting for you: the open tasks and the memos sent back to the person (the summary).
  // Committee actions: what waits for the person (to do and to verify), as before.
  const counts: Partial<Record<InboxTab, number>> = {
    tasks: summary.data ? summary.data.tasks + summary.data.returned : undefined,
    actions: actions.counts ? actions.counts.mine + actions.counts.toVerify : undefined,
  }
  const go: TabProps['go'] = (next, options) =>
    void navigate({ to: '/inbox', search: next, hash: options?.hash, replace: options?.replace })
  const label = (t: InboxTab) => intl.formatMessage(TABS[t].label)
  const Content = TABS[tab].Component

  return (
    <section aria-labelledby="inbox-title">
      <PageHeader
        title={<span id="inbox-title">{intl.formatMessage(fm.title)}</span>}
        description={intl.formatMessage(fm.lead)}
        actions={
          <Button render={<Link to="/memos/new" />}>
            <FilePlus2 aria-hidden="true" />
            {intl.formatMessage(memoTitles.newMemo)}
          </Button>
        }
      />
      {/* Each tab is an address, so the arrow keys move and Enter or Space opens: choosing on focus would load every
          list the arrows pass. */}
      <Tabs
        value={tab}
        onValueChange={(next: InboxTab) => {
          go(inboxSearch(next))
        }}
        className="gap-4"
      >
        <TabsList
          look={phone ? 'pills' : 'segmented'}
          aria-label={intl.formatMessage(fm.title)}
          activateOnFocus={false}
        >
          {tabs.map((t) => {
            const count = counts[t]
            return (
              <TabsTrigger
                key={t}
                value={t}
                aria-label={count ? intl.formatMessage(fmv.tabCount, { tab: label(t), count }) : undefined}
              >
                {label(t)}
                {count ? (
                  <span
                    aria-hidden="true"
                    className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-chip px-[5px] text-[11px] font-medium text-text-2 tabular-nums"
                  >
                    {intl.formatNumber(count)}
                  </span>
                ) : null}
              </TabsTrigger>
            )
          })}
        </TabsList>
        {/* A tab opened by its address but not offered (Team without a team view) has no tab to name its panel. */}
        <TabsContent value={tab} aria-label={tabs.includes(tab) ? undefined : label(tab)}>
          <Suspense fallback={<LoadingState />}>
            <Content search={search} hash={hash} go={go} />
          </Suspense>
        </TabsContent>
      </Tabs>
    </section>
  )
}
