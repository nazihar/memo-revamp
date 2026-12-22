import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Info, UserPlus } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useIntl } from 'react-intl'
import {
  getForumOptions,
  getForumPolicyOptions,
  listClassificationLevelsOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { ForumPolicyResponse, ForumResponse, MemberResponse } from '@/api/generated/types.gen'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState, pageStateFor } from '@/components/page/States'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { ResponsiveMenu, ResponsiveMenuItem } from '@/components/ui/responsive-menu'
import { Count } from '@/components/ui/count'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { holds, useMyAccess } from '@/features/access/access'
import { ao } from '@/features/actions/officer/messages'
import { Tracker } from '@/features/actions/officer/Tracker'
import { DecisionsTab } from '@/features/decision-register/CommitteeDecisions'
import { seesCommitteeDecisions } from '@/features/decision-register/committee-access'
import { MeetingsTab } from '@/features/meetings/MeetingsTab'
import { mm } from '@/features/meetings/messages'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { AboutSheet } from './AboutSheet'
import { CloneForumDialog, DissolveForumDialog, EditForumDialog } from './ForumDialogs'
import { ForumFacts } from './ForumFacts'
import { rm } from '@/features/rooms/messages'
import { seesRoomsTab } from '@/features/rooms/data'
import { RoomsTab } from '@/features/rooms/RoomsTab'
import { FORUM_TABS, type ForumSearch, type ForumTab } from './forum-tabs'
import { ChangeRoleDialog, EndDialog, RenewDialog, WithdrawDialog } from './MemberDialogs'
import { MembersTab } from './MembersTab'
import { MemberSheet } from './MemberSheet'
import { fm, fmt, fmv } from './messages'
import { sm } from './submission-messages'
import { seesPapers } from './submissions'
import { openPapersOptions } from './papers'
import { SubmissionsTab } from './SubmissionsTab'
import { today } from './shared'

/** Between a tab's name and its count, so the tab's name reads "Papers 2" (as the admin list's tabs). */
const SPACE = ' '

/** What a row menu or the page menu opened. */
export type MemberAction = 'renew' | 'changeRole' | 'edit' | 'end' | 'withdraw'

type Open =
  { kind: 'add' } | { kind: 'clone' | 'editForum' | 'dissolve' } | { kind: MemberAction; member: MemberResponse }

/**
 * `/committees/$forumId` (flow K2, ADR-0056; redesigned 2026-12-15): the title with its type, classification and
 * reporting line, a strip of what people come for (ForumFacts), then five tabs: Members (in office on a date, or every
 * term), Meetings, Papers (officers), Decisions (members, officers and oversight) and Actions. "About this committee"
 * opens a side sheet with its people, where it sits, its code and its rules. Administrators and the committee's
 * secretaries add and change members; administrators also clone, edit and dissolve, from the page's ⋯ (only Clone once
 * dissolved). On phones About, Add member and those sit in one ⋯ (a bottom sheet). The tabs are underlined on desktop
 * and pills on phones (redesign E09 T4); "Back to Committees" is the route's (`staticData.back`), above the title.
 */
export function ForumPage({
  forumId,
  search,
  onSearch,
}: {
  forumId: string
  search: ForumSearch
  onSearch: (next: ForumSearch) => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const forum = useQuery(getForumOptions({ path: { forumId } }))
  const [on, setOn] = useState(today())
  const policy = useQuery({ ...getForumPolicyOptions({ path: { forumId }, query: { on } }), enabled: Boolean(on) })
  // The strip's quorum and About read the policy today, whatever day Members shows (the same query when it is today).
  const policyToday = useQuery(getForumPolicyOptions({ path: { forumId }, query: { on: today() } }))
  const [open, setOpen] = useState<Open>()
  const officer = forum.data ? seesPapers(forum.data) : false
  const papers = useQuery({ ...openPapersOptions(forumId), enabled: officer })
  const access = useMyAccess()
  const phone = usePhone()
  // Stable, so the member tables keep their columns (and an open row menu) across renders.
  const act = useCallback((kind: MemberAction, member: MemberResponse) => {
    setOpen({ kind, member })
  }, [])

  if (forum.isPending) return <LoadingState />
  if (forum.isError) {
    return pageStateFor(forum.error, {
      onRetry: () => void forum.refetch(),
      missing: {
        title: intl.formatMessage(fmt.notFound, terms),
        actions: <Button render={<Link to="/committees" />}>{intl.formatMessage(fmt.goTo, terms)}</Button>,
      },
    })
  }
  const f = forum.data
  const close = () => {
    setOpen(undefined)
  }
  // Decisions (2026-12-15): the register filtered to the committee, for its members, officers and oversight.
  const decisions = seesCommitteeDecisions(f, access.data)
  // The action tracker (E07 T10, flow AN): its officers, members, forum.read and forums.manage; the server decides the rows.
  const tracker = Boolean(f.myRole) || f.canManage || holds(access.data, 'forum.read')
  // Review rooms (Phase 5 E09 T6, board R1): every member and officer (owner Q6), the empty state when none is theirs.
  const rooms = seesRoomsTab(f)
  const shown: ForumTab =
    search.tab &&
    FORUM_TABS.includes(search.tab) &&
    (search.tab !== 'submissions' || officer) &&
    (search.tab !== 'resolutions' || decisions) &&
    (search.tab !== 'actions' || tracker) &&
    (search.tab !== 'rooms' || rooms)
      ? search.tab
      : 'members'
  const goTab = (next: ForumTab) => {
    onSearch(next === 'members' ? {} : { tab: next })
  }
  const setAbout = (about: boolean) => {
    const rest: ForumSearch = { ...search }
    delete rest.about
    onSearch(about ? { ...rest, about: true } : rest)
  }
  const waiting = papers.data?.filter((p) => p.status === 'QUEUED').length ?? 0
  const addsMembers = f.canManageMembers && f.status === 'ACTIVE'
  const aboutLabel = intl.formatMessage(fmt.about, terms)
  const adminItems = f.canManage ? (
    <>
      <ResponsiveMenuItem
        onSelect={() => {
          setOpen({ kind: 'clone' })
        }}
      >
        {intl.formatMessage(fm.clone)}
      </ResponsiveMenuItem>
      {f.status === 'ACTIVE' ? (
        <>
          <ResponsiveMenuItem
            onSelect={() => {
              setOpen({ kind: 'editForum' })
            }}
          >
            {intl.formatMessage(fm.edit)}
          </ResponsiveMenuItem>
          <ResponsiveMenuItem
            destructive
            onSelect={() => {
              setOpen({ kind: 'dissolve' })
            }}
          >
            {intl.formatMessage(fm.dissolve)}
          </ResponsiveMenuItem>
        </>
      ) : null}
    </>
  ) : null

  return (
    <section aria-labelledby="forum-title" className="flex flex-col gap-4">
      <PageHeader
        className="mb-0"
        title={<span id="forum-title">{intl.formatMessage(fmv.nameWithCode, { name: f.name, code: f.code })}</span>}
        status={<Badge tone={f.status === 'ACTIVE' ? 'ok' : 'neutral'}>{intl.formatMessage(fm[f.status])}</Badge>}
        description={<Summary forum={f} policy={policy.data} />}
        actions={
          phone ? (
            <ResponsiveMenu label={intl.formatMessage(fm.more)} size="icon" outline>
              <ResponsiveMenuItem
                onSelect={() => {
                  setAbout(true)
                }}
              >
                {aboutLabel}
              </ResponsiveMenuItem>
              {addsMembers ? (
                <ResponsiveMenuItem
                  onSelect={() => {
                    setOpen({ kind: 'add' })
                  }}
                >
                  {intl.formatMessage(fm.addMember)}
                </ResponsiveMenuItem>
              ) : null}
              {adminItems}
            </ResponsiveMenu>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  setAbout(true)
                }}
              >
                <Info aria-hidden="true" />
                {aboutLabel}
              </Button>
              {addsMembers ? (
                <Button
                  onClick={() => {
                    setOpen({ kind: 'add' })
                  }}
                >
                  <UserPlus aria-hidden="true" />
                  {intl.formatMessage(fm.addMember)}
                </Button>
              ) : null}
              {adminItems ? (
                <ResponsiveMenu label={intl.formatMessage(fm.more)} size="icon" outline>
                  {adminItems}
                </ResponsiveMenu>
              ) : null}
            </>
          )
        }
      />
      <ForumFacts forum={f} policy={policyToday.data} officer={officer} tracker={tracker} onTab={goTab} />
      <Tabs
        value={shown}
        onValueChange={(value) => {
          const next = FORUM_TABS.find((t) => t === value)
          if (next) goTab(next)
        }}
      >
        <TabsList
          look={phone ? 'pills' : 'underline'}
          activateOnFocus={false}
          aria-label={intl.formatMessage(fmt.tabs, terms)}
        >
          <TabsTrigger value="members">{intl.formatMessage(fm.tabMembers)}</TabsTrigger>
          <TabsTrigger value="meetings">{intl.formatMessage(mm.tab)}</TabsTrigger>
          {officer ? (
            <TabsTrigger value="submissions">
              {intl.formatMessage(sm.tab)}
              {waiting ? SPACE : null}
              {waiting ? <Count>{intl.formatNumber(waiting)}</Count> : null}
            </TabsTrigger>
          ) : null}
          {decisions ? <TabsTrigger value="resolutions">{intl.formatMessage(fm.tabDecisions)}</TabsTrigger> : null}
          {rooms ? <TabsTrigger value="rooms">{intl.formatMessage(rm.tab)}</TabsTrigger> : null}
          {tracker ? <TabsTrigger value="actions">{intl.formatMessage(ao.tab)}</TabsTrigger> : null}
        </TabsList>
        <TabsContent value="members" className="pt-4">
          <MembersTab
            forum={f}
            policy={policy.data}
            policyPending={policy.isPending}
            on={on}
            onDate={setOn}
            view={search.view === 'every' ? 'every' : 'inOffice'}
            onView={(view) => {
              onSearch(view === 'every' ? { view: 'every' } : {})
            }}
            onAction={act}
          />
        </TabsContent>
        <TabsContent value="meetings" className="pt-4">
          <MeetingsTab forum={f} />
        </TabsContent>
        {officer ? (
          <TabsContent value="submissions" className="pt-4">
            <SubmissionsTab forum={f} policy={policy.data} />
          </TabsContent>
        ) : null}
        {decisions ? (
          <TabsContent value="resolutions" className="pt-4">
            <DecisionsTab forum={f} />
          </TabsContent>
        ) : null}
        {rooms ? (
          <TabsContent value="rooms" className="pt-4">
            <RoomsTab forum={f} />
          </TabsContent>
        ) : null}
        {tracker ? (
          <TabsContent value="actions" className="pt-4">
            <Tracker forum={f} meeting={search.meeting} />
          </TabsContent>
        ) : null}
      </Tabs>
      {search.about ? (
        <AboutSheet
          forum={f}
          policy={policyToday.data}
          policyError={policyToday.isError ? policyToday.error : undefined}
          onRetry={() => void policyToday.refetch()}
          onClose={() => {
            setAbout(false)
          }}
          onEdit={
            f.canManage && f.status === 'ACTIVE'
              ? () => {
                  setAbout(false)
                  setOpen({ kind: 'editForum' })
                }
              : undefined
          }
          onMembers={() => {
            onSearch({})
          }}
        />
      ) : null}
      {open?.kind === 'add' ? <MemberSheet forum={f} policy={policy.data} onClose={close} /> : null}
      {open?.kind === 'edit' ? (
        <MemberSheet forum={f} policy={policy.data} member={open.member} onClose={close} />
      ) : null}
      {open?.kind === 'renew' ? (
        <RenewDialog forum={f} member={open.member} policy={policy.data} onClose={close} />
      ) : null}
      {open?.kind === 'changeRole' ? <ChangeRoleDialog forum={f} member={open.member} onClose={close} /> : null}
      {open?.kind === 'end' ? <EndDialog forum={f} member={open.member} onClose={close} /> : null}
      {open?.kind === 'withdraw' ? <WithdrawDialog forum={f} member={open.member} onClose={close} /> : null}
      {open?.kind === 'clone' ? <CloneForumDialog forum={f} onClose={close} /> : null}
      {open?.kind === 'editForum' ? <EditForumDialog forum={f} onClose={close} /> : null}
      {open?.kind === 'dissolve' ? <DissolveForumDialog forum={f} onClose={close} /> : null}
    </section>
  )
}

/** "Board committee · Confidential · Reports to: Board". The classification is the committee's own, else its type's default. */
function Summary({ forum, policy }: { forum: ForumResponse; policy?: ForumPolicyResponse }) {
  const intl = useIntl()
  const levels = useQuery(listClassificationLevelsOptions())
  const classificationId = forum.classificationId ?? policy?.defaultClassificationId
  const classification = levels.data?.find((l) => l.id === classificationId)?.name
  return [
    forum.typeName,
    classification,
    forum.parentName ? intl.formatMessage(fmv.reportsTo, { name: forum.parentName }) : undefined,
  ]
    .filter(Boolean)
    .join(' · ')
}
