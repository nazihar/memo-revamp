import { Link } from '@tanstack/react-router'
import { Minus, Plus } from 'lucide-react'
import { useState } from 'react'
import { useIntl } from 'react-intl'
import { adminItems, adminSections, sectionLabels, type AdminSection, type NavItem } from '@/app/navigation'
import { FigureRow, FigureRowSkeleton } from '@/components/page/FigureRow'
import { PageHeader } from '@/components/page/PageHeader'
import { PageSection, SECTION_BOX, SECTION_ROW, SectionEmpty } from '@/components/page/PageSection'
import { SectionError } from '@/components/page/States'
import { TodoList } from '@/components/page/TodoList'
import { Skeleton } from '@/components/ui/skeleton'
import { useMyAccess } from '@/features/access/access'
import { useSession, viewerOf } from '@/features/auth/session'
import { useTerms } from '@/features/terms/terms'
import { usePhone } from '@/lib/use-media-query'
import { cn } from '@/lib/utils'
import { useAdminReads, type AdminReads } from './admin-reads'
import { figuresOf, waitingOf } from './admin-waiting'
import { entrySentences, om, omv } from './overview-messages'

/** Between an entry's name and its line, so a screen reader reads "Users Invite people…". */
const SPACE = ' '
/** Before what runs on a page now: "Import · 1 in progress". */
const DOT = '· '

/** The groups in the order of the approved sketch: the ones used most often first. */
const GROUP_ORDER: readonly AdminSection[] = [
  'people',
  'memoTypes',
  'workflows',
  'settings',
  'committeeTypes',
  'records',
]

interface Group {
  id: AdminSection
  items: NavItem[]
}

/**
 * `/admin` (feature updates, item 38): three figures, what is waiting for the viewer with the most urgent first, then
 * every administration page they may open, in groups. On phones the waiting list comes before the figures, and a group
 * shows its pages once tapped.
 */
export function AdminHomePage() {
  const intl = useIntl()
  const phone = usePhone()
  const session = useSession()
  const access = useMyAccess(session.data?.state === 'AUTHENTICATED')
  const reads = useAdminReads()
  const byId = new Map(adminItems(viewerOf(session.data, access.data)).map((i) => [i.id, i]))
  const groups = GROUP_ORDER.map((id) => ({
    id,
    items: (adminSections.find((s) => s.id === id)?.pages ?? []).flatMap((page) => byId.get(page) ?? []),
  })).filter((g) => g.items.length > 0)
  const importing = reads.importing > 0 ? intl.formatMessage(omv.importing, { count: reads.importing }) : undefined
  const notes: Notes = importing ? { imports: importing } : {}

  return (
    <section aria-labelledby="admin-title" className="flex flex-col gap-6">
      <PageHeader
        className="mb-0"
        title={<span id="admin-title">{intl.formatMessage(om.title)}</span>}
        description={intl.formatMessage(om.lead)}
      />
      {phone ? null : <Figures reads={reads} />}
      <Waiting reads={reads} />
      {phone ? <Figures reads={reads} /> : null}
      {groups.length > 0 ? (
        <PageSection id="admin-settings" title={intl.formatMessage(om.settingsTitle)}>
          {phone ? <ClosedGroups groups={groups} notes={notes} /> : <OpenGroups groups={groups} notes={notes} />}
        </PageSection>
      ) : null}
    </section>
  )
}

/** The figures the viewer may see; none for someone who manages neither people nor tasks. */
function Figures({ reads }: { reads: AdminReads }) {
  const intl = useIntl()
  if (reads.users.isLoading || reads.tasks.isLoading) {
    return <FigureRowSkeleton count={3} loading={intl.formatMessage(om.loading)} />
  }
  const figures = figuresOf(intl, reads)
  return figures.length > 0 ? <FigureRow label={intl.formatMessage(om.figures)} figures={figures} phone="rows" /> : null
}

function Waiting({ reads }: { reads: AdminReads }) {
  const intl = useIntl()
  const terms = useTerms()
  const items = waitingOf(intl, reads, terms)
  return (
    <PageSection id="admin-waiting" title={intl.formatMessage(om.waitingTitle)}>
      {!reads.settled ? (
        <div className={cn(SECTION_BOX, 'flex flex-col gap-2 px-4 py-3')}>
          <span className="sr-only">{intl.formatMessage(om.loading)}</span>
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ) : items.length > 0 ? (
        <TodoList labelledBy="admin-waiting" items={items} />
      ) : reads.failed ? null : (
        <SectionEmpty>{intl.formatMessage(om.nothingWaiting)}</SectionEmpty>
      )}
      {/* Never "Nothing is waiting" when a read that would know has failed. */}
      {reads.settled && reads.failed ? (
        <SectionError title={intl.formatMessage(om.waitingFailed)} onRetry={reads.retry} />
      ) : null}
    </PageSection>
  )
}

type Notes = Record<string, string>

function OpenGroups({ groups, notes }: { groups: Group[]; notes: Notes }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {groups.map((group) => (
        <section
          key={group.id}
          aria-labelledby={`admin-section-${group.id}`}
          className="flex flex-col rounded-[10px] border bg-card p-2 text-card-foreground"
        >
          <h3 id={`admin-section-${group.id}`} className="px-2.5 pt-2 pb-1 text-sm font-semibold">
            {intl.formatMessage(sectionLabels[group.id], terms)}
          </h3>
          <Entries items={group.items} notes={notes} />
        </section>
      ))}
    </div>
  )
}

/** The groups on a phone: one row each, its pages under it once tapped. */
function ClosedGroups({ groups, notes }: { groups: Group[]; notes: Notes }) {
  const intl = useIntl()
  const terms = useTerms()
  const [open, setOpen] = useState<readonly AdminSection[]>([])
  return (
    <>
      <div className={SECTION_BOX}>
        {groups.map((group) => {
          const shown = open.includes(group.id)
          const pages = `admin-pages-${group.id}`
          const Icon = shown ? Minus : Plus
          return (
            <div key={group.id} className={SECTION_ROW}>
              <h3 className="text-sm font-semibold">
                <button
                  type="button"
                  aria-expanded={shown}
                  aria-controls={pages}
                  onClick={() => {
                    setOpen(shown ? open.filter((id) => id !== group.id) : [...open, group.id])
                  }}
                  className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-start hover:bg-accent focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                >
                  {intl.formatMessage(sectionLabels[group.id], terms)}
                  <Icon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                </button>
              </h3>
              <div id={pages} hidden={!shown} className="px-1.5 pb-2">
                <Entries items={group.items} notes={notes} />
              </div>
            </div>
          )
        })}
      </div>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(om.tapGroup)}</p>
    </>
  )
}

/** A group's pages, each with a line on what it holds; [notes] says what runs there now ("1 in progress"). */
function Entries({ items, notes }: { items: NavItem[]; notes: Notes }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <ul className="flex flex-col">
      {items.map((item) => {
        const sentence = entrySentences[item.id]
        const note = notes[item.id]
        return (
          <li key={item.id}>
            <Link
              to={item.to}
              className="flex min-h-11 flex-col justify-center gap-0.5 rounded-md px-2.5 py-1.5 text-sm hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
            >
              <span>
                <span className="font-medium">{intl.formatMessage(item.label, terms)}</span>
                {note ? SPACE : null}
                {note ? <span className="text-muted-foreground">{DOT + note}</span> : null}
              </span>
              {sentence ? SPACE : null}
              {sentence ? (
                <span className="text-xs text-muted-foreground">{intl.formatMessage(sentence, terms)}</span>
              ) : null}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
