import { AlertTriangle, Clock, Copy, Lock, Pencil, Share2, Trash2, Users, X } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { initialsOf } from '@/components/ui/initials'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { an, anv } from './annotate-messages'
import { allowed, COLOURS, colourOf } from './colours'
import type { Colour, MarkState, MarkType, SharedMark } from './use-annotations'

/** The most a note says (design §4). */
export const MAX_TEXT = 4000

/** What a card shows: one of the reader's marks, or a note being written that does not exist yet. */
export interface CardSubject {
  type: MarkType
  page: number
  colour: Colour
  text?: string | undefined
  quote?: string | undefined
  shared?: boolean | undefined
}

/** A swatch of [colour]: the fill with the ink as its border. */
export function Swatch({ colour, className }: { colour: Colour; className?: string }) {
  const { fill, ink } = colourOf(colour)
  return (
    <span
      aria-hidden="true"
      className={cn('inline-block size-3 shrink-0 rounded-[3px] border-[1.5px]', className)}
      style={{ background: fill, borderColor: ink }}
    />
  )
}

/** The colours as a row of swatches to choose from (the note's editor, the phone's tool strip). */
export function ColourChoice({
  value,
  forType,
  onChange,
  label,
  phone,
}: {
  value: Colour
  forType: MarkType
  onChange: (colour: Colour) => void
  label: string
  phone: boolean
}) {
  const intl = useIntl()
  const tool = forType === 'HIGHLIGHT' ? 'highlight' : forType === 'INK' ? 'draw' : 'note'
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        onChange(next as Colour)
      }}
      className="flex w-auto flex-wrap gap-1"
    >
      {COLOURS.filter((c) => allowed(tool, c.key)).map((c) => (
        <span key={c.key} className={cn('inline-flex items-center justify-center', phone ? 'size-11' : 'size-8')}>
          <RadioGroupItem
            value={c.key}
            aria-label={intl.formatMessage(an[c.key])}
            className="size-6 border-[1.5px] data-checked:ring-2 data-checked:ring-foreground data-checked:ring-offset-2 data-checked:ring-offset-card"
            style={{ background: forType === 'INK' ? c.ink : c.fill, borderColor: c.ink }}
          />
        </span>
      ))}
    </RadioGroup>
  )
}

/** What a card says of the document it is on, where that is not the board book (a memo's document). */
export interface CardWords {
  /** Who sees the mark. */
  onlyYou?: string | undefined
  /** What happens to a change not saved yet. */
  unsavedMore?: string | undefined
  /** Why the server refused it, by its code. */
  refused?: ((code: string | undefined) => string) | undefined
}

/** "Only you can see this note.", with its lock. */
function OnlyYou({ children }: { children?: string | undefined }) {
  const intl = useIntl()
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <Lock aria-hidden="true" className="mt-px size-3.5 shrink-0" />
      <span>{children ?? intl.formatMessage(an.onlyYou)}</span>
    </p>
  )
}

/**
 * A mark's card (boards A2, A7): its title ("Your note · page 14"), the highlighted words, the note's text and "Only
 * you can see this note.", with Edit and Delete; while editing, the text (at most 4,000 characters) and the colour with
 * Save and Cancel. "Not saved yet. We will keep trying." while a change waits; refused, the reason with Copy the text
 * and Discard. On desktop a card beside the mark, on phones a bottom sheet; it takes the focus as it opens.
 */
export function NoteCard({
  subject,
  state,
  code,
  editing,
  phone,
  onEdit,
  onSave,
  onCancel,
  onDelete,
  onClose,
  onCopy,
  onDiscard,
  onShare,
  sharedWith,
  readOnly = false,
  words: said = {},
}: {
  subject: CardSubject
  state: MarkState | 'new'
  code?: string | undefined
  editing: boolean
  phone: boolean
  onEdit: () => void
  onSave: (text: string, colour: Colour) => void
  onCancel: () => void
  onDelete: () => void
  onClose: () => void
  onCopy: () => void
  onDiscard: () => void
  /** Share (E04 T6): offered for a saved mark of the current copy. */
  onShare?: (() => void) | undefined
  /** Whom a shared mark is shared with, in words ("Ana Silva and the secretary"), once known. */
  sharedWith?: string | undefined
  /** A mark seen in an earlier version: read only (no Edit, Share or Delete; only the current copy offers the tools). */
  readOnly?: boolean | undefined
  words?: CardWords | undefined
}) {
  const intl = useIntl()
  const titleId = useId()
  const box = useRef<HTMLElement>(null)
  const area = useRef<HTMLTextAreaElement>(null)
  const [text, setText] = useState(subject.text ?? '')
  const [colour, setColour] = useState<Colour>(subject.colour)
  const [error, setError] = useState(false)
  const writes = subject.type !== 'INK'
  // A new note on desktop is only its field and Save (feature updates, item 10): it takes the tool's colour.
  const plain = state === 'new' && !phone

  // The card takes the focus as it opens, and its field as editing starts.
  useEffect(() => {
    if (editing && writes) area.current?.focus()
    else box.current?.focus()
  }, [editing, writes])

  const title = intl.formatMessage(
    subject.type === 'NOTE' ? anv.cardNote : subject.type === 'HIGHLIGHT' ? anv.cardHighlight : anv.cardDrawing,
    { page: subject.page },
  )
  const size = phone ? 'lg' : 'sm'
  const head = (
    <div className="flex items-center justify-between gap-2">
      <span className="flex min-w-0 items-center gap-2">
        <Swatch colour={subject.colour} />
        <strong id={titleId} className="truncate text-sm font-semibold">
          {title}
        </strong>
      </span>
      <Button
        variant="ghost"
        size={phone ? 'icon' : 'icon-sm'}
        aria-label={intl.formatMessage(an.closeNote)}
        onClick={onClose}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  )
  const quote = subject.quote ? (
    <p dir="auto" className="border-s-[3px] border-pink-300 ps-2 text-meta text-text-2">
      {intl.formatMessage(anv.quoted, { quote: subject.quote })}
    </p>
  ) : null
  const words = subject.text ? (
    <p dir="auto" className="text-sm whitespace-pre-wrap">
      {subject.text}
    </p>
  ) : null

  let body
  if (state === 'rejected') {
    body = (
      <>
        <div
          role="alert"
          className="flex gap-2 rounded-lg border border-status-danger-border bg-status-danger-bg px-2.5 py-2 text-meta text-status-danger-fg"
        >
          <AlertTriangle aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
          <span>
            {said.refused?.(code) ??
              intl.formatMessage(
                code === 'PAGE_RANGE' || code === 'COPY_NOT_SERVED'
                  ? an.refusedPage
                  : code === 'QUOTA'
                    ? an.refusedQuota
                    : an.refused,
              )}
          </span>
        </div>
        {words}
        <div className="flex flex-wrap gap-1.5">
          {subject.text ? (
            <Button variant="outline" size={size} onClick={onCopy}>
              <Copy aria-hidden="true" />
              {intl.formatMessage(an.copyText)}
            </Button>
          ) : null}
          <Button variant="reject" size={size} onClick={onDiscard}>
            {intl.formatMessage(an.discard)}
          </Button>
        </div>
      </>
    )
  } else if (editing) {
    body = (
      <form
        noValidate
        className="flex flex-col gap-2.5"
        onSubmit={(event) => {
          event.preventDefault()
          const trimmed = text.trim()
          if (subject.type === 'NOTE' && !trimmed) {
            setError(true)
            area.current?.focus()
            return
          }
          onSave(trimmed, colour)
        }}
      >
        {writes ? (
          <Field
            label={
              plain ? (
                <span className="sr-only">{intl.formatMessage(an.yourNote)}</span>
              ) : (
                intl.formatMessage(an.yourNote)
              )
            }
            hint={plain ? undefined : intl.formatMessage(an.atMost)}
            error={error ? intl.formatMessage(an.writeFirst) : undefined}
          >
            {(control) => (
              <Textarea
                {...control}
                ref={area}
                dir="auto"
                rows={3}
                maxLength={MAX_TEXT}
                value={text}
                onChange={(event) => {
                  setText(event.target.value)
                  if (error) setError(false)
                }}
              />
            )}
          </Field>
        ) : null}
        {state === 'new' ? (
          <OnlyYou>{said.onlyYou}</OnlyYou>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{intl.formatMessage(an.colour)}</span>
            <ColourChoice
              value={colour}
              forType={subject.type}
              onChange={setColour}
              label={intl.formatMessage(an.colour)}
              phone={phone}
            />
          </div>
        )}
        <div className={cn('flex gap-2', phone ? 'flex-col' : 'justify-end')}>
          {phone ? null : (
            <Button type="button" variant="outline" size={size} onClick={onCancel}>
              {intl.formatMessage(an.cancel)}
            </Button>
          )}
          <Button type="submit" size={size}>
            {intl.formatMessage(an.save)}
          </Button>
          {phone ? (
            <Button type="button" variant="outline" size={size} onClick={onCancel}>
              {intl.formatMessage(an.cancel)}
            </Button>
          ) : null}
        </div>
      </form>
    )
  } else {
    body = (
      <>
        {words}
        {state === 'unsaved' ? (
          <>
            <p role="status" className="flex items-start gap-1.5 text-meta text-status-warn-fg">
              <Clock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
              <span>{intl.formatMessage(an.unsaved)}</span>
            </p>
            <p className="text-xs text-muted-foreground">{said.unsavedMore ?? intl.formatMessage(an.unsavedMore)}</p>
          </>
        ) : null}
        {subject.shared ? (
          sharedWith ? (
            <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
              <Users aria-hidden="true" className="mt-px size-3.5 shrink-0" />
              <span>{intl.formatMessage(anv.sharedWith, { names: sharedWith })}</span>
            </p>
          ) : null
        ) : (
          <OnlyYou>{said.onlyYou}</OnlyYou>
        )}
        {readOnly ? null : (
          <div className="flex flex-wrap gap-1.5">
            <Button variant="outline" size={size} onClick={onEdit}>
              <Pencil aria-hidden="true" />
              {intl.formatMessage(an.edit)}
            </Button>
            {onShare ? (
              <Button variant="outline" size={size} onClick={onShare}>
                <Share2 aria-hidden="true" />
                {intl.formatMessage(an.share)}
              </Button>
            ) : null}
            <Button variant="reject" size={size} onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              {intl.formatMessage(an.delete)}
            </Button>
          </div>
        )}
      </>
    )
  }

  return (
    <section
      ref={box}
      role="dialog"
      {...(plain ? { 'aria-label': title } : { 'aria-labelledby': titleId })}
      tabIndex={-1}
      className={cn(
        'pointer-events-auto flex flex-col gap-2.5 bg-card text-card-foreground outline-none',
        phone
          ? 'absolute inset-x-0 bottom-0 z-21 max-h-[78%] overflow-y-auto rounded-t-2xl px-4 pt-2 pb-4 shadow-xl'
          : 'w-[300px] rounded-[10px] border px-3.5 py-3 shadow-lg',
      )}
    >
      {phone ? <span aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-chip" /> : null}
      {plain ? null : head}
      {quote}
      {body}
    </section>
  )
}

/** A shared note's author: initials in a dashed circle (board A2). */
export function AuthorBadge({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-dashed border-[#db2777] bg-[#fce7f3] font-sans text-xs font-bold text-[#9d174d]"
    >
      {initialsOf(name)}
    </span>
  )
}

/**
 * The card of a note someone shared with the reader (board A2), read only: "Mahmud Karim · page 14", the highlighted
 * words, the note, and "Shared with you. Only Mahmud Karim can change it."
 */
export function SharedCard({
  mark,
  phone,
  line,
  onClose,
}: {
  mark: SharedMark
  phone: boolean
  /** Whose it is and who may change it, where it is not a board book's shared note. */
  line?: string | undefined
  onClose: () => void
}) {
  const intl = useIntl()
  const titleId = useId()
  const box = useRef<HTMLElement>(null)
  useEffect(() => {
    box.current?.focus()
  }, [])
  return (
    <section
      ref={box}
      role="dialog"
      aria-labelledby={titleId}
      tabIndex={-1}
      className={cn(
        'pointer-events-auto flex flex-col gap-2.5 bg-card text-card-foreground outline-none',
        phone
          ? 'absolute inset-x-0 bottom-0 z-21 max-h-[78%] overflow-y-auto rounded-t-2xl px-4 pt-2 pb-4 shadow-xl'
          : 'w-[300px] rounded-[10px] border px-3.5 py-3 shadow-lg',
      )}
    >
      {phone ? <span aria-hidden="true" className="h-1 w-10 self-center rounded-full bg-chip" /> : null}
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <AuthorBadge name={mark.author.name} />
          <strong id={titleId} className="truncate text-sm font-semibold">
            {intl.formatMessage(anv.sharedCardTitle, { name: mark.author.name, page: mark.page })}
          </strong>
        </span>
        <Button
          variant="ghost"
          size={phone ? 'icon' : 'icon-sm'}
          aria-label={intl.formatMessage(an.closeNote)}
          onClick={onClose}
        >
          <X aria-hidden="true" />
        </Button>
      </div>
      {mark.quote ? (
        <p dir="auto" className="border-s-[3px] border-pink-300 ps-2 text-meta text-text-2">
          {intl.formatMessage(anv.quoted, { quote: mark.quote })}
        </p>
      ) : null}
      {mark.text ? (
        <p dir="auto" className="text-sm whitespace-pre-wrap">
          {mark.text}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        {line ?? intl.formatMessage(anv.sharedOnly, { name: mark.author.name })}
      </p>
    </section>
  )
}
