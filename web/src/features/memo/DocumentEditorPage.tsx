import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import { CircleAlert, Download } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMemoOptions } from '@/api/generated/@tanstack/react-query.gen'
import { getEditSession, openEditor } from '@/api/generated/sdk.gen'
import { BackLink } from '@/components/page/BackLink'
import { EditorBar, EditorFrame, EditorNote, EditorNoteButton, EditorStatus } from '@/components/page/EditorFrame'
import { useEditorNote } from '@/components/page/editor-note'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { loadEditorScript, titleEditorFrame, withoutInlineHandlers } from '@/lib/docs-api'
import { newIdempotencyKey } from '@/lib/idempotency'
import { documentLines, documentMessages as dm } from './document-messages'
import { referenceOf } from './memo-fields'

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

const titles = defineMessages<{ editing: { reference: string } }>({
  editing: { id: 'editor.editing', defaultMessage: 'Editing {reference}' },
})

const SAVE_WAIT_MS = 30_000
const POLL_MS = 1_500

const contentUrl = (fileId: string, versionId: string) => `/api/v1/files/${fileId}/versions/${versionId}/content`

type EditorState = 'loading' | 'ready' | 'failed' | 'saving' | 'notSaved'

/**
 * `/memos/$memoId/document` (design E02 §9, redesign E05 T9 and the `Document` board): the memo's document in the
 * browser editor, for whoever may edit it now. Reading it, and marking it, is `reader/MemoReader`.
 *
 * - The whole window (the `Document` board, 2026-12-12): one bar with "Back to the memo", "Editing {ref}" and
 *   the file with its version line; the editor fills the rest.
 * - Editing: the save status and "Done"; the note on saving under the bar until "Got it", then behind ⓘ. Leaving
 *   (Done or Back) closes the editor and waits for its save to land as the next version, so the memo page shows it.
 * - The editor failing to open: "Your document is safe", with Try again and Download.
 *
 * No co-editor avatars (X13, not now).
 */
export function DocumentEditorPage({ memoId }: { memoId: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const memo = useQuery(getMemoOptions({ path: { id: memoId } }))
  const [session, setSession] = useState<string>()
  const [state, setState] = useState<EditorState>('loading')
  // Whether the person's last changes are still on their way to the document server (`onDocumentStateChange`).
  const [pending, setPending] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const note = useEditorNote()
  const editor = useRef<{ destroyEditor: () => void } | undefined>(undefined)
  const frameHost = useRef<HTMLDivElement>(null)
  const frameTitle = intl.formatMessage(m.frame)
  const doc = memo.data?.document
  const fileId = doc?.fileId

  useEffect(() => {
    if (!fileId) return
    // An object, not a `let`: the cleanup flips it while the request is in flight.
    const run: { cancelled: boolean; untitle: () => void } = { cancelled: false, untitle: () => undefined }
    void (async () => {
      try {
        const opened = await openEditor({
          path: { fileId },
          headers: { 'Idempotency-Key': newIdempotencyKey() },
          body: { mode: 'EDIT', language: intl.locale.startsWith('ar') ? 'ar' : 'en' },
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
  }, [fileId, intl.locale, attempt, frameTitle])

  const back = () => navigate({ to: '/memos/$memoId', params: { memoId } })

  /** Closing the editor makes the document server send the save; wait for it before going back. */
  const leave = async () => {
    if (state === 'saving') return
    editor.current?.destroyEditor()
    editor.current = undefined
    if (!session || state === 'notSaved') {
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

  const download = contentUrl(fileId, doc.versionId)
  const line = intl.formatMessage(documentLines.editing, { name: doc.name, number: doc.number, next: doc.number + 1 })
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
            // Leaving the editor waits for its save.
            if (state === 'saving' || (state === 'ready' && session)) event.preventDefault()
            if (state === 'ready' && session) void leave()
          },
        }}
        titleId="editor-title"
        title={intl.formatMessage(titles.editing, {
          reference: referenceOf(intl, memo.data.reference),
        })}
        line={line}
      >
        {state !== 'failed' ? (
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
      {open && !note.hidden ? <EditorNote text={noteText} onHide={note.hide} /> : null}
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
      {state === 'loading' ? <LoadingState rows={3} /> : null}
      <div ref={frameHost} className="min-h-0 flex-1 overflow-hidden" hidden={state !== 'ready'}>
        <div id="memo-document-editor" />
      </div>
    </EditorFrame>
  )
}
