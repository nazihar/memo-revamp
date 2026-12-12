import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import { CircleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { useIntl } from 'react-intl'
import { getMeetingOptions } from '@/api/generated/@tanstack/react-query.gen'
import { getEditSession, openEditor } from '@/api/generated/sdk.gen'
import { BackLink } from '@/components/page/BackLink'
import { EditorBar, EditorFrame, EditorNote, EditorNoteButton, EditorStatus } from '@/components/page/EditorFrame'
import { useEditorNote } from '@/components/page/editor-note'
import { ErrorState, LoadingState } from '@/components/page/States'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { loadEditorScript, titleEditorFrame, withoutInlineHandlers } from '@/lib/docs-api'
import { newIdempotencyKey } from '@/lib/idempotency'
import { refreshMinutes, useMinutes } from './data'
import { mn, mnv } from './messages'
import { meetingWords } from './words'

const SAVE_WAIT_MS = 30_000
const POLL_MS = 1_500

/**
 * `/meetings/$meetingId/minutes/edit` (flow AD2): the draft minutes in the browser editor (ONLYOFFICE through docedit's
 * edit sessions, ADR-0047) in the whole window (the `MinutesEdit` boards, 2026-12-12): one bar with "Back to the
 * minutes", the title, the save status and Done, the note on saving until "Got it", and the editor in the rest, on
 * phones too. Each item is a framed block that cannot be deleted. The secretaries edit (several share one room); the
 * chair reviewing it opens it in review mode, the server making every change a tracked suggestion. Leaving (Done or
 * Back) waits for the save to land, then the minutes page checks the new version's blocks.
 */
export function MinutesEditorPage({ meetingId }: { meetingId: string }) {
  const intl = useIntl()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const minutes = useMinutes(meetingId)
  const meeting = useQuery({ ...getMeetingOptions({ path: { meetingId } }), retry: false })
  const [session, setSession] = useState<string>()
  const [state, setState] = useState<'loading' | 'ready' | 'failed' | 'saving' | 'notSaved'>('loading')
  // Whether the person's last changes are still on their way to the document server (`onDocumentStateChange`).
  const [pending, setPending] = useState(false)
  const note = useEditorNote()
  const editor = useRef<{ destroyEditor: () => void } | undefined>(undefined)
  const frameHost = useRef<HTMLDivElement>(null)
  const frameTitle = intl.formatMessage(mn.editorFrame)
  const page = minutes.data
  // The file is taken once: the page reading itself again (a version being checked) must not close the editor.
  const [fileId, setFileId] = useState<string>()
  if (!fileId && page?.mayEdit && page.editFileId) setFileId(page.editFileId)
  const reviewing = page?.viewerAccess === 'REVIEWER'

  useEffect(() => {
    if (!fileId) return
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
        editor.current = withoutInlineHandlers(() => new api.DocEditor('minutes-editor', config))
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
  }, [fileId, intl.locale, frameTitle])

  /** Closing the editor makes the document server send the save; wait for it before going back. */
  const leave = async () => {
    editor.current?.destroyEditor()
    editor.current = undefined
    if (session) {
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
    }
    await refreshMinutes(queryClient)
    await navigate({ to: '/meetings/$meetingId/minutes', params: { meetingId } })
  }

  // Leaving an open editor waits for its save; with nothing open (or the save refused) Back simply goes back.
  const backTo = `/meetings/${meetingId}/minutes`
  const backLabel = intl.formatMessage(mn.backToMinutes)
  const onBack = (event: MouseEvent<HTMLAnchorElement>) => {
    if (state === 'saving' || (state === 'ready' && session)) event.preventDefault()
    if (state === 'ready' && session) void leave()
  }
  if (minutes.isPending || minutes.isError) {
    return (
      <div className="flex flex-col gap-3 p-4 sm:p-6">
        <BackLink to={backTo} className="mb-0 self-start" onClick={onBack}>
          {backLabel}
        </BackLink>
        {minutes.isPending ? (
          <LoadingState />
        ) : (
          <ErrorState error={minutes.error} onRetry={() => void minutes.refetch()} />
        )}
      </div>
    )
  }
  const name = meetingWords(intl, meeting.data)
  const noteText = intl.formatMessage(reviewing ? mn.editorNoteChair : mn.editorNoteSecretary)
  const open = !!fileId && (state === 'loading' || state === 'ready' || state === 'saving')
  return (
    <EditorFrame labelledBy="minutes-editor-title">
      <EditorBar
        back={{ to: backTo, label: backLabel, onClick: onBack }}
        titleId="minutes-editor-title"
        title={intl.formatMessage(reviewing ? mnv.reviewing : mnv.editing, { meeting: name })}
      >
        {state === 'ready' || state === 'saving' ? (
          <EditorStatus working={state === 'saving' || pending}>
            {intl.formatMessage(state === 'saving' ? mn.editorSaving : pending ? mn.editorPending : mn.editorSaved)}
          </EditorStatus>
        ) : null}
        {open && note.hidden ? <EditorNoteButton text={noteText} /> : null}
        {state === 'ready' || state === 'saving' ? (
          <Button onClick={() => void leave()} disabled={state === 'saving'}>
            {intl.formatMessage(mn.editorDone)}
          </Button>
        ) : null}
      </EditorBar>
      {open && !note.hidden ? <EditorNote text={noteText} onHide={note.hide} /> : null}
      {state === 'notSaved' ? (
        <Alert variant="destructive" className="rounded-none border-x-0 border-t-0">
          <CircleAlert aria-hidden="true" />
          <AlertDescription>{intl.formatMessage(mn.editorNotSaved)}</AlertDescription>
        </Alert>
      ) : null}
      {!fileId ? <ErrorState title={intl.formatMessage(mn.editorUnavailable)} /> : null}
      {fileId && state === 'failed' ? <ErrorState title={intl.formatMessage(mn.editorFailed)} /> : null}
      {fileId && state === 'loading' ? <LoadingState rows={3} /> : null}
      <div ref={frameHost} className="min-h-0 flex-1 overflow-hidden" hidden={state !== 'ready'}>
        <div id="minutes-editor" />
      </div>
    </EditorFrame>
  )
}
