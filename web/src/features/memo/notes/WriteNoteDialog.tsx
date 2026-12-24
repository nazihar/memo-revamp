import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { Suspense, useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMemoNoteDraft, postMemoNote, saveMemoNoteDraft, shareMemo } from '@/api/generated/sdk.gen'
import type { NoteEntryView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { uploadsMessages } from '@/components/page/files-upload-messages'
import { FilesUpload } from '@/components/page/FilesUpload'
import { Button } from '@/components/ui/button'
import { all, atMost, formMessages, required, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { useSendComments } from '../decide/SendComments'
import { MAX_FILES, MAX_TEXT, plainText, type NoteDoc } from './note-doc'
import { NoteEditorFrame } from './NoteEditorFrame'
import { NoteEditor } from './note-editor-lazy'

const m = defineMessages({
  title: { id: 'memo.notes.dialog.title', defaultMessage: 'Write a note' },
  label: { id: 'memo.notes.dialog.label', defaultMessage: 'Note' },
  final: { id: 'memo.notes.dialog.final', defaultMessage: 'Notes cannot be edited. You can post a correction.' },
  addFile: { id: 'memo.notes.dialog.addFile', defaultMessage: 'Add files' },
  post: { id: 'memo.notes.dialog.post', defaultMessage: 'Post note' },
  cancel: { id: 'memo.notes.dialog.cancel', defaultMessage: 'Cancel' },
  shareAndMention: { id: 'memo.notes.dialog.shareAndMention', defaultMessage: 'Share and mention' },
})

/** The redesigned dialog's own words (E05 T16, the `MemoParts` board), in the memo page's catalogue part. */
const wm = defineMessages({
  correctFinal: {
    id: 'memoPage.notes.correct.final',
    defaultMessage: 'Notes cannot be edited. The correction appears under the original.',
  },
  yourNote: { id: 'memoPage.notes.correct.yours', defaultMessage: 'Your note' },
  correctHint: { id: 'memoPage.notes.correct.noteHint', defaultMessage: 'The original stays, marked “Corrected ↓”.' },
  reason: { id: 'memoPage.notes.correct.reason', defaultMessage: 'Reason' },
  reasonPlaceholder: { id: 'memoPage.notes.correct.reason.placeholder', defaultMessage: 'What was wrong…' },
  shareReason: { id: 'memoPage.notes.share.reason', defaultMessage: 'Reason for sharing' },
})

const mv = defineMessages<{
  correctTitle: { when: string }
  saved: { time: string }
  fileHint: { max: number }
  removeFile: { name: string }
  noAccess: { names: string }
  failed: { message: string }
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
})

interface Draft {
  body: NoteDoc
  version: number
  updatedAt: string
}

/** The form's values: the note as plain text (what the rules check; the note itself is `doc`) and the two reasons. */
export interface NoteValues {
  note: string
  /** A correction's: why the note was wrong. It ends the correction, so it is on the record. */
  reason: string
  /** Why the memo is shared with someone mentioned who cannot see it ("Share and mention"). */
  shareReason: string
}

const AUTOSAVE_MS = 3000
const FILE_MAX_BYTES = 50 * 1024 * 1024
const REASON_MAX = 500
/** The types memo attachments take (ADR-0046); the server checks the content. */
const NOTE_FILE_TYPES = '.pdf,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip,.docx,.xlsx,.pptx,.odt,.ods,.odp'
/** The note's and the reasons' rules: "Required." and the server's length (owner feedback 2026-12-19). */
const checkNote = all(required, atMost(MAX_TEXT))
const checkReason = all(required, atMost(REASON_MAX))

/**
 * Writing a note (flow C2) in the kit's `FormDialog` on its own form (E05 design §12): the editor as the Note field,
 * files on the note, a private draft saved every few seconds (it survives a closed browser and is removed when the note
 * is posted), and "Share and mention" when someone mentioned cannot see the memo. A correction (C3) starts from the
 * corrected text, shows the original, and asks for a reason.
 */
export default function WriteNoteDialog({
  memoId,
  documentVersion,
  corrects,
  onClose,
  onPosted,
}: {
  memoId: string
  /** The memo's current version, which its comments are on unless they say otherwise. */
  documentVersion: number | undefined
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
  const startDoc = corrects ? (corrects.body as unknown as NoteDoc) : undefined
  const form = useAppForm<NoteValues>({
    defaultValues: { note: startDoc ? plainText(startDoc) : '', reason: '', shareReason: '' },
  })
  const [doc, setDoc] = useState<NoteDoc | undefined>(startDoc)
  // Only the person's own changes are saved as the draft, not the note the dialog starts from.
  const [edited, setEdited] = useState(false)
  const [files, setFiles] = useState<{ fileId: string; name: string }[]>([])
  const uploading = useRef(false)
  const [chosen, setChosen] = useState<readonly string[]>([])
  const comments = useSendComments({
    memoId,
    documentVersion,
    enabled: corrects === undefined,
    chosen,
    onChosen: setChosen,
  })
  const [savedAt, setSavedAt] = useState<string | undefined>()
  const version = useRef<number | undefined>(undefined)
  const [blind, setBlind] = useState<{ ids: string[]; names: string[] } | undefined>()
  // The share reason is asked only while someone mentioned cannot see the memo; the rule reads it here, not from a
  // render that may be behind.
  const blindRef = useRef(blind)
  useEffect(() => {
    blindRef.current = blind
  }, [blind])

  // A saved draft is where the note starts: the field holds its text, so posting it unchanged works.
  useEffect(() => {
    if (!draft.data || version.current !== undefined) return
    version.current = draft.data.version
    setDoc(draft.data.body)
    form.setFieldValue('note', plainText(draft.data.body))
  }, [draft.data, form])

  // Saves the draft a few seconds after the last change.
  useEffect(() => {
    if (!doc || !edited || corrects) return
    const timer = setTimeout(() => {
      void saveMemoNoteDraft({
        path: { id: memoId },
        body: { body: doc as never },
        headers: version.current === undefined ? {} : { 'If-Match': `"${String(version.current)}"` },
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
  }, [doc, edited, memoId, corrects])

  // The page keeps a new note as the draft, so closing loses nothing: what the timer has not saved yet goes now.
  const close = () => {
    if (doc && edited && !corrects) {
      void saveMemoNoteDraft({
        path: { id: memoId },
        body: { body: doc as never },
        headers: version.current === undefined ? {} : { 'If-Match': `"${String(version.current)}"` },
      })
    }
    onClose()
  }

  const initial = corrects ? startDoc : (draft.data?.body ?? undefined)

  async function post(values: NoteValues): Promise<Refusal | undefined> {
    // The field's rules ("Required.", the length) have checked the note's text; [doc] is that note.
    if (!doc) return { fields: { note: intl.formatMessage(formMessages.required) } }
    const res = await postMemoNote({
      path: { id: memoId },
      body: {
        body: doc as never,
        correctsId: corrects?.id ?? null,
        attachmentIds: files.map((f) => f.fileId),
        ...(comments.ids.length ? { commentIds: comments.ids } : {}),
        // A correction says why in a field of its own, kept with it on the record.
        reason: corrects ? values.reason.trim() : null,
      },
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
  async function submit(values: NoteValues): Promise<Refusal | undefined> {
    if (uploading.current) return intl.formatMessage(uploadsMessages.wait)
    if (!blind) return post(values)
    for (const userId of blind.ids) {
      await shareMemo({ path: { id: memoId }, body: { userId, reason: values.shareReason.trim() } })
    }
    setBlind(undefined)
    return post(values)
  }

  const when = corrects ? intl.formatDate(corrects.createdAt, { dateStyle: 'medium', timeStyle: 'short' }) : ''
  const noteLabel = intl.formatMessage(m.label)
  return (
    <FormDialog<NoteValues>
      size="list"
      form={form}
      title={corrects ? intl.formatMessage(mv.correctTitle, { when }) : intl.formatMessage(m.title)}
      description={intl.formatMessage(corrects ? wm.correctFinal : m.final)}
      submitLabel={intl.formatMessage(blind ? m.shareAndMention : m.post)}
      cancelLabel={intl.formatMessage(m.cancel)}
      onSubmit={submit}
      asksBeforeClosing={corrects !== undefined}
      onClose={close}
    >
      {corrects ? (
        <blockquote className="rounded-md border bg-muted/40 px-3 py-2 text-sm">
          <span className="text-xs font-medium text-muted-foreground">{intl.formatMessage(wm.yourNote)}</span>
          <br />
          <span className="whitespace-pre-wrap">{corrects.text}</span>
        </blockquote>
      ) : null}
      <form.AppField name="note" validators={{ onDynamic: checkNote }}>
        {(field) => (
          <field.CustomField
            label={noteLabel}
            required
            hint={corrects ? intl.formatMessage(wm.correctHint) : undefined}
          >
            {(p) =>
              draft.isPending && !corrects ? (
                <NoteEditorFrame />
              ) : (
                <Suspense fallback={<NoteEditorFrame />}>
                  <NoteEditor
                    initial={initial}
                    label={noteLabel}
                    control={{
                      describedBy: p['aria-describedby'],
                      invalid: p['aria-invalid'],
                      required: p['aria-required'],
                    }}
                    onChange={(next) => {
                      setDoc(next)
                      setEdited(true)
                      field.handleChange(plainText(next))
                      // A changed note may no longer mention them: post it again to find out.
                      setBlind(undefined)
                    }}
                    autoFocus
                  />
                </Suspense>
              )
            }
          </field.CustomField>
        )}
      </form.AppField>
      {corrects ? (
        <form.AppField name="reason" validators={{ onDynamic: checkReason }}>
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(wm.reason)}
              required
              rows={3}
              placeholder={intl.formatMessage(wm.reasonPlaceholder)}
            />
          )}
        </form.AppField>
      ) : null}
      {comments.part}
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
                  setFiles((now) => now.filter((x) => x.fileId !== f.fileId))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {files.length < MAX_FILES ? (
        <FilesUpload
          label={intl.formatMessage(m.addFile)}
          hint={intl.formatMessage(mv.fileHint, { max: MAX_FILES })}
          purpose="memo.note.attachment"
          accept={NOTE_FILE_TYPES}
          owner={memoId}
          maxBytes={FILE_MAX_BYTES}
          room={MAX_FILES - files.length}
          onUploaded={(u) => {
            setFiles((now) => [...now, { fileId: u.fileId, name: u.name ?? '' }])
            return undefined
          }}
          onBusy={(busy) => {
            uploading.current = busy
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
          <form.AppField
            name="shareReason"
            validators={{ onDynamic: (field) => (blindRef.current ? checkReason(field) : undefined) }}
          >
            {(field) => <field.TextField label={intl.formatMessage(wm.shareReason)} required />}
          </form.AppField>
        </div>
      ) : null}
    </FormDialog>
  )
}
