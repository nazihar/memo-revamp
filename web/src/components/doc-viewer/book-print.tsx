import { MessageSquareText, Printer } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import { AlertDialog, Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { FormDialog } from '@/components/ui/form-dialog'
import { formMessages, type Refusal } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { BOOK_OPEN, emptyPrint, MAX_PRINT_PAGES, rangeOf, type ItemPages, type PrintChoice } from './book-tools'
import { bp, bpv, bv } from './book-viewer-messages'
import './book-print.css'

/** The pages a print covers, and how the progress names them ("Item 5", "Pages 3–9", "The whole book"). */
export interface PrintRange {
  from: number
  to: number
  label: string
}

/**
 * "Print from your book" (Phase 5 E03 T6, board B4): This item (the one in view, with its pages), Pages from–to, or The
 * whole book (offered up to 300 pages); "Your name is printed on every page. Printing is recorded." Print records the
 * print first ([onPrint]: the server's 201, or its refusal in words); the viewer then prepares the pages. With the
 * reader's marks read ([notes], E04 T6 board A6), "Include my notes" (off each time): the marks drawn on the pages and a
 * last page, "My notes"; the record says whether they were included.
 */
export function PrintDialog({
  pages,
  at,
  item,
  notes = false,
  onPrint,
  onClose,
}: {
  pages: number
  /** The page in view, for Pages when no item is. */
  at: number
  item: ItemPages | undefined
  /** "Include my notes" is offered (the reader's marks are read). */
  notes?: boolean
  onPrint: (range: PrintRange, withNotes: boolean) => Promise<Refusal | undefined>
  onClose: () => void
}) {
  const intl = useIntl()
  const id = useId()
  const [choice, setChoice] = useState<PrintChoice>(item ? 'item' : 'pages')
  const [from, setFrom] = useState(String(item?.from ?? at))
  const [to, setTo] = useState(String(item?.to ?? at))
  const [wrong, setWrong] = useState(false)
  const [withNotes, setWithNotes] = useState(false)
  const fromInput = useRef<HTMLInputElement>(null)
  const whole = pages <= MAX_PRINT_PAGES
  const rangeWords = intl.formatMessage(bpv.range, { pages })
  const errorId = `${id}-range`

  const submit = async (): Promise<Refusal | undefined> => {
    const range = rangeOf(choice, { item, from: Number(from), to: Number(to), pages })
    if (!range) {
      if (choice !== 'pages') return rangeWords
      setWrong(true)
      fromInput.current?.focus()
      return {}
    }
    const label =
      choice === 'item' && item
        ? intl.formatMessage(bpv.item, { number: item.number })
        : choice === 'whole'
          ? intl.formatMessage(bp.whole)
          : intl.formatMessage(bpv.pagesFromTo, range)
    return onPrint({ ...range, label }, notes && withNotes)
  }

  const choiceRow = (value: PrintChoice, label: string, detail?: string) => (
    <Label className="items-start font-normal">
      <RadioGroupItem value={value} className="mt-0.5" />
      <span className="flex min-w-0 flex-col gap-1">
        <span>{label}</span>
        {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
      </span>
    </Label>
  )
  const pageField = (
    label: string,
    value: string,
    set: (v: string) => void,
    ref?: RefObject<HTMLInputElement | null>,
  ) => (
    <Input
      ref={ref}
      type="number"
      inputMode="numeric"
      min={1}
      max={pages}
      aria-label={label}
      aria-invalid={wrong ? true : undefined}
      aria-describedby={wrong ? errorId : undefined}
      value={value}
      className="w-20"
      onFocus={() => {
        setChoice('pages')
      }}
      onChange={(event) => {
        set(event.target.value)
        setWrong(false)
      }}
    />
  )

  return (
    <FormDialog
      title={intl.formatMessage(bp.title)}
      submitLabel={intl.formatMessage(bp.print)}
      onSubmit={submit}
      onClose={onClose}
    >
      <div className="flex flex-col gap-2.5">
        <div id={`${id}-what`} className="text-sm font-medium">
          {intl.formatMessage(bp.what)}
        </div>
        <RadioGroup
          aria-labelledby={`${id}-what`}
          value={choice}
          onValueChange={(next) => {
            setChoice(next as PrintChoice)
            setWrong(false)
          }}
          className="flex flex-col gap-2.5"
        >
          {item
            ? choiceRow(
                'item',
                intl.formatMessage(bp.thisItem),
                item.title
                  ? intl.formatMessage(bpv.thisItemTitled, {
                      number: item.number,
                      title: item.title,
                      from: item.from,
                      to: item.to,
                      count: item.to - item.from + 1,
                    })
                  : intl.formatMessage(bpv.thisItemPlain, {
                      number: item.number,
                      from: item.from,
                      to: item.to,
                      count: item.to - item.from + 1,
                    }),
              )
            : null}
          <div className="flex flex-col gap-1.5">
            {choiceRow('pages', intl.formatMessage(bp.pages))}
            <div className="flex items-center gap-2 ps-6 text-sm">
              {pageField(intl.formatMessage(bp.fromPage), from, setFrom, fromInput)}
              <span>{intl.formatMessage(bp.to)}</span>
              {pageField(intl.formatMessage(bp.toPage), to, setTo)}
            </div>
            {wrong ? (
              <p id={errorId} className="ps-6 text-xs font-medium text-destructive">
                {rangeWords}
              </p>
            ) : null}
          </div>
          {whole
            ? choiceRow('whole', intl.formatMessage(bp.whole), intl.formatMessage(bpv.pageCount, { count: pages }))
            : null}
        </RadioGroup>
      </div>
      {notes ? (
        <Label className="items-start font-normal">
          <Checkbox
            checked={withNotes}
            className="mt-0.5"
            onCheckedChange={(on) => {
              setWithNotes(on)
            }}
          />
          <span className="flex min-w-0 flex-col gap-1">
            <span className="flex items-center gap-1.5">
              <MessageSquareText aria-hidden="true" className="size-4 text-muted-foreground" />
              {intl.formatMessage(bp.withNotes)}
            </span>
            <span className="text-xs text-muted-foreground">{intl.formatMessage(bp.withNotesHint)}</span>
          </span>
        </Label>
      ) : null}
      <div className="flex gap-2.5 rounded-md border bg-muted/50 p-3 text-sm">
        <Printer aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="flex flex-col gap-1">
          <strong className="font-semibold">{intl.formatMessage(notes ? bp.recordedNotes : bp.recorded)}</strong>
          <span className="text-text-2">{intl.formatMessage(bp.recordedMore)}</span>
        </p>
      </div>
      <p className="text-xs text-muted-foreground">{intl.formatMessage(bp.atMost)}</p>
    </FormDialog>
  )
}

/**
 * "Preparing to print" (board B4): "Preparing 12 of 19 pages" with what is printed, a progress bar and Cancel; then the
 * browser's print dialog opens, and the pages are removed when it closes.
 */
export function PreparingDialog({
  label,
  done,
  total,
  onCancel,
}: {
  label: string
  done: number
  total: number
  onCancel: () => void
}) {
  const intl = useIntl()
  const max = Math.max(total, 1)
  const now = Math.min(Math.max(done, 0), max)
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel()
      }}
      title={intl.formatMessage(bp.preparingTitle)}
      footer={
        <Button type="button" variant="outline" onClick={onCancel}>
          {intl.formatMessage(formMessages.cancel)}
        </Button>
      }
    >
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-3">
            <strong className="font-semibold">{intl.formatMessage(bpv.preparing, { done: now, total })}</strong>
            <span className="text-meta text-muted-foreground">{label}</span>
          </div>
          <div
            role="progressbar"
            aria-label={intl.formatMessage(bp.progress)}
            aria-valuemin={0}
            aria-valuemax={max}
            aria-valuenow={now}
            className="h-1.5 overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full rounded-full bg-primary" style={{ inlineSize: `${String((now / max) * 100)}%` }} />
          </div>
        </div>
        <p className="text-meta text-muted-foreground">{intl.formatMessage(bp.preparingMore)}</p>
      </div>
    </Dialog>
  )
}

/**
 * "This book cannot be printed" (board B4), for Ctrl+P when printing is not allowed: "Printing is turned off for the
 * {committee}." For an earlier version: "This version cannot be printed", earlier versions being read-only.
 */
export function NotPrintableDialog({
  committee,
  earlier,
  onClose,
}: {
  committee: string
  earlier: boolean
  onClose: () => void
}) {
  const intl = useIntl()
  return (
    <AlertDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      title={intl.formatMessage(earlier ? bp.earlierTitle : bp.notAllowedTitle)}
      description={
        earlier ? (
          intl.formatMessage(bv.earlierNoPrint)
        ) : (
          <>
            {intl.formatMessage(bpv.notAllowed, { committee })} {intl.formatMessage(bp.notAllowedMore)}
          </>
        )
      }
      confirmLabel={intl.formatMessage({ id: 'dialog.close', defaultMessage: 'Close' })}
      onConfirm={onClose}
    />
  )
}

/**
 * What the printer gets while the viewer is open (design §4.4), outside the app's root: the pages the viewer's Print
 * drew ([out], filled only while printing), or else a sentence ([blocked]) in place of the book, so the browser's own
 * print never prints the pages. It marks `<html>` with `book-open` while it is there (`book-print.css`), and leaves
 * nothing behind as it goes.
 */
export function PrintOut({ out, blocked }: { out: RefObject<HTMLDivElement | null>; blocked: ReactNode }) {
  useEffect(() => {
    const html = document.documentElement
    const pages = out.current
    html.classList.add(BOOK_OPEN)
    return () => {
      html.classList.remove(BOOK_OPEN)
      emptyPrint(pages)
    }
  }, [out])
  return createPortal(
    <div className="book-print">
      <div className="book-print-blocked">{blocked}</div>
      <div ref={out} className="book-print-pages" />
    </div>,
    document.body,
  )
}
