import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMemoNoteDraft, postMemoNote, saveMemoNoteDraft, shareMemo } from '@/api/generated/sdk.gen'
import type { NoteEntryView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Button } from '@/components/ui/button'
import { formMessages, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/form-controls'
import { MAX_FILES, MAX_TEXT, plainText, type NoteDoc } from './note-doc'

const NoteEditor = lazy(() => import('./NoteEditor'))

const m = defineMessages({
  title: { id: 'memo.notes.dialog.title', defaultMessage: 'Write a note' },
  label: { id: 'memo.notes.dialog.label', defaultMessage: 'Note' },
  final: { id: 'memo.notes.dialog.final', defaultMessage: 'Notes cannot be edited. You can post a correction.' },
  addFile: { id: 'memo.notes.dialog.addFile', defaultMessage: 'Add a file' },
  post: { id: 'memo.notes.dialog.post', defaultMessage: 'Post note' },
  cancel: { id: 'memo.notes.dialog.cancel', defaultMessage: 'Cancel' },
  reason: { id: 'memo.notes.dialog.reason', defaultMessage: 'Reason' },
  shareAndMention: { id: 'memo.notes.dialog.shareAndMention', defaultMessage: 'Share and mention' },
  empty: { id: 'memo.notes.dialog.empty', defaultMessage: 'Write the note first.' },
})

const mv = defineMessages<{
  correctTitle: { when: string }
  saved: { time: string }
  fileHint: { max: number }
  removeFile: { name: string }
  noAccess: { names: string }
  failed: { message: string }
  tooLong: { max: number }
}>({
  correctTitle: { id: 'memo.notes.dialog.correct', defaultMessage: 'Correction of your note of {when}' },
  saved: { id: 'memo.notes.dialog.saved', defaultMessage: 'Draft saved {time} · only you can see it' },
  fileHint: { id: 'memo.notes.dialog.fileHint', defaultMessage: 'Up to {max, number} files, as for attachments.' },
  removeFile: { id: 'memo.notes.dialog.removeFile', defaultMessage: 'Remove {name}' },
  noAccess: {
    id: 'memo.notes.dialog.noAccess',
    defaultMessage: '{names} cannot see this memo. Share it with them?',
  },
  failed: { id: 'memo.notes.dialog.failed', defaultMessage: 'The note could not be posted: {message}' },
  tooLong: { id: 'memo.notes.dialog.tooLong', defaultMessage: 'The note is longer than {max, number} characters.' },
})

interface Draft {
  body: NoteDoc
  version: number
  updatedAt: string
}

const AUTOSAVE_MS = 3000
const FILE_MAX_BYTES = 50 * 1024 * 1024
/** The types memo attachments take (ADR-0046); the server checks the content. */
const NOTE_FILE_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp'

/**
 * Writing a note (flow C2): the editor, files on the note, a private draft saved every few seconds (it survives a closed
 * browser and is removed when the note is posted), and "share and mention" when someone mentioned cannot see the memo.
 * A correction (C3) starts from the corrected text.
 */
export default function WriteNoteDialog({
  memoId,
  corrects,
  onClose,
  onPosted,
}: {
  memoId: string
  corrects?: NoteEntryView
  onClose: () => void
  onPosted: () => void
}) {
  const intl = useIntl()
  const draft = useQuery({
    queryKey: ['memo-note-draft', memoId],
    queryFn: async (): Promise<Draft | null> => {
      const res = await getMemoNoteDraft({ path: { id: memoId } })
      return res.response?.status === 200 && res.data ? (res.data as unknown as Draft) : null
    },
    enabled: corrects === undefined,
    staleTime: Infinity,
  })
  const [doc, setDoc] = useState<NoteDoc | undefined>()
  const [files, setFiles] = useState<{ fileId: string; name: string }[]>([])
  const [savedAt, setSavedAt] = useState<string | undefined>()
  const version = useRef<number | undefined>(undefined)
  const [blind, setBlind] = useState<{ ids: string[]; names: string[] } | undefined>()
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | undefined>()

  useEffect(() => {
    if (draft.data && version.current === undefined) version.current = draft.data.version
  }, [draft.data])

  // Saves the draft a few seconds after the last change.
  useEffect(() => {
    if (!doc || corrects) return
    const timer = setTimeout(() => {
      void saveMemoNoteDraft({
        path: { id: memoId },
        body: { body: doc as never },
        headers: version.current === undefined ? {} : { 'If-Match': `"${version.current}"` },
      }).then((res) => {
        const saved = res.data as unknown as Draft | undefined
        if (saved) {
          version.current = saved.version
          setSavedAt(saved.updatedAt)
        }
      })
    }, AUTOSAVE_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [doc, memoId, corrects])

  const text = doc ? plainText(doc) : ''
  const initial = corrects ? (corrects.body as unknown as NoteDoc) : (draft.data?.body ?? undefined)

  // The kit's FormDialog (redesign E02 T6a), with the note in this dialog's own state (the editor is not a form field):
  // its button is never disabled for a mistake, and a refusal is the "Not done" alert above the buttons.
  async function post(): Promise<Refusal | undefined> {
    if (!doc || text.length === 0) return intl.formatMessage(m.empty)
    if (text.length > MAX_TEXT) return intl.formatMessage(mv.tooLong, { max: MAX_TEXT })
    const res = await postMemoNote({
      path: { id: memoId },
      body: { body: doc as never, correctsId: corrects?.id ?? null, attachmentIds: files.map((f) => f.fileId) },
    })
    if (res.response?.ok) {
      onPosted()
      return undefined
    }
    const problem = isProblem(res.error) ? res.error : undefined
    const noAccess = (problem?.errors ?? []).filter((e) => e.code === 'MENTION_NO_ACCESS')
    if (noAccess.length > 0) {
      setBlind({
        ids: noAccess.map((e) => e.field.replace('mentions.', '')),
        names: noAccess.map((e) => e.message.replace(/ cannot see this memo.$/, '')),
      })
      return {}
    }
    return intl.formatMessage(mv.failed, {
      message: problem?.detail ?? problem?.title ?? String(res.response?.status ?? ''),
    })
  }

  /** While someone mentioned cannot see the memo, the dialog's action is "Share and mention" (flow C2). */
  async function shareAndMention(): Promise<Refusal | undefined> {
    if (!blind) return post()
    if (reason.trim().length === 0) {
      setReasonError(intl.formatMessage(formMessages.required))
      return {}
    }
    setReasonError(undefined)
    for (const userId of blind.ids) {
      await shareMemo({ path: { id: memoId }, body: { userId, reason: reason.trim() } })
    }
    setBlind(undefined)
    return post()
  }

  const when = corrects ? intl.formatDate(corrects.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) : ''
  return (
    <FormDialog
      size="list"
      title={corrects ? intl.formatMessage(mv.correctTitle, { when }) : intl.formatMessage(m.title)}
      description={intl.formatMessage(m.final)}
      submitLabel={intl.formatMessage(blind ? m.shareAndMention : m.post)}
      cancelLabel={intl.formatMessage(m.cancel)}
      onSubmit={shareAndMention}
      onClose={onClose}
    >
      <div className="flex flex-col gap-3">
        {draft.isPending && !corrects ? null : (
          <Suspense fallback={null}>
            <NoteEditor
              initial={initial}
              label={intl.formatMessage(m.label)}
              onChange={(next) => {
                setDoc(next)
                // A changed note may no longer mention them: post it again to find out.
                setBlind(undefined)
              }}
              autoFocus
            />
          </Suspense>
        )}
        {files.length > 0 ? (
          <ul className="flex flex-wrap gap-2 text-sm">
            {files.map((f) => (
              <li key={f.fileId} className="flex items-center gap-1 rounded border px-2 py-0.5">
                {f.name}
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={intl.formatMessage(mv.removeFile, { name: f.name })}
                  onClick={() => {
                    setFiles(files.filter((x) => x.fileId !== f.fileId))
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {files.length < MAX_FILES ? (
          <FileUpload
            label={intl.formatMessage(m.addFile)}
            hint={intl.formatMessage(mv.fileHint, { max: MAX_FILES })}
            purpose="memo.note.attachment"
            accept={NOTE_FILE_TYPES}
            owner={memoId}
            maxBytes={FILE_MAX_BYTES}
            onUploaded={(u) => {
              setFiles([...files, { fileId: u.fileId, name: (u as { name?: string }).name ?? '' }])
            }}
          />
        ) : null}
        {(savedAt ?? draft.data?.updatedAt) && !corrects ? (
          <p className="text-xs text-muted-foreground">
            {intl.formatMessage(mv.saved, {
              time: intl.formatTime(savedAt ?? draft.data?.updatedAt, { timeStyle: 'short' }),
            })}
          </p>
        ) : null}
        {blind ? (
          <div className="flex flex-col gap-2 rounded-md border p-3" role="alert">
            <p className="text-sm">{intl.formatMessage(mv.noAccess, { names: intl.formatList(blind.names) })}</p>
            <Field label={intl.formatMessage(m.reason)} required error={reasonError}>
              {(props) => (
                <Input
                  {...props}
                  value={reason}
                  maxLength={500}
                  onChange={(e) => {
                    setReason(e.target.value)
                    setReasonError(undefined)
                  }}
                />
              )}
            </Field>
          </div>
        ) : null}
      </div>
    </FormDialog>
  )
}
