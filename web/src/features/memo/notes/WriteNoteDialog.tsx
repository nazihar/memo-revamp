import { useQuery } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { getMemoNoteDraft, postMemoNote, saveMemoNoteDraft, shareMemo } from '@/api/generated/sdk.gen'
import type { NoteEntryView } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { FileUpload } from '@/components/page/FileUpload'
import { Button } from '@/components/ui/button'
import { formMessages, useAppForm, type Refusal } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { MAX_FILES, MAX_TEXT, plainText, type NoteDoc } from './note-doc'
import { NoteEditorFrame } from './NoteEditorFrame'

const NoteEditor = lazy(() => import('./NoteEditor'))

const m = defineMessages({
  title: { id: 'memo.notes.dialog.title', defaultMessage: 'Write a note' },
  label: { id: 'memo.notes.dialog.label', defaultMessage: 'Note' },
  final: { id: 'memo.notes.dialog.final', defaultMessage: 'Notes cannot be edited. You can post a correction.' },
  addFile: { id: 'memo.notes.dialog.addFile', defaultMessage: 'Add a file' },
  post: { id: 'memo.notes.dialog.post', defaultMessage: 'Post note' },
  cancel: { id: 'memo.notes.dialog.cancel', defaultMessage: 'Cancel' },
  shareAndMention: { id: 'memo.notes.dialog.shareAndMention', defaultMessage: 'Share and mention' },
  empty: { id: 'memo.notes.dialog.empty', defaultMessage: 'Write the note first.' },
})

/** The redesigned dialog's own words (E05 T16, the `MemoParts` board), in the memo page's catalogue part. */
const wm = defineMessages({
  correctFinal: {
    id: 'memoPage.notes.correct.final',
    defaultMessage: 'Notes cannot be edited. The correction appears under the original.',
  },
  yourNote: { id: 'memoPage.notes.correct.yours', defaultMessage: 'Your note' },
  correctHint: { id: 'memoPage.notes.correct.noteHint', defaultMessage: 'The original stays, marked “Corrected ↓”.' },
  correctEmpty: { id: 'memoPage.notes.correct.empty', defaultMessage: 'Write the corrected note.' },
  reason: { id: 'memoPage.notes.correct.reason', defaultMessage: 'Reason' },
  reasonPlaceholder: { id: 'memoPage.notes.correct.reason.placeholder', defaultMessage: 'What was wrong…' },
  reasonEmpty: { id: 'memoPage.notes.correct.reason.empty', defaultMessage: 'Give a reason.' },
  shareReason: { id: 'memoPage.notes.share.reason', defaultMessage: 'Reason for sharing' },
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

/**
 * Writing a note (flow C2) in the kit's `FormDialog` on its own form (E05 design §12): the editor as the Note field,
 * files on the note, a private draft saved every few seconds (it survives a closed browser and is removed when the note
 * is posted), and "Share and mention" when someone mentioned cannot see the memo. A correction (C3) starts from the
 * corrected text, shows the original, and asks for a reason.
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
  const startDoc = corrects ? (corrects.body as unknown as NoteDoc) : undefined
  const form = useAppForm<NoteValues>({
    defaultValues: { note: startDoc ? plainText(startDoc) : '', reason: '', shareReason: '' },
  })
  const [doc, setDoc] = useState<NoteDoc | undefined>(startDoc)
  // Only the person's own changes are saved as the draft, not the note the dialog starts from.
  const [edited, setEdited] = useState(false)
  const [files, setFiles] = useState<{ fileId: string; name: string }[]>([])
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

  const initial = corrects ? startDoc : (draft.data?.body ?? undefined)
  const checkNote = ({ value }: { value: string }) => {
    const text = value.trim()
    if (text.length === 0) return intl.formatMessage(corrects ? wm.correctEmpty : m.empty)
    if (value.length > MAX_TEXT) return intl.formatMessage(mv.tooLong, { max: MAX_TEXT })
    return undefined
  }

  async function post(values: NoteValues): Promise<Refusal | undefined> {
    if (!doc) return intl.formatMessage(m.empty)
    if (plainText(doc).length > MAX_TEXT) return { fields: { note: intl.formatMessage(mv.tooLong, { max: MAX_TEXT }) } }
    const res = await postMemoNote({
      path: { id: memoId },
      body: {
        body: doc as never,
        correctsId: corrects?.id ?? null,
        attachmentIds: files.map((f) => f.fileId),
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
      onClose={onClose}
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
        <form.AppField
          name="reason"
          validators={{
            onDynamic: ({ value }) => (value.trim() ? undefined : intl.formatMessage(wm.reasonEmpty)),
          }}
        >
          {(field) => (
            <field.TextareaField
              label={intl.formatMessage(wm.reason)}
              required
              rows={3}
              maxLength={REASON_MAX}
              placeholder={intl.formatMessage(wm.reasonPlaceholder)}
            />
          )}
        </form.AppField>
      ) : null}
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
          <form.AppField
            name="shareReason"
            validators={{
              onDynamic: ({ value }) =>
                !blindRef.current || value.trim() ? undefined : intl.formatMessage(formMessages.required),
            }}
          >
            {(field) => <field.TextField label={intl.formatMessage(wm.shareReason)} required maxLength={REASON_MAX} />}
          </form.AppField>
        </div>
      ) : null}
    </FormDialog>
  )
}
