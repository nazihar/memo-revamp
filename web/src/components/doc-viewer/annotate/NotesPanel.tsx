import { History } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import type { AnnotationElsewhereResponse, BookLineResponse } from '@/api/generated/types.gen'
import { EmptyLine } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'
import { itemAt } from '../book-tools'
import { dv } from '../doc-viewer-messages'
import type { OutlineEntry } from '../DocOutline'
import { PrivateLine } from '../viewer-frame'
import { an, anv } from './annotate-messages'
import { AuthorBadge, Swatch } from './NoteCard'
import type { Mark, MarkState, SharedMark } from './use-annotations'

/** A version of the reader's book that "Open revision n" can open. */
export interface OpenableVersion {
  copyId: string
  revision: number
  current: boolean
}

export type NotesTab = 'mine' | 'shared' | 'earlier'

/** A small label beside a mark's kind: Shared, Not saved yet, Not saved. */
function Chip({ tone, children }: { tone: 'neutral' | 'info' | 'warn' | 'danger'; children: string }) {
  return (
    <span
      className={cn(
        'inline-flex h-[18px] items-center rounded-md border px-1.5 text-xs font-medium whitespace-nowrap',
        tone === 'neutral' && 'border-border bg-muted text-text-2',
        tone === 'info' && 'border-info-border bg-info-bg text-info-fg',
        tone === 'warn' && 'border-status-warn-border bg-status-warn-bg text-status-warn-fg',
        tone === 'danger' && 'border-status-danger-border bg-status-danger-bg text-status-danger-fg',
      )}
    >
      {children}
    </span>
  )
}

/** One of the reader's marks in a Notes panel: its kind, words and note; choosing it goes to its page and opens it. */
export function MarkRow({
  mark,
  state,
  phone,
  extra,
  hint,
  onChoose,
}: {
  mark: Mark
  state: MarkState
  phone: boolean
  /** A label of the document's own beside the kind (a memo's "Sent"). */
  extra?: string | undefined
  /** A line of the document's own under it (a memo's "Drawings always stay private."). */
  hint?: string | undefined
  onChoose: (mark: Mark) => void
}) {
  const intl = useIntl()
  return (
    <li>
      <button
        type="button"
        onClick={() => {
          onChoose(mark)
        }}
        className={cn(
          'flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-start hover:bg-accent',
          phone && 'min-h-11',
        )}
      >
        <span className="flex flex-wrap items-center gap-1.5 text-meta">
          <Swatch colour={mark.colour} className="size-2.5" />
          <span className="font-semibold">{intl.formatMessage(an[`kind${mark.type}`])}</span>
          {mark.shared ? <Chip tone="info">{intl.formatMessage(an.chipShared)}</Chip> : null}
          {extra ? <Chip tone="info">{extra}</Chip> : null}
          {state === 'unsaved' ? <Chip tone="warn">{intl.formatMessage(an.chipUnsaved)}</Chip> : null}
          {state === 'rejected' ? <Chip tone="danger">{intl.formatMessage(an.chipRefused)}</Chip> : null}
        </span>
        {mark.quote ? (
          <span dir="auto" className="text-meta text-text-2">
            {intl.formatMessage(anv.quoted, { quote: mark.quote })}
          </span>
        ) : null}
        {mark.text ? (
          <span dir="auto" className="text-sm">
            {mark.text}
          </span>
        ) : null}
        {hint ? <span className="text-meta text-muted-foreground">{hint}</span> : null}
      </button>
    </li>
  )
}

/**
 * The Notes panel (board A3; feature updates, item 10): "Only you see your notes unless you share one.", then the tabs:
 * - **Mine (n)**: the reader's marks placed in this copy, by page with the item's title; each row
 *   its kind, colour, words and note, "Shared", "Not saved yet" or "Not saved"; choosing one goes to its page and opens
 *   the mark (the keyboard's way to every mark, board A5).
 * - **Earlier (n)**, "On an earlier version": marks this copy does not carry (made on a paper since replaced, or on the
 *   cover or contents), when there are any, with the revision and "Open revision n" while that version is still the
 *   reader's.
 * - **Shared with me (n)** (E04 T6), between them: notes others shared with the reader, by author, with the switch "Show
 *   notes shared with me on the pages" (a preference); choosing one goes to its page and opens its card. Shared notes
 *   are shown in the current version only.
 */
export function NotesPanel({
  marks,
  stateOf,
  shared,
  showShared,
  current,
  startTab,
  elsewhere,
  items,
  outline,
  versions,
  ready,
  failed,
  phone,
  onChoose,
  onChooseShared,
  onShowShared,
  onOpenVersion,
  onTryAgain,
}: {
  marks: readonly Mark[]
  stateOf: (id: string) => MarkState
  shared: readonly SharedMark[]
  /** Shared notes are drawn on the pages (the switch). */
  showShared: boolean
  /** The reader's current copy (shared notes are shown in it only). */
  current: boolean
  /** The tab open at first. */
  startTab?: NotesTab | undefined
  elsewhere: readonly AnnotationElsewhereResponse[]
  items: readonly BookLineResponse[]
  outline: readonly OutlineEntry[]
  versions: readonly OpenableVersion[]
  ready: boolean
  failed: boolean
  phone: boolean
  onChoose: (mark: Mark) => void
  onChooseShared: (mark: SharedMark) => void
  onShowShared: (show: boolean) => void
  onOpenVersion: (version: OpenableVersion) => void
  onTryAgain: () => void
}) {
  const intl = useIntl()
  const [tab, setTab] = useState<NotesTab>(startTab ?? 'mine')
  const switchId = useId()

  const groups: { page: number; head: string; marks: Mark[] }[] = []
  for (const mark of marks) {
    const last = groups[groups.length - 1]
    if (last?.page === mark.page) {
      last.marks.push(mark)
      continue
    }
    const item = itemAt(items, mark.page, outline)
    const title = item?.title ?? item?.number
    groups.push({
      page: mark.page,
      head: title
        ? intl.formatMessage(anv.groupPageTitled, { page: mark.page, title })
        : intl.formatMessage(anv.groupPage, { page: mark.page }),
      marks: [mark],
    })
  }

  const row = (mark: Mark) => (
    <MarkRow key={mark.id} mark={mark} state={stateOf(mark.id)} phone={phone} onChoose={onChoose} />
  )

  const empty = (text: string) => <EmptyLine bordered>{text}</EmptyLine>

  const mine = !ready ? null : (
    <div className="flex flex-col gap-2">
      {groups.length ? (
        <>
          <div aria-label={intl.formatMessage(an.yourNotes)} role="group" className="flex flex-col gap-3">
            {groups.map((g) => (
              <section key={g.page} aria-label={g.head} className="flex flex-col gap-0.5">
                <h4 dir="auto" className="text-xs font-semibold text-muted-foreground">
                  {g.head}
                </h4>
                <ul className="-mx-2 flex flex-col gap-0.5">{g.marks.map(row)}</ul>
              </section>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">{intl.formatMessage(an.chooseHint)}</p>
        </>
      ) : (
        empty(intl.formatMessage(an.noneYet))
      )}
    </div>
  )

  const byAuthor: { author: string; name: string; marks: SharedMark[] }[] = []
  for (const mark of shared) {
    const group = byAuthor.find((g) => g.author === mark.author.id)
    if (group) group.marks.push(mark)
    else byAuthor.push({ author: mark.author.id, name: mark.author.name, marks: [mark] })
  }
  const sharedRow = (mark: SharedMark) => (
    <li key={mark.id}>
      <button
        type="button"
        onClick={() => {
          onChooseShared(mark)
        }}
        className={cn(
          'flex w-full cursor-pointer flex-col gap-0.5 rounded-md px-2 py-1.5 text-start hover:bg-accent',
          phone && 'min-h-11',
        )}
      >
        <span className="flex flex-wrap items-center gap-1.5 text-meta">
          <Swatch colour={mark.colour} className="size-2.5" />
          <span className="font-semibold">{intl.formatMessage(an[`kind${mark.type}`])}</span>
          <span className="text-muted-foreground">{intl.formatMessage(anv.sharedRowWhere, { page: mark.page })}</span>
        </span>
        {mark.quote ? (
          <span dir="auto" className="text-meta text-text-2">
            {intl.formatMessage(anv.quoted, { quote: mark.quote })}
          </span>
        ) : null}
        {mark.text ? (
          <span dir="auto" className="text-sm">
            {mark.text}
          </span>
        ) : null}
      </button>
    </li>
  )
  const sharedTab = !ready ? null : (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{intl.formatMessage(an.sharedWithMe)}</h3>
      <div className={cn('flex items-center justify-between gap-3', phone && 'min-h-11')}>
        <span id={switchId} className="text-sm">
          {intl.formatMessage(an.showShared)}
        </span>
        <Switch
          aria-labelledby={switchId}
          checked={showShared}
          onCheckedChange={(on) => {
            onShowShared(on)
          }}
        />
      </div>
      {showShared ? null : <p className="text-xs text-muted-foreground">{intl.formatMessage(an.sharedHidden)}</p>}
      {byAuthor.length ? (
        <div aria-label={intl.formatMessage(an.notesSharedWithYou)} role="group" className="flex flex-col gap-3">
          {byAuthor.map((g) => (
            <section key={g.author} aria-label={g.name} className="flex flex-col gap-0.5">
              <h4 className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
                <AuthorBadge name={g.name} />
                {g.name}
              </h4>
              <ul className="-mx-2 flex flex-col gap-0.5">{g.marks.map(sharedRow)}</ul>
            </section>
          ))}
        </div>
      ) : (
        empty(intl.formatMessage(current ? an.noShared : an.sharedCurrentOnly))
      )}
      <p className="text-xs text-muted-foreground">{intl.formatMessage(an.sharedExplain)}</p>
    </div>
  )

  const earlier = (
    <div className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">{intl.formatMessage(an.onEarlier)}</h3>
      <p className="text-meta text-text-2">{intl.formatMessage(an.earlierExplain)}</p>
      <ul aria-label={intl.formatMessage(an.onEarlier)} className="flex flex-col">
        {elsewhere.map((e) => {
          const revision = e.madeOnRevision ?? 0
          const version = versions.find((v) => v.revision === revision)
          return (
            <li key={e.id} className="flex flex-col gap-1.5 border-t border-hover py-2">
              <span className="flex items-center gap-1.5 text-meta">
                {e.colour ? <Swatch colour={e.colour} className="size-2.5" /> : null}
                <span className="font-semibold">{intl.formatMessage(an[`kind${e.type ?? 'NOTE'}`])}</span>
                <span className="text-muted-foreground">
                  {e.itemNumber
                    ? intl.formatMessage(anv.earlierWhereItem, { revision, number: e.itemNumber })
                    : intl.formatMessage(anv.earlierWhere, { revision })}
                </span>
              </span>
              {e.quote ? (
                <span dir="auto" className="text-meta text-text-2">
                  {intl.formatMessage(anv.quoted, { quote: e.quote })}
                </span>
              ) : null}
              {e.text ? (
                <span dir="auto" className="text-sm">
                  {e.text}
                </span>
              ) : null}
              {version ? (
                <span>
                  <Button
                    variant="outline"
                    size={phone ? 'lg' : 'sm'}
                    onClick={() => {
                      onOpenVersion(version)
                    }}
                  >
                    <History aria-hidden="true" />
                    {intl.formatMessage(anv.openRevision, { revision })}
                  </Button>
                </span>
              ) : null}
            </li>
          )
        })}
      </ul>
    </div>
  )

  return (
    <div className="flex flex-col gap-3 px-1">
      <PrivateLine>{intl.formatMessage(an.private)}</PrivateLine>
      {failed ? (
        <div className="flex flex-col items-start gap-2">
          <p role="alert" className="text-sm">
            {intl.formatMessage(an.listFailed)}
          </p>
          <Button variant="outline" onClick={onTryAgain}>
            {intl.formatMessage(dv.tryAgain)}
          </Button>
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) => {
            setTab(value as NotesTab)
          }}
        >
          <TabsList aria-label={intl.formatMessage(an.notes)} look={phone ? 'pills' : 'underline'}>
            <TabsTrigger value="mine">{intl.formatMessage(anv.mine, { count: marks.length })}</TabsTrigger>
            <TabsTrigger value="shared">{intl.formatMessage(anv.sharedTab, { count: shared.length })}</TabsTrigger>
            {elsewhere.length ? (
              <TabsTrigger value="earlier">{intl.formatMessage(anv.earlier, { count: elsewhere.length })}</TabsTrigger>
            ) : null}
          </TabsList>
          <TabsContent value="mine">{mine}</TabsContent>
          <TabsContent value="shared">{sharedTab}</TabsContent>
          {elsewhere.length ? <TabsContent value="earlier">{earlier}</TabsContent> : null}
        </Tabs>
      )}
    </div>
  )
}
