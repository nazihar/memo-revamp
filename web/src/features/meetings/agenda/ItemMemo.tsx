import { Lock } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { removeAgendaPaper } from '@/api/generated/sdk.gen'
import { Checkbox } from '@/components/ui/checkbox'
import { FormRefusal } from '@/components/ui/form'
import { MemoCard } from '../memo/MemoCard'
import { im, imv } from '../memo/messages'
import { Notice } from '../memo/Notice'
import { bmv } from './builder-messages'
import type { Item } from './draft'
import { addPaper, itemOf } from './edits'
import { useAgenda } from './useAgenda'

/** The memo on an item: its card, or for an organiser who may not read it (handed the meeting) only that it is one. */
export function MemoOfItem({ item }: { item: Item }) {
  const intl = useIntl()
  const { meeting } = useAgenda()
  if (!item.memo) return null
  if (!item.title) {
    return (
      <Notice look="closed" icon={Lock}>
        {intl.formatMessage(im.notYours)}
      </Notice>
    )
  }
  return (
    <section className="flex flex-col gap-3" aria-label={intl.formatMessage(im.theMemo)}>
      <h3 className="text-sm font-medium">{intl.formatMessage(im.theMemo)}</h3>
      <MemoCard meeting={meeting} item={item} memo={item.memo} />
    </section>
  )
}

interface MemoFile {
  fileId: string
  title: string
  document: boolean
  paperId?: string
  pages?: number | null | undefined
}

/** "Papers from the memo" (board 4): each with a tick; an unticked one stays with the memo and does not go to the meeting. */
export function MemoPapers({ item }: { item: Item }) {
  const intl = useIntl()
  const id = useId()
  const { meeting, editable, change, announce } = useAgenda()
  const [refusal, setRefusal] = useState<string>()
  const [busy, setBusy] = useState<string>()
  const files: MemoFile[] = [
    ...item.papers.map((p) => ({
      ...p,
      paperId: p.id,
      document: p.source !== 'MEMO_ATTACHMENT' && p.source !== 'UPLOAD',
    })),
    ...item.outOfPack.map((f) => ({ ...f, document: f.source !== 'MEMO_ATTACHMENT' })),
  ].sort((a, b) => Number(b.document) - Number(a.document))
  if (!files.length) return null
  const nameOf = (f: MemoFile) => (f.document ? intl.formatMessage(im.theMemo) : f.title)
  const tick = async (f: MemoFile) => {
    setRefusal(undefined)
    setBusy(f.fileId)
    const { paperId } = f
    const out = await (paperId
      ? change(
          (headers) => removeAgendaPaper({ path: { meetingId: meeting.id, paperId }, headers, throwOnError: true }),
          {
            undo: () => {
              const [call] = addPaper(meeting.id, item.id, f.fileId, '')
              return { label: intl.formatMessage(bmv.undoChanged, { title: item.title }), call }
            },
            again: (_, latest) => Boolean(itemOf(latest, item.id)?.papers.some((p) => p.id === paperId)),
          },
        )
      : change(...addPaper(meeting.id, item.id, f.fileId, intl.formatMessage(bmv.undoChanged, { title: item.title }))))
    setBusy(undefined)
    if (!out.draft) {
      setRefusal(out.refusal)
      announce(out.refusal)
    }
  }
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={`${id}-hint`}>
      <legend className="mb-2 text-sm font-medium">{intl.formatMessage(im.papersFrom)}</legend>
      {files.map((f) => (
        <label key={f.fileId} className="flex min-h-6 items-start gap-2.5 text-sm touch:min-h-11 touch:items-center">
          <Checkbox
            className="mt-0.5 touch:mt-0"
            checked={f.paperId !== undefined}
            disabled={!editable || busy === f.fileId}
            onCheckedChange={() => void tick(f)}
          />
          <span dir="auto">
            {f.pages ? intl.formatMessage(imv.paperPages, { title: nameOf(f), count: f.pages }) : nameOf(f)}
          </span>
        </label>
      ))}
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {intl.formatMessage(im.onlyTicked)}
      </p>
      <FormRefusal sentences={refusal ? [refusal] : []} />
    </fieldset>
  )
}
