import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  ChevronDown,
  Download,
  Ellipsis,
  FileText,
  GitCompare,
  Highlighter,
  History,
  Info,
  MessageSquareText,
  PenLine,
  Search,
  StickyNote,
} from 'lucide-react'
import { lazy, Suspense, useId, useMemo, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { getFileOptions, getMemoOptions, listMemoNotesOptions } from '@/api/generated/@tanstack/react-query.gen'
import { getFileVersionRenditions } from '@/api/generated/sdk.gen'
import type { DocumentView, FileVersionView, MemoView } from '@/api/generated/types.gen'
import { an } from '@/components/doc-viewer/annotate/annotate-messages'
import type { SharedMark } from '@/components/doc-viewer/annotate/use-annotations'
import { SearchPanel } from '@/components/doc-viewer/book-search'
import { markable, NO_SEARCH, type BookSearch } from '@/components/doc-viewer/book-tools'
import { bs, bv } from '@/components/doc-viewer/book-viewer-messages'
import { dv, wordsOf } from '@/components/doc-viewer/doc-viewer-messages'
import type { Found } from '@/components/doc-viewer/pdf-search'
import { fold } from '@/components/doc-viewer/search-marks'
import type { Opening } from '@/components/doc-viewer/use-pdf-document'
import { useViewer, type StartPanel } from '@/components/doc-viewer/use-viewer'
import {
  BarButton,
  PageCounter,
  PanelFrame,
  PhoneBar,
  PrivateLine,
  SheetRow,
  ToolsBar,
  ViewerNotice,
  ZoomButtons,
  type PhoneBarItem,
} from '@/components/doc-viewer/viewer-frame'
import { BackLink } from '@/components/page/BackLink'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useTerms } from '@/features/terms/terms'
import { cn } from '@/lib/utils'
import { CompareVersions } from '../CompareVersions'
import { fileSize } from '../file-size'
import { referenceOf } from '../memo-fields'
import { DocumentSignatures } from '../signatures/SignatureLayer'
import { useSignatures } from '../signatures/use-signatures'
import { commentMark } from './memo-marks'
import { rm, rmv } from './reader-messages'

// PDF.js and the pages, and the marks with their tools: chunks of their own, shared with the board book's viewer.
const DocPages = lazy(() => import('@/components/doc-viewer/DocPages'))
const MemoMarks = lazy(() => import('./MemoMarks'))

const contentUrl = (fileId: string, versionId: string) => `/api/v1/files/${fileId}/versions/${versionId}/content`
const pdfUrl = (fileId: string, versionId: string) => `/api/v1/files/${fileId}/versions/${versionId}/renditions/pdf`

/** Where a version's pages are: its PDF, still being made, or not possible for this kind of file (ADR-0045). */
async function openVersion(fileId: string, versionId: string): Promise<Opening> {
  const { data, response } = await getFileVersionRenditions({ path: { fileId, versionId } })
  if (data?.preview === 'PDF') return { state: 'ready', url: pdfUrl(fileId, versionId) }
  if (data?.preview === 'PENDING') return { state: 'making', seconds: 3 }
  if (data) return { state: 'failed', reason: 'notPossible' }
  return response?.status === 403 || response?.status === 404 ? { state: 'notAvailable' } : { state: 'failed' }
}

/**
 * `/memos/$memoId/document?mode=view` (feature updates, items 10 and 2, board 5): a memo's document with the board book
 * viewer's page and tools. Every version is read as its PDF, so a mark is always on a page everyone sees the same; the
 * document editor opens only for editing.
 *
 * - The bar: Back to the memo, the memo's title and number, the version menu (Compare versions at its end); Download and
 *   About this document. Under it Search; zoom and the page; Highlight, Note, Draw, the colour and Notes. On phones Search,
 *   Mark up, Notes and More at the bottom.
 * - A submitted memo's signatures, on the current version's pages and, for those without a place, on one after the last
 *   (ADR-0084). The document itself is never changed.
 * - The marks are the reader's alone. Which comments go to the others is chosen when deciding (`SendComments`).
 * - [comment] opens the page at a comment sent with a decision or a note ("Show on the page" on the note sheet).
 */
export default function MemoReader({ memoId, comment }: { memoId: string; comment?: string | undefined }) {
  const intl = useIntl()
  const terms = useTerms()
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const doc = memo.data?.document
  // Where the comment is: on the note sheet, which everyone who opens the memo can read.
  const notes = useQuery({ ...listMemoNotesOptions({ path: { id: memoId } }), enabled: comment !== undefined })
  const file = useQuery({
    ...getFileOptions({ path: { fileId: doc?.fileId ?? '' } }),
    enabled: doc !== undefined && doc !== null,
  })
  const sent = useMemo(() => {
    for (const entry of comment ? (notes.data?.entries ?? []) : []) {
      const found = entry.comments.find((c) => c.id === comment)
      if (found) return { versionId: found.versionId, mark: commentMark(found, entry) }
    }
    return undefined
  }, [comment, notes.data])

  // A comment on an earlier version waits for the file's versions, so the page opens on the right one at once.
  const finding =
    (comment !== undefined && notes.isPending) || (sent && sent.versionId !== doc?.versionId && file.isPending)
  if (memo.isPending || memo.isError || !doc || finding) {
    // Nothing to read yet: the way back, then the page's state (the full window has no other way out).
    return (
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <BackLink to={`/memos/${memoId}`} className="mb-0 self-start">
          {intl.formatMessage(wordsOf.memo.back, terms)}
        </BackLink>
        {memo.isPending || (doc && finding) ? (
          <LoadingState />
        ) : (
          <ErrorState error={memo.error} onRetry={() => void memo.refetch()} />
        )}
      </div>
    )
  }
  return (
    <Reader
      memo={memo.data}
      doc={doc}
      versions={file.data?.versions ?? []}
      sent={sent}
      asked={comment !== undefined}
      onTrouble={() => void memo.refetch()}
    />
  )
}

/** A version as the page needs it: from the file's list, or what the memo says of its current one. */
type Version = Pick<FileVersionView, 'versionId' | 'number' | 'name' | 'sizeBytes' | 'uploadedAt' | 'pdfPages'>

function Reader({
  memo,
  doc,
  versions,
  sent,
  asked,
  onTrouble,
}: {
  memo: MemoView
  doc: DocumentView
  versions: FileVersionView[]
  sent: { versionId: string; mark: SharedMark } | undefined
  /** The page was opened at a comment. */
  asked: boolean
  /** The memo or its document is no longer the reader's (or the session ended): the page asks again and says so. */
  onTrouble: () => void
}) {
  const intl = useIntl()
  const terms = useTerms()
  const back = { to: '/memos/$memoId', params: { memoId: memo.id } } as const
  const [chosen, setChosen] = useState(sent?.versionId ?? doc.versionId)
  const shown: Version = versions.find((v) => v.versionId === chosen) ?? doc
  const versionId = shown.versionId
  const current = versionId === doc.versionId
  const comment = sent?.versionId === versionId ? sent.mark : undefined
  const missing = asked && !(sent && (comment !== undefined || versions.some((v) => v.versionId === sent.versionId)))

  const [comparing, setComparing] = useState(false)
  const viewer = useViewer({ reading: true, first: undefined, covered: comparing })
  const { size, attach, scroller, scale, panel, marking, setMarking, jumpTo, annotate, toPages } = viewer
  const phone = size === 'phone'
  const panelId = useId()
  const startId = `${panelId}-start`
  const notesId = `${panelId}-notes`
  const titleId = `${panelId}-title`

  const [at, setAt] = useState<{ page: number; pages: number }>()
  const [attempt, setAttempt] = useState(0)
  /** The version whose pages have loaded: it can be searched and marked. */
  const [opened, setOpened] = useState<string>()
  const readable = opened === versionId
  const [markingReady, setMarkingReady] = useState(false)
  const canMark = readable && markingReady
  // Its signatures stand on the version that was approved: the current one (ADR-0084). None until it is submitted.
  const signatures = useSignatures(memo, current)
  const signed =
    current && signatures.data?.ready && signatures.data.signatures.some((s) => s.state !== 'PLANNED')
      ? signatures.data
      : undefined
  const [search, setSearch] = useState<BookSearch>(NO_SEARCH)
  const find = useRef<((words: string) => Promise<Found>) | undefined>(undefined)
  const marked = markable(search)
  const marks = useMemo(() => (marking && marked ? fold(marked) : undefined), [marking, marked])

  const [toolSlot, setToolSlot] = useState<HTMLDivElement | null>(null)
  const [stripSlot, setStripSlot] = useState<HTMLDivElement | null>(null)
  const [overlay, setOverlay] = useState<HTMLDivElement | null>(null)
  const [notesSlot, setNotesSlot] = useState<HTMLDivElement | null>(null)

  const openIt = (next: string) => {
    if (next === versionId) return
    setChosen(next)
    setAt(undefined)
    setSearch(NO_SEARCH)
    setMarking(false)
    setMarkingReady(false)
    setAttempt(0)
    viewer.leavePanel()
  }
  const goPage = (page: number) => {
    jumpTo.current?.(page)
    viewer.leavePanel()
  }

  const reference = referenceOf(intl, memo.reference)
  const title = phone ? reference : intl.formatMessage(rmv.title, { subject: memo.subject, reference })
  const versionWords = intl.formatMessage(current ? rmv.versionCurrent : rmv.versionEarlier, { number: shown.number })
  const backWords = intl.formatMessage(wordsOf.memo.back, terms)
  const download = contentUrl(doc.fileId, versionId)
  const day = (at: string) => intl.formatDate(at, { day: 'numeric', month: 'short', year: 'numeric' })
  const uploaded = (v: FileVersionView) =>
    intl.formatMessage(v.versionId === doc.versionId ? rmv.uploadedCurrent : rmv.uploadedEarlier, {
      date: day(v.uploadedAt),
    })

  const versionsMenu =
    versions.length > 1 ? (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" />}>
          {size === 'wide' ? versionWords : intl.formatMessage(rmv.versionName, { number: shown.number })}
          <ChevronDown aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" aria-label={intl.formatMessage(rm.versions)} className="min-w-64">
          <DropdownMenuRadioGroup value={versionId} onValueChange={openIt}>
            {versions.map((v) => (
              <DropdownMenuRadioItem key={v.versionId} value={v.versionId} className="items-start">
                <span className="flex flex-col gap-px">
                  <span>{intl.formatMessage(rmv.versionName, { number: v.number })}</span>
                  <span className="text-xs text-muted-foreground">{uploaded(v)}</span>
                </span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={() => {
              setComparing(true)
            }}
          >
            <GitCompare aria-hidden="true" />
            {intl.formatMessage(rm.compare)}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      <span className="text-sm whitespace-nowrap text-muted-foreground">{versionWords}</span>
    )

  const bar = (
    <header className="flex shrink-0 items-center gap-3 border-b bg-card px-3 py-2 sm:px-4">
      {size === 'wide' ? (
        <Button variant="outline" render={<Link {...back} />}>
          <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
          {backWords}
        </Button>
      ) : (
        <Button variant={phone ? 'ghost' : 'outline'} size="icon" aria-label={backWords} render={<Link {...back} />}>
          <ArrowLeft aria-hidden="true" className="rtl:rotate-180" />
        </Button>
      )}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <h1 id={titleId} dir="auto" className={cn('truncate text-base font-semibold', !phone && 'min-w-28')}>
          {title}
        </h1>
        {phone ? null : versionsMenu}
      </div>
      {phone ? (
        <PageCounter at={at} />
      ) : (
        <div className="flex shrink-0 items-center gap-1.5">
          <Button
            variant={size === 'wide' ? 'outline' : 'ghost'}
            size={size === 'wide' ? 'default' : 'icon'}
            className="touch:px-3"
            {...(size === 'wide' ? {} : { 'aria-label': intl.formatMessage(rm.download) })}
            render={<a href={download} download />}
          >
            <Download aria-hidden="true" />
            {size === 'wide' ? intl.formatMessage(rm.download) : null}
          </Button>
          <BarButton
            icon={Info}
            label={intl.formatMessage(rm.about)}
            size="narrow"
            on={panel === 'info'}
            panelId={startId}
            onClick={() => {
              viewer.toggle('info')
            }}
          />
        </div>
      )}
    </header>
  )

  const toolsBar = phone ? null : (
    <ToolsBar
      start={
        <BarButton
          icon={Search}
          label={intl.formatMessage(bs.title)}
          size={size}
          on={panel === 'search'}
          panelId={startId}
          onClick={() => {
            viewer.toggle('search')
          }}
        />
      }
      middle={
        <>
          <ZoomButtons zoom={viewer.zoom} scale={scale} onZoom={viewer.setZoom} />
          <PageCounter at={at} />
        </>
      }
      end={
        <>
          <div ref={setToolSlot} className="contents" />
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-border" />
          <BarButton
            icon={MessageSquareText}
            label={intl.formatMessage(an.notes)}
            size={size}
            on={viewer.notes}
            panelId={notesId}
            onClick={() => {
              viewer.toggle('notes')
            }}
          />
        </>
      }
    />
  )

  // Phones: the bar at the bottom, and the sheets of Mark up, More and Versions.
  const phoneItem = (key: StartPanel | 'notes', icon: typeof Info, label: string): PhoneBarItem => ({
    key,
    icon,
    label,
    on: key === 'more' ? panel === 'more' || panel === 'versions' : viewer.isOpen(key),
    onClick: () => {
      if (key === 'more' && panel === 'versions') viewer.close('versions')
      else viewer.toggle(key)
    },
  })
  const phoneBar =
    phone && viewer.tool === 'read' ? (
      <PhoneBar
        label={intl.formatMessage(bv.bar)}
        panelId={viewer.notes ? notesId : startId}
        items={[
          phoneItem('search', Search, intl.formatMessage(bs.title)),
          ...(canMark ? [phoneItem('markup', PenLine, intl.formatMessage(an.markUp))] : []),
          phoneItem('notes', MessageSquareText, intl.formatMessage(an.notes)),
          phoneItem('more', Ellipsis, intl.formatMessage(bv.more)),
        ]}
      />
    ) : null
  const pickTool = (tool: 'highlight' | 'note' | 'draw') => () => {
    viewer.leavePanel()
    annotate.current?.setTool(tool)
  }
  const fromMore = (then: () => void) => () => {
    viewer.leavePanel()
    then()
  }

  const panelTitles: Partial<Record<StartPanel, string>> = {
    info: intl.formatMessage(rm.about),
    search: intl.formatMessage(bs.title),
    markup: intl.formatMessage(an.markUp),
    more: intl.formatMessage(bv.more),
    versions: intl.formatMessage(rm.versions),
  }
  const panelBody =
    panel === 'info' ? (
      <AboutDocument version={shown} words={versionWords} pages={at?.pages} />
    ) : panel === 'search' ? (
      <SearchPanel
        key={versionId}
        ask={(q) => find.current?.(q) ?? Promise.reject(new Error('The document is not open yet'))}
        label={intl.formatMessage(rm.searchLabel)}
        noneMore={intl.formatMessage(rm.searchMissed)}
        search={search}
        onSearch={(next) => {
          setSearch(next)
          setMarking(true)
        }}
        onChoose={(_, page) => {
          setMarking(true)
          jumpTo.current?.(page)
          if (size !== 'wide') {
            viewer.leavePanel()
            toPages()
          }
        }}
        onTrouble={onTrouble}
        input={viewer.searchInput}
        phone={size !== 'wide'}
        onHighlight={
          canMark
            ? (index) => {
                const hits = search.result?.hits ?? []
                const page = hits[index]?.page ?? 1
                if (!search.asked) return
                const nth = hits.slice(0, index).filter((h) => (h.page ?? 1) === page).length
                jumpTo.current?.(page)
                annotate.current?.highlightHit(page, search.asked, nth)
              }
            : undefined
        }
      />
    ) : panel === 'markup' ? (
      <div className="flex flex-col px-1">
        <SheetRow
          icon={Highlighter}
          label={intl.formatMessage(an.highlight)}
          hint={intl.formatMessage(an.sheetHighlight)}
          onClick={pickTool('highlight')}
        />
        <SheetRow
          icon={StickyNote}
          label={intl.formatMessage(an.note)}
          hint={intl.formatMessage(an.sheetNote)}
          onClick={pickTool('note')}
        />
        <SheetRow
          icon={PenLine}
          label={intl.formatMessage(an.draw)}
          hint={intl.formatMessage(an.sheetDraw)}
          onClick={pickTool('draw')}
        />
        <div className="pt-2">
          <PrivateLine>{intl.formatMessage(rm.private)}</PrivateLine>
        </div>
      </div>
    ) : panel === 'more' ? (
      <div className="flex flex-col px-1">
        {versions.length > 1 ? (
          <>
            <SheetRow
              icon={FileText}
              label={intl.formatMessage(bv.versionsRow)}
              hint={versionWords}
              more
              onClick={() => {
                viewer.open('versions')
              }}
            />
            <SheetRow
              icon={GitCompare}
              label={intl.formatMessage(rm.compare)}
              onClick={fromMore(() => {
                setComparing(true)
              })}
            />
          </>
        ) : null}
        <SheetRow
          icon={Download}
          label={intl.formatMessage(rm.download)}
          onClick={fromMore(() => {
            window.location.assign(download)
          })}
        />
        <SheetRow
          icon={Info}
          label={intl.formatMessage(rm.about)}
          onClick={() => {
            viewer.open('info')
          }}
        />
      </div>
    ) : panel === 'versions' ? (
      <div className="flex flex-col px-1">
        {versions.map((v) => (
          <SheetRow
            key={v.versionId}
            icon={v.versionId === doc.versionId ? FileText : History}
            label={intl.formatMessage(rmv.versionName, { number: v.number })}
            hint={uploaded(v)}
            current={v.versionId === versionId}
            onClick={fromMore(() => {
              openIt(v.versionId)
            })}
          />
        ))}
      </div>
    ) : null

  const side = panel ? (
    <PanelFrame
      key={panel}
      id={startId}
      title={panelTitles[panel] ?? ''}
      size={size}
      onClose={() => {
        viewer.close(panel)
        if (size !== 'wide') toPages()
      }}
    >
      {panelBody}
    </PanelFrame>
  ) : null

  return (
    <section aria-labelledby={titleId} className="flex h-full min-h-96 flex-col">
      {bar}
      {toolsBar}
      {current ? null : (
        <ViewerNotice
          phone={phone}
          tone="warn"
          icon={<History aria-hidden="true" className="mt-0.5 size-4 shrink-0" />}
          action={
            <Button
              variant="outline"
              className="shrink-0"
              onClick={() => {
                openIt(doc.versionId)
              }}
            >
              {intl.formatMessage(rm.openCurrent)}
            </Button>
          }
        >
          {intl.formatMessage(rmv.earlier, { number: shown.number, current: doc.number })}
        </ViewerNotice>
      )}
      {missing ? (
        <p role="status" className="shrink-0 border-b bg-muted/40 px-4 py-2 text-sm">
          {intl.formatMessage(rm.commentGone)}
        </p>
      ) : null}
      <div className="relative flex min-h-0 flex-1">
        {phone ? null : side}
        <div className="relative flex min-h-0 min-w-0 flex-1">
          <div
            ref={attach}
            role="region"
            aria-label={intl.formatMessage(dv.pages)}
            tabIndex={0}
            className="relative min-h-0 flex-1 overflow-auto bg-muted px-3 py-4 outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-6"
          >
            <Suspense fallback={<p role="status">{intl.formatMessage(wordsOf.memo.opening)}</p>}>
              <DocPages
                key={versionId}
                use="memo"
                open={() => openVersion(doc.fileId, versionId)}
                attempt={attempt}
                scroller={scroller}
                scale={scale}
                onFit={viewer.setFit}
                onAt={setAt}
                onOpened={() => {
                  setOpened(versionId)
                }}
                onTryAgain={() => {
                  setAt(undefined)
                  setOpened(undefined)
                  setAttempt((n) => n + 1)
                }}
                start={comment?.page}
                jumpTo={jumpTo}
                marks={marks}
                find={find}
                views={viewer.pageViews}
              />
            </Suspense>
            {signed && readable ? (
              <DocumentSignatures
                memoId={memo.id}
                signatures={signed}
                reference={reference}
                scale={scale}
                pages={viewer.pageViews}
              />
            ) : null}
          </div>
          <div ref={setOverlay} className="contents" />
        </div>
        {phone ? side : null}
        {viewer.notes ? (
          <PanelFrame
            id={notesId}
            title={intl.formatMessage(an.notes)}
            size={size}
            side="end"
            onClose={() => {
              viewer.close('notes')
              if (size !== 'wide') toPages()
            }}
          >
            <div ref={setNotesSlot} className="contents" />
          </PanelFrame>
        ) : null}
      </div>
      {phoneBar}
      <div ref={setStripSlot} className="contents" />
      <Suspense fallback={null}>
        <MemoMarks
          key={versionId}
          memoId={memo.id}
          versionId={versionId}
          comment={comment}
          size={size}
          pages={viewer.pageViews}
          page={at?.page ?? 1}
          toolSlot={readable ? toolSlot : null}
          stripSlot={stripSlot}
          overlay={overlay}
          panelSlot={viewer.notes ? notesSlot : null}
          goPage={goPage}
          onOpenVersion={openIt}
          onTrouble={onTrouble}
          api={annotate}
          onReady={setMarkingReady}
          onTool={viewer.setTool}
        />
      </Suspense>
      {comparing ? (
        <CompareVersions
          memoId={memo.id}
          fileId={doc.fileId}
          versions={doc.number}
          onClose={() => {
            setComparing(false)
          }}
        />
      ) : null}
    </section>
  )
}

/** About this document: which version, its file, and when it was uploaded. */
function AboutDocument({ version, words, pages }: { version: Version; words: string; pages: number | undefined }) {
  const intl = useIntl()
  const facts: [string, string | undefined][] = [
    [intl.formatMessage(rm.factVersion), words],
    [intl.formatMessage(rm.factFile), version.name],
    [intl.formatMessage(rm.factPages), pages === undefined ? undefined : intl.formatNumber(pages)],
    [intl.formatMessage(rm.factSize), fileSize(intl, version.sizeBytes)],
    [
      intl.formatMessage(rm.factUploaded),
      intl.formatDate(version.uploadedAt, { dateStyle: 'medium', timeStyle: 'short' }),
    ],
  ]
  return (
    <dl className="px-1">
      {facts.map(([term, value]) =>
        value === undefined ? null : (
          <div key={term} className="flex justify-between gap-3 border-t border-hover py-1.5 text-sm">
            <dt className="text-muted-foreground">{term}</dt>
            <dd dir="auto" className="min-w-0 text-end break-words">
              {value}
            </dd>
          </div>
        ),
      )}
    </dl>
  )
}
