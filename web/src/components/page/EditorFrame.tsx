import { CircleCheck, Info, LoaderCircle } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import { defineMessages, useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { BackLink } from './BackLink'

const m = defineMessages({
  gotIt: { id: 'editorFrame.gotIt', defaultMessage: 'Got it' },
  about: { id: 'editorFrame.about', defaultMessage: 'About saving' },
})

/**
 * The frame of a page that edits a document in the browser (the memo's document, the draft minutes; the `Document` and
 * `MinutesEdit` boards, 2026-12-12): the page takes the whole window (the route's `staticData.fullWindow`), one bar of
 * at least 48 px holds the way back, the title and the page's own controls, and the editor fills everything under it.
 * Below 24rem of height (400 % zoom) the window scrolls up and down instead of squeezing the editor away.
 */
export function EditorFrame({ labelledBy, children }: { labelledBy: string; children: ReactNode }) {
  return (
    <section aria-labelledby={labelledBy} className="flex h-full min-h-96 flex-col">
      {children}
    </section>
  )
}

/**
 * The bar: "‹ Back to …" (only the chevron on phones, the words staying its name), the title and its line, then
 * [children] at the end (the save status, Done, a reader's version picker).
 */
export function EditorBar({
  back,
  title,
  titleId,
  line,
  children,
}: {
  back: { to: string; label: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void }
  title: string
  titleId: string
  line?: string
  children?: ReactNode
}) {
  return (
    <header className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b bg-background px-3 py-1.5">
      <BackLink
        to={back.to}
        {...(back.onClick ? { onClick: back.onClick } : {})}
        className="mb-0 min-h-8 shrink-0 rounded-md px-1.5 font-medium text-foreground hover:bg-muted hover:no-underline"
      >
        <span className="max-sm:sr-only">{back.label}</span>
      </BackLink>
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border max-sm:hidden" />
      <div className="flex min-w-0 flex-[1_1_16rem] flex-col">
        <h1 id={titleId} className="truncate text-sm font-semibold">
          {title}
        </h1>
        {line ? <p className="truncate text-xs text-muted-foreground">{line}</p> : null}
      </div>
      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  )
}

/** "All changes saved", "Saving…" while changes are on their way, or the closing save's own words. */
export function EditorStatus({ working, children }: { working: boolean; children: ReactNode }) {
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
      {working ? (
        <LoaderCircle aria-hidden="true" className="size-3.5 animate-spin motion-reduce:animate-none" />
      ) : (
        <CircleCheck aria-hidden="true" className="size-3.5" />
      )}
      {children}
    </span>
  )
}

/** The note on saving under the bar, until "Got it". */
export function EditorNote({ text, onHide }: { text: string; onHide: () => void }) {
  const intl = useIntl()
  return (
    <div
      role="note"
      className="flex min-h-9 shrink-0 items-center gap-2 border-b bg-muted/40 py-1 ps-4 pe-2 text-[13px] text-muted-foreground"
    >
      <Info aria-hidden="true" className="size-3.5 shrink-0" />
      <span className="min-w-0 flex-1">{text}</span>
      <Button variant="ghost" size="sm" onClick={onHide}>
        {intl.formatMessage(m.gotIt)}
      </Button>
    </div>
  )
}

/** Once the note is put away, the same words behind ⓘ in the bar. */
export function EditorNoteButton({ text }: { text: string }) {
  const intl = useIntl()
  return (
    <Popover>
      <PopoverTrigger
        render={
          <Button variant="ghost" size="icon-sm" aria-label={intl.formatMessage(m.about)}>
            <Info aria-hidden="true" />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-80 text-[13px] leading-snug">
        {text}
      </PopoverContent>
    </Popover>
  )
}
