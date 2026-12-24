import { useContext, useState } from 'react'
import { useIntl } from 'react-intl'
import { useQuery } from '@tanstack/react-query'
import { listBookAnnotationRecipientsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { Refusal } from '@/components/ui/form'
import { ToastContext } from '@/components/ui/toast-context'
import { itemAt } from '../book-tools'
import type { BookCopy } from '../book-viewer-panels'
import type { OutlineEntry } from '../DocOutline'
import { an, anv } from './annotate-messages'
import { ExportNotes } from './ExportNotes'
import { MarkPages, type MarkPagesProps } from './MarkPages'
import { NotesPanel, type NotesTab, type OpenableVersion } from './NotesPanel'
import { NotShareableDialog, ShareDialog } from './ShareDialog'
import { audienceWords, recipientsOf } from './shared-notes'
import { useAnnotations, type Audience, type Mark } from './use-annotations'

export interface AnnotateProps extends Pick<
  MarkPagesProps,
  | 'size'
  | 'pages'
  | 'page'
  | 'toolSlot'
  | 'stripSlot'
  | 'overlay'
  | 'panelSlot'
  | 'goPage'
  | 'api'
  | 'onReady'
  | 'onTool'
> {
  meetingId: string
  /** The meeting's name ("MCC 12/2026"), for the "My notes" page. */
  meeting: string
  copy: BookCopy
  /** The copy may be downloaded (Download with my notes). */
  mayDownload: boolean
  /** The book was opened at the Notes panel from its address (a share notice): Shared with me first, if any. */
  notesFromLink: boolean
  /** Under the bars: the download with notes' band. */
  bandSlot: HTMLElement | null
  outline: readonly OutlineEntry[]
  versions: readonly OpenableVersion[]
  onOpenVersion: (version: OpenableVersion) => void
  onTrouble: (status: number) => void
}

/**
 * The reader's marks in the board book viewer (Phase 5 E04 T5 and T6), a lazy chunk of its own: `MarkPages` on the
 * reader's own copy, with sharing a note, the Notes panel's tabs, and the download with notes. Only the reader's current
 * copy can be marked; an earlier one shows its marks and lists them.
 */
export default function Annotate({
  meetingId,
  meeting,
  copy,
  mayDownload,
  notesFromLink,
  bandSlot,
  outline,
  versions,
  onOpenVersion,
  onTrouble,
  ...pages
}: AnnotateProps) {
  const intl = useIntl()
  const toast = useContext(ToastContext)
  const phone = pages.size === 'phone'
  const notes = useAnnotations(meetingId, copy.copyId, copy.current, onTrouble)
  const { store } = notes
  const [cardShared, setCardShared] = useState(false)
  const [sharing, setSharing] = useState<string>()
  const [notShareable, setNotShareable] = useState(false)
  const [exportAsked, setExportAsked] = useState(false)
  // The Notes panel opened from a share notice starts at Shared with me, the first time it opens.
  const [linkTab, setLinkTab] = useState<'waiting' | 'open' | 'used'>(notesFromLink ? 'waiting' : 'used')
  if (linkTab === 'waiting' && notes.ready && pages.panelSlot) setLinkTab('open')
  if (linkTab === 'open' && !pages.panelSlot) setLinkTab('used')

  const recipientsQuery = useQuery({
    ...listBookAnnotationRecipientsOptions({ path: { meetingId } }),
    enabled: sharing !== undefined || cardShared,
    retry: false,
    refetchOnWindowFocus: false,
  })
  const recipients = recipientsOf(recipientsQuery.data, recipientsQuery.isError)
  const namesOf = (audience: Audience) =>
    audienceWords(
      audience,
      recipients,
      (items) => intl.formatList(items, { type: 'conjunction' }),
      intl.formatMessage(an.theSecretary),
    )
  const sharingMark = sharing ? store.get(sharing) : undefined
  const share = async (mark: Mark, audience: Audience): Promise<Refusal | undefined> => {
    const result = await store.share(mark.id, audience)
    if (result.status === 'APPLIED') {
      setSharing(undefined)
      const names = namesOf(audience)
      toast?.show(
        !names
          ? intl.formatMessage(an.stopped)
          : mark.shared
            ? intl.formatMessage(anv.shareChanged, { names })
            : intl.formatMessage(anv.shareDone, { names }),
      )
      return undefined
    }
    if (result.status === 'REJECTED' && result.code === 'NOT_SHAREABLE') {
      setSharing(undefined)
      setNotShareable(true)
      return undefined
    }
    if (result.status === 'REJECTED' && result.code === 'NOT_A_READER') {
      void recipientsQuery.refetch()
      return intl.formatMessage(an.notAReader)
    }
    return intl.formatMessage(an.shareUnsent)
  }
  /** A mark's place in words for the share dialog ("Highlight · page 14 · item 5"). */
  const whereOf = (mark: Mark) => {
    const kind = intl.formatMessage(an[`kind${mark.type}`])
    const item = itemAt(copy.items, mark.page)
    return item
      ? intl.formatMessage(anv.previewWhereItem, { kind, page: mark.page, number: item.number })
      : intl.formatMessage(anv.previewWhere, { kind, page: mark.page })
  }

  return (
    <>
      <MarkPages
        {...pages}
        docKey={copy.copyId}
        notes={notes}
        editable={copy.current}
        covered={sharing !== undefined || notShareable || exportAsked}
        sharing={{
          ask: (mark) => {
            if (itemAt(copy.items, mark.page)) setSharing(mark.id)
            else setNotShareable(true)
          },
          names: (mark) => (mark.shared ? namesOf(mark.audience) : undefined),
        }}
        onCard={(mark) => {
          setCardShared(Boolean(mark?.shared))
        }}
        onDownloadWithNotes={() => {
          setExportAsked(true)
        }}
        printHead={intl.formatMessage(anv.notesHead, { meeting, revision: copy.revision })}
        panel={(controls) => (
          <NotesPanel
            key={notes.ready ? 'ready' : 'reading'}
            marks={notes.marks}
            stateOf={(id) => store.stateOf(id)}
            shared={notes.shared}
            showShared={controls.showShared}
            current={copy.current}
            startTab={linkTab !== 'used' && notes.shared.length ? ('shared' satisfies NotesTab) : undefined}
            onChooseShared={controls.chooseShared}
            onShowShared={controls.onShowShared}
            elsewhere={notes.elsewhere}
            items={copy.items}
            outline={outline}
            versions={versions}
            ready={notes.ready}
            failed={notes.failed}
            phone={phone}
            onChoose={controls.choose}
            onOpenVersion={onOpenVersion}
            onTryAgain={notes.retry}
          />
        )}
      />
      {sharingMark ? (
        <ShareDialog
          mark={sharingMark}
          where={whereOf(sharingMark)}
          recipients={recipients}
          phone={phone}
          onShare={(audience) => share(sharingMark, audience)}
          onClose={() => {
            setSharing(undefined)
          }}
        />
      ) : null}
      {notShareable ? (
        <NotShareableDialog
          onClose={() => {
            setNotShareable(false)
          }}
        />
      ) : null}
      {copy.current && mayDownload ? (
        <ExportNotes
          meetingId={meetingId}
          copyId={copy.copyId}
          revision={copy.revision}
          notes={notes.marks.length}
          asked={exportAsked}
          bandSlot={bandSlot}
          phone={phone}
          onAsked={setExportAsked}
          onTrouble={onTrouble}
        />
      ) : null}
    </>
  )
}
