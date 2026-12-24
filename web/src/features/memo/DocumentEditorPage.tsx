import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CircleAlert, Download, GitCompare } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import {
  getFileOptions,
  getFileVersionRenditionsOptions,
  getMemoOptions,
} from '@/api/generated/@tanstack/react-query.gen'
import type { FileVersionView } from '@/api/generated/types.gen'
import { getEditSession, openEditor } from '@/api/generated/sdk.gen'
import { BackLink } from '@/components/page/BackLink'
import { EditorBar, EditorFrame, EditorNote, EditorNoteButton, EditorStatus } from '@/components/page/EditorFrame'
import { useEditorNote } from '@/components/page/editor-note'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { loadEditorScript, titleEditorFrame, withoutInlineHandlers } from '@/lib/docs-api'
import { newIdempotencyKey } from '@/lib/idempotency'
import { CompareVersions } from './CompareVersions'
import { documentLines, documentMessages as dm } from './document-messages'
import { referenceOf } from './memo-fields'
import { useSignatures } from './signatures/use-signatures'

const PdfViewer = lazy(() => import('./PdfViewer'))
const SignedDocument = lazy(() => import('./signatures/SignedDocument'))

const m = defineMessages({
  back: { id: 'editor.back', defaultMessage: 'Back to the memo' },
  saving: { id: 'editor.saving', defaultMessage: 'Saving your changes as a new version…' },
  notSaved: {
    id: 'editor.notSaved',
    defaultMessage:
      'Your changes could not be saved: the memo can no longer be changed, or a newer version was uploaded.',
  },
  failed: { id: 'editor.failed', defaultMessage: 'The editor could not be opened.' },
  frame: { id: 'editor.frame', defaultMessage: 'Document editor' },
})

const titles = defineMessages<{ editing: { reference: string }; viewing: { reference: string } }>({
  editing: { id: 'editor.editing', defaultMessage: 'Editing {reference}' },
  viewing: { id: 'editor.viewing', defaultMessage: 'Reading {reference}' },
})

const SAVE_WAIT_MS = 30_000
const POLL_MS = 1_500

const contentUrl = (fileId: string, versionId: string) => `/api/v1/files/${fileId}/versions/${versionId}/content`

type EditorState = 'loading' | 'ready' | 'failed' | 'saving' | 'notSaved'

/**
 * `/memos/$memoId/document` (design E02 §9, redesign E05 T9 and the `Document` board): the memo's document in the
 * browser editor, editable by the initiator while they hold the memo, read-only for everyone else who sees it.
 *
 * - The whole window (the `Document` board, 2026-12-12): one bar with "Back to the memo", "Editing {ref}" or
 *   "Reading {ref}" and the file with its version line; the editor fills the rest.
 * - Editing: the save status and "Done"; the note on saving under the bar until "Got it", then behind ⓘ. Leaving
 *   (Done or Back) closes the editor and waits for its save to land as the next version, so the memo page shows it.
 * - Reading: the Version list (an earlier version shows as its PDF rendition), Compare versions and Download.
 * - The editor failing to open: "Your document is safe", with Try again and Download.
 *
 * - A memo with its approvers, or approved, is read with its signatures on its pages (ADR-0084).
 *
 * No co-editor avatars (X13, not now).
 */
export function DocumentEditorPage({ memoId, mode }: { memoId: string; mode: 'edit' | 'view' }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const [session, setSession] = useState<string>()
  const [state, setState] = useState<EditorState>('loading')
  // Whether the person's last changes are still on their way to the document server (`onDocumentStateChange`).
  const [pending, setPending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  // The version being read, by its id; none for the current one, which the editor shows.
  const [chosen, setChosen] = useState<string>()
  const [comparing, setComparing] = useState(false)
  const note = useEditorNote()
  const editor = useRef<{ destroyEditor: () => void } | undefined>(undefined)
  const frameHost = useRef<HTMLDivElement>(null)
  const frameTitle = intl.formatMessage(m.frame)
  const doc = memo.data?.document
  const fileId = doc?.fileId
  const reading = mode === 'view'
  // Read with its signatures (ADR-0084): the pages of its PDF, because the editor shows the document alone.
  const signatures = useSignatures(memo.data, reading)
  const signed =
    signatures.data?.ready && signatures.data.signatures.some((s) => s.state !== 'PLANNED')
      ? signatures.data
      : undefined
  const edited = !reading || (!signatures.isPending && !signed)
  const file = useQuery({ ...getFileOptions({ path: { fileId: fileId ?? '' } }), enabled: reading && !!fileId })

  useEffect(() => {
    if (!fileId || !edited) return
    // An object, not a `let`: the cleanup flips it while the request is in flight.
    const run: { cancelled: boolean; untitle: () => void } = { cancelled: false, untitle: () => undefined }
    void (async () => {
      try {
        const opened = await openEditor({
          path: { fileId },
          headers: { 'Idempotency-Key': newIdempotencyKey() },
          body: { mode: mode === 'edit' ? 'EDIT' : 'VIEW', language: intl.locale.startsWith('ar') ? 'ar' : 'en' },
          throwOnError: true,
        })
        await loadEditorScript(opened.data.scriptUrl)
        if (run.cancelled || !window.DocsAPI) return
        const api = window.DocsAPI
        const config = {
          ...opened.data.config,
          // The page's own: the signed token covers the document and the editor's settings, not the events.
          events: {
            onDocumentStateChange: (event: { data?: boolean }) => {
              if (!run.cancelled) setPending(event.data === true)
            },
          },
        }
        editor.current = withoutInlineHandlers(() => new api.DocEditor('memo-document-editor', config))
        run.untitle = titleEditorFrame(frameHost.current, frameTitle)
        setSession(opened.data.sessionId)
        setState('ready')
      } catch {
        if (!run.cancelled) setState('failed')
      }
    })()
    return () => {
      run.cancelled = true
      run.untitle()
      editor.current?.destroyEditor()
      editor.current = undefined
    }
  }, [fileId, mode, intl.locale, attempt, frameTitle, edited])

  const back = () => navigate({ to: '/memos/$memoId', params: { memoId } })

  /** Closing the editor makes the document server send the save; wait for it before going back. */
  const leave = async () => {
    if (state === 'saving') return
    editor.current?.destroyEditor()
    editor.current = undefined
    if (reading || !session || state === 'notSaved') {
      await back()
      return
    }
    setState('saving')
    const deadline = Date.now() + SAVE_WAIT_MS
    while (Date.now() < deadline) {
      const current = await getEditSession({ path: { id: session } }).catch(() => undefined)
      const result = current?.data?.state
      if (result === 'SAVED' || result === 'CLOSED') break
      if (result === 'FAILED') {
        setState('notSaved')
        return
      }
      await new Promise((resolve) => setTimeout(resolve, POLL_MS))
    }
    await back()
  }

  const backTo = `/memos/${memoId}`
  if (memo.isPending || memo.isError || !doc || !fileId) {
    // Nothing to edit yet: the way back, then the page's state (the full window has no other way out).
    return (
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <BackLink to={backTo} className="mb-0 self-start">
          {intl.formatMessage(m.back)}
        </BackLink>
        {memo.isPending ? <LoadingState /> : <ErrorState error={memo.error} onRetry={() => void memo.refetch()} />}
      </div>
    )
  }

  const versions: FileVersionView[] = file.data?.versions ?? []
  const older = versions.find((v) => v.versionId === chosen && v.versionId !== doc.versionId)
  const download = contentUrl(fileId, older?.versionId ?? doc.versionId)
  const options = versions.map((v) => ({
    value: v.versionId,
    label: intl.formatMessage(v.versionId === doc.versionId ? documentLines.current : documentLines.option, {
      number: v.number,
      date: intl.formatDate(v.uploadedAt, { day: 'numeric', month: 'short' }),
    }),
  }))
  const line = reading
    ? intl.formatMessage(documentLines.reading, {
        name: older?.name ?? doc.name,
        number: older?.number ?? doc.number,
        count: file.data?.versionCount ?? doc.number,
      })
    : intl.formatMessage(documentLines.editing, { name: doc.name, number: doc.number, next: doc.number + 1 })
  const working = state === 'saving' || pending
  const noteText = intl.formatMessage(documentLines.note, { next: doc.number + 1 })
  const open = state === 'loading' || state === 'ready' || state === 'saving'

  return (
    <EditorFrame labelledBy="editor-title">
      <EditorBar
        back={{
          to: backTo,
          label: intl.formatMessage(m.back),
          onClick: (event) => {
            // Reading has nothing to wait for; leaving the editor waits for its save.
            if (reading) return
            if (state === 'saving' || (state === 'ready' && session)) event.preventDefault()
            if (state === 'ready' && session) void leave()
          },
        }}
        titleId="editor-title"
        title={intl.formatMessage(reading ? titles.viewing : titles.editing, {
          reference: referenceOf(intl, memo.data.reference),
        })}
        line={line}
      >
        {reading ? (
          <>
            {versions.length > 1 ? (
              <Field label={intl.formatMessage(dm.version)} className="flex-row items-center gap-2">
                {(p) => (
                  <ComboboxSelect
                    {...p}
                    className="w-48"
                    value={older?.versionId ?? doc.versionId}
                    onValueChange={(next) => {
                      setChosen(next && next !== doc.versionId ? next : undefined)
                    }}
                    options={options}
                    searchLabel={intl.formatMessage(dm.searchVersions)}
                    emptyText={intl.formatMessage(dm.noVersions)}
                  />
                )}
              </Field>
            ) : null}
            {doc.number > 1 ? (
              <Button
                variant="outline"
                onClick={() => {
                  setComparing(true)
                }}
              >
                <GitCompare aria-hidden="true" />
                {intl.formatMessage(dm.compare)}
              </Button>
            ) : null}
            <Button
              variant="outline"
              size="icon"
              aria-label={intl.formatMessage(dm.download)}
              render={<a href={download} download />}
            >
              <Download aria-hidden="true" />
            </Button>
          </>
        ) : state !== 'failed' ? (
          <>
            {state === 'ready' || state === 'saving' ? (
              <EditorStatus working={working}>
                {intl.formatMessage(state === 'saving' ? m.saving : pending ? dm.pending : dm.saved)}
              </EditorStatus>
            ) : null}
            {open && note.hidden ? <EditorNoteButton text={noteText} /> : null}
            <Button onClick={() => void leave()} disabled={state === 'saving'}>
              {intl.formatMessage(dm.done)}
            </Button>
          </>
        ) : null}
      </EditorBar>
      {!reading && open && !note.hidden ? <EditorNote text={noteText} onHide={note.hide} /> : null}
      {reading ? (
        <p className="border-b px-4 py-2 text-xs text-muted-foreground sm:hidden">
          {intl.formatMessage(dm.phoneReadOnly)}
        </p>
      ) : null}
      {state === 'notSaved' ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>
            <p>
              {intl.formatMessage(m.notSaved)}
              <Link to="/memos/$memoId" params={{ memoId }} className="ms-1 underline">
                {intl.formatMessage(m.back)}
              </Link>
            </p>
          </AlertDescription>
        </Alert>
      ) : null}
      {state === 'failed' ? (
        <div role="alert" className="flex flex-1 flex-col items-center justify-center gap-2.5 px-6 py-12 text-center">
          <p className="text-base font-medium">{intl.formatMessage(m.failed)}</p>
          <p className="max-w-105 text-sm text-muted-foreground">{intl.formatMessage(dm.failedHint)}</p>
          <div className="mt-1 flex flex-wrap justify-center gap-2">
            <Button
              onClick={() => {
                setState('loading')
                setAttempt((n) => n + 1)
              }}
            >
              {intl.formatMessage(dm.tryAgain)}
            </Button>
            <Button variant="outline" render={<a href={download} download />}>
              <Download aria-hidden="true" />
              {intl.formatMessage(dm.download)}
            </Button>
          </div>
        </div>
      ) : null}
      {older ? <OlderVersion fileId={fileId} version={older} /> : null}
      {signed && !older ? (
        <Suspense fallback={<LoadingState rows={3} />}>
          <SignedDocument
            memoId={memoId}
            document={doc}
            signatures={signed}
            reference={referenceOf(intl, memo.data.reference)}
          />
        </Suspense>
      ) : null}
      {state === 'loading' && !signed && !older ? <LoadingState rows={3} /> : null}
      <div ref={frameHost} className="min-h-0 flex-1 overflow-hidden" hidden={state !== 'ready' || !!older || !!signed}>
        <div id="memo-document-editor" />
      </div>
      {comparing ? (
        <CompareVersions
          memoId={memoId}
          fileId={fileId}
          versions={doc.number}
          onClose={() => {
            setComparing(false)
          }}
        />
      ) : null}
    </EditorFrame>
  )
}

/** An earlier version, read from its PDF rendition (ADR-0045): the editor opens only the current one. */
function OlderVersion({ fileId, version }: { fileId: string; version: FileVersionView }) {
  const intl = useIntl()
  const renditions = useQuery(getFileVersionRenditionsOptions({ path: { fileId, versionId: version.versionId } }))
  const kind = renditions.data?.preview
  if (renditions.isPending) return <LoadingState rows={3} />
  if (kind === 'PDF') {
    return (
      <div className="min-h-0 flex-1 overflow-auto rounded-md border p-3">
        <Suspense fallback={<LoadingState rows={3} />}>
          <PdfViewer
            url={`/api/v1/files/${fileId}/versions/${version.versionId}/renditions/pdf`}
            title={version.name}
          />
        </Suspense>
      </div>
    )
  }
  return (
    <p role="status" className="rounded-md border px-4 py-6 text-center text-sm text-muted-foreground">
      {intl.formatMessage(kind === 'PENDING' ? dm.olderPending : dm.olderNone)}
    </p>
  )
}
