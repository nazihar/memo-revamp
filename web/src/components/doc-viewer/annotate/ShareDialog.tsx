import { Lock, Users } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { AlertDialog } from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import { FormDialog } from '@/components/ui/form-dialog'
import type { Refusal } from '@/components/ui/form'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { an, anv } from './annotate-messages'
import { Swatch } from './NoteCard'
import { audienceWords, type Recipients } from './shared-notes'
import type { Audience, Mark } from './use-annotations'

/**
 * Share this note (board A4): the note, "Only you can see this note until you share it." (or "Shared with … ."), then
 * "Who can see this note": the secretary (whoever is in office, now and later) and the people who read this book, then
 * what sharing does and does not do. Share sends the whole audience; once shared, Save and Stop sharing. A refusal stays
 * in the dialog ("Someone you chose cannot see this item now. Untick them and try again.").
 */
export function ShareDialog({
  mark,
  where,
  recipients,
  phone,
  onShare,
  onClose,
}: {
  mark: Mark
  /** The note's place in words ("Highlight · page 14 · item 5"). */
  where: string
  recipients: Recipients
  phone: boolean
  /** Sends [audience] (empty stops sharing): nothing when it was shared, or a refusal to show. */
  onShare: (audience: Audience) => Promise<Refusal | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const id = useId()
  const [members, setMembers] = useState<string[]>(() => mark.audience.members)
  const [secretary, setSecretary] = useState(mark.audience.secretary)
  const ready = recipients.state === 'ready' ? recipients : undefined
  const offered = ready?.members ?? []
  // Only readers listed now are kept: one who no longer reads the book drops out with the next share.
  const chosen = members.filter((m) => offered.some((o) => o.userId === m))
  const words = audienceWords(
    mark.audience,
    recipients,
    (items) => intl.formatList(items, { type: 'conjunction' }),
    intl.formatMessage(an.theSecretary),
  )

  const submit = async (): Promise<Refusal | undefined> => {
    if (!ready) return intl.formatMessage(an.readersFailed)
    const audience: Audience = { members: chosen, secretary: secretary && (ready.secretary || mark.audience.secretary) }
    if (!mark.shared && !audience.members.length && !audience.secretary) return intl.formatMessage(an.chooseSomeone)
    return onShare(audience)
  }

  const row = (key: string, name: string, checked: boolean, onChange: (on: boolean) => void, hint?: string) => (
    <Label key={key} className={cn('items-start font-normal', phone && 'min-h-11 py-1')}>
      <Checkbox
        checked={checked}
        className="mt-0.5"
        onCheckedChange={(on) => {
          onChange(on)
        }}
      />
      <span className="flex min-w-0 flex-col gap-0.5">
        <span>{name}</span>
        {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
      </span>
    </Label>
  )

  return (
    <FormDialog
      title={intl.formatMessage(an.shareTitle)}
      submitLabel={intl.formatMessage(mark.shared ? an.save : an.share)}
      size="list"
      {...(mark.shared
        ? {
            secondary: {
              label: intl.formatMessage(an.stopSharing),
              onSubmit: () => onShare({ members: [], secretary: false }),
            },
          }
        : {})}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="flex flex-col gap-1 rounded-lg border bg-muted/50 px-3 py-2.5">
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          <Swatch colour={mark.colour} className="size-2.5" />
          {where}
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
      </div>
      {mark.shared ? (
        <p className="flex items-start gap-2 rounded-lg border border-info-border bg-info-bg px-3 py-2.5 text-sm">
          <Users aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-info-fg" />
          <strong className="font-semibold">
            {words ? intl.formatMessage(anv.sharedWith, { names: words }) : intl.formatMessage(an.chipShared)}
          </strong>
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-lg border bg-muted px-3 py-2.5 text-sm">
          <Lock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <strong className="font-semibold">{intl.formatMessage(an.shareOnlyYou)}</strong>
        </p>
      )}
      <fieldset className="flex flex-col gap-2" aria-describedby={`${id}-told`}>
        <legend className="mb-2 text-sm font-medium">{intl.formatMessage(an.whoCanSee)}</legend>
        {recipients.state === 'loading' ? (
          <p role="status" className="text-sm text-muted-foreground">
            {intl.formatMessage(an.readersLoading)}
          </p>
        ) : recipients.state === 'failed' ? (
          <p role="alert" className="text-sm">
            {intl.formatMessage(an.readersFailed)}
          </p>
        ) : (
          <>
            {recipients.secretary || mark.audience.secretary
              ? row(
                  'secretary',
                  intl.formatMessage(an.secretary),
                  secretary,
                  setSecretary,
                  intl.formatMessage(an.secretaryHint),
                )
              : null}
            <span className="mt-1.5 text-xs font-semibold text-muted-foreground">{intl.formatMessage(an.readers)}</span>
            {offered.length ? (
              offered.map((m) =>
                row(m.userId, m.name, chosen.includes(m.userId), (on) => {
                  setMembers((was) =>
                    on ? [...was.filter((x) => x !== m.userId), m.userId] : was.filter((x) => x !== m.userId),
                  )
                }),
              )
            ) : (
              <p className="text-sm text-muted-foreground">{intl.formatMessage(an.noReaders)}</p>
            )}
          </>
        )}
      </fieldset>
      <div id={`${id}-told`} className="flex flex-col gap-1 text-xs text-muted-foreground">
        <p>{intl.formatMessage(an.toldNotWhat)}</p>
        <p>{intl.formatMessage(an.declareStops)}</p>
        <p>{intl.formatMessage(an.adminNever)}</p>
      </div>
    </FormDialog>
  )
}

/** "This note cannot be shared" (board A4): a note on the cover or contents, which are made for each reader. */
export function NotShareableDialog({ onClose }: { onClose: () => void }) {
  const intl = useIntl()
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(an.notShareableTitle)}
      description={
        <>
          {intl.formatMessage(an.notShareableLead)} {intl.formatMessage(an.notShareableWhy)}{' '}
          {intl.formatMessage(an.notShareablePapers)}
        </>
      }
      confirmLabel={intl.formatMessage(an.close)}
      onConfirm={onClose}
    />
  )
}
