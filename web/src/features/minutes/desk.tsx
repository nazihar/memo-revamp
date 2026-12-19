import { Link, useNavigate } from '@tanstack/react-router'
import { Fragment, useEffect, useRef, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { AlertDialog } from '@/components/ui/dialog'
import { FormRefusal } from '@/components/ui/form'
import { ResponsiveMenu, ResponsiveMenuItem, ResponsiveMenuSeparator } from '@/components/ui/responsive-menu'
import { cn } from '@/lib/utils'
import { CopyViewer } from './CopyViewer'
import {
  AskDialog,
  CirculateDialog,
  CopyForDialog,
  DeadlineDialog,
  FillDialog,
  OnBehalfDialog,
  ReasonDialog,
  RemakeDialog,
  SendDialog,
} from './dialogs'
import { mn, mnv } from './messages'
import { NoCommentsDialog, SuggestDialog } from './ReaderCard'
import type { Desk } from './use-desk'
import { copyLabel, type Minutes, type MinutesItem } from './words'

/** The live region and a refusal, under the banner. */
export function DeskStatus({ desk }: { desk: Desk }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const focus = desk.status.focus
  useEffect(() => {
    if (focus) requestAnimationFrame(() => ref.current?.focus())
  }, [focus])
  return (
    <>
      <p
        ref={ref}
        id={desk.status.id}
        role="status"
        tabIndex={-1}
        className={cn('text-sm outline-none', !desk.status.text && 'sr-only')}
      >
        {desk.status.text}
      </p>
      {desk.refused ? <FormRefusal sentences={[desk.refused]} /> : null}
    </>
  )
}

interface Act {
  key: string
  label: string
  /** The minutes editor, as a link. */
  editor?: boolean
  run?: () => void
  disabled?: boolean
  describedBy?: string
  /** After a separator, at the menu's end. */
  last?: boolean
  /**
   * As a button, the colour of the stage it leads to (owner feedback 2026-12-19): Send to the chair and Circulate the
   * blue of Chair review and Circulated, Approve the minutes the green of Approved.
   */
  tone?: 'approve' | 'submit'
}

/**
 * The header's actions (the `Minutes` boards, 2026-12-17): the stage's main action, an outline button or two, the rest
 * under ⋯; on phones the first in a bar at the foot and the rest in a sheet. The secretaries: Make the draft or Open in
 * the editor, Send to the chair, Record the chair's agreement, Circulate for comments once the chair agreed (else under
 * ⋯ with Ask someone else for comments, End the comment period now, Read my copy, See someone's copy and Take back to
 * draft). The reviewing chair: Read the draft, Suggest changes. The approver: Approve the minutes, Read the final
 * minutes. A reader: Read the minutes, Suggest a correction, No comments. Once approved: Read the minutes.
 */
export function MinutesToolbar({
  page,
  desk,
  meetingName,
  phone,
}: {
  page: Minutes
  desk: Desk
  meetingName: string
  phone: boolean
}) {
  const intl = useIntl()
  const navigate = useNavigate()
  const read = (title: string) => () => {
    desk.show({ kind: 'read', source: { kind: 'own' }, title })
  }
  const draftTitle = intl.formatMessage(mnv.draftOf, { meeting: meetingName })
  const state = page.state
  const primary: Act[] = []
  const outline: Act[] = []
  const more: Act[] = []
  const waiting = desk.pending ? { disabled: true, describedBy: desk.status.id } : {}

  if (state === 'APPROVED') {
    primary.push({
      key: 'read',
      label: intl.formatMessage(mn.readMinutes),
      run: read(`${intl.formatMessage(mn.title)} — ${meetingName}`),
    })
  } else if (page.viewerAccess === 'MANAGER') {
    const editor: Act | null =
      page.mayEdit && page.editFileId ? { key: 'editor', label: intl.formatMessage(mn.openEditor), editor: true } : null
    if (state === 'DRAFT' && !page.draft && page.mayGenerate && !page.viewerRecused && !desk.working) {
      primary.push({
        key: 'make',
        label: intl.formatMessage(mn.makeDraft),
        disabled: desk.busy,
        run: () => void desk.makeDraft(page),
      })
    }
    if (page.mayReview && state === 'CHAIR_REVIEW') {
      outline.push({
        key: 'behalf',
        label: intl.formatMessage(mn.recordAgreement),
        run: () => {
          desk.show({ kind: 'behalf' })
        },
      })
    }
    if (editor) (state === 'DRAFT' && !primary.length ? primary : outline).push(editor)
    const circulate: Act | null = page.mayCirculate
      ? {
          key: 'circulate',
          label: intl.formatMessage(mn.circulate),
          tone: 'submit',
          ...waiting,
          run: () => {
            desk.show({ kind: 'circulate', noReviewer: !page.agreed })
          },
        }
      : null
    if (circulate && page.agreed) outline.push(circulate)
    if (page.maySendForReview) {
      outline.push({
        key: 'send',
        label: intl.formatMessage(mn.sendToChair),
        tone: 'submit',
        ...waiting,
        run: () => {
          desk.show({ kind: 'send' })
        },
      })
    }
    if (circulate && !page.agreed) more.push(circulate)
    if (state === 'CIRCULATED' && !page.viewerRecused) {
      more.push({
        key: 'ask',
        label: intl.formatMessage(mn.askOthers),
        run: () => {
          desk.show({ kind: 'ask' })
        },
      })
    }
    if (page.mayEndCirculation) {
      more.push({
        key: 'end',
        label: intl.formatMessage(mn.endEarly),
        run: () => {
          desk.show({ kind: 'end' })
        },
      })
    }
    if (page.mayReadCopy) {
      const mine = { key: 'mine', label: intl.formatMessage(mn.readMyCopy), run: read(draftTitle) }
      ;(primary.length || outline.length ? more : outline).push(mine)
    }
    if (page.copies.length) {
      more.push({
        key: 'copies',
        label: intl.formatMessage(mn.seeCopyFor),
        run: () => {
          desk.show({ kind: 'copies' })
        },
      })
    }
    if (page.mayWithdraw) {
      more.push({
        key: 'withdraw',
        label: intl.formatMessage(mn.withdraw),
        last: true,
        run: () => {
          desk.show({ kind: 'withdraw' })
        },
      })
    }
  } else if (page.viewerAccess === 'REVIEWER' && page.mayReview) {
    if (page.mayReadCopy) outline.push({ key: 'read', label: intl.formatMessage(mn.readDraft), run: read(draftTitle) })
    if (page.mayEdit) outline.push({ key: 'editor', label: intl.formatMessage(mn.suggestChanges), editor: true })
  } else if (page.mayConfirm) {
    primary.push({
      key: 'approve',
      label: intl.formatMessage(mn.approve),
      tone: 'approve',
      disabled: desk.busy,
      run: () => {
        desk.show({ kind: 'approve' })
      },
    })
    if (page.mayReadCopy) outline.push({ key: 'read', label: intl.formatMessage(mn.readFinal), run: read(draftTitle) })
  } else {
    if (page.mayReadCopy)
      primary.push({ key: 'read', label: intl.formatMessage(mn.readMinutes), run: read(draftTitle) })
    if (page.mayComment) {
      outline.push({
        key: 'suggest',
        label: intl.formatMessage(mn.suggestCorrection),
        run: () => {
          desk.show({ kind: 'suggest' })
        },
      })
      if (!page.answered) {
        outline.push({
          key: 'none',
          label: intl.formatMessage(mn.noComments),
          run: () => {
            desk.show({ kind: 'none' })
          },
        })
      }
    }
  }

  const button = (a: Act, variant: 'default' | 'outline') => {
    const props = {
      key: a.key,
      variant: a.tone ?? variant,
      size: phone ? ('room' as const) : ('default' as const),
      className: phone ? 'flex-1' : undefined,
      disabled: a.disabled,
      'aria-describedby': a.describedBy,
    }
    return a.editor ? (
      <Button
        {...props}
        render={<Link to="/meetings/$meetingId/minutes/edit" params={{ meetingId: page.meetingId }} />}
      >
        {a.label}
      </Button>
    ) : (
      <Button {...props} onClick={a.run}>
        {a.label}
      </Button>
    )
  }
  const pick = (a: Act) => () => {
    if (a.editor) void navigate({ to: '/meetings/$meetingId/minutes/edit', params: { meetingId: page.meetingId } })
    else a.run?.()
  }
  const menuItems = (acts: Act[]) =>
    acts.map((a) => (
      <Fragment key={a.key}>
        {a.last && acts.length > 1 ? <ResponsiveMenuSeparator /> : null}
        <ResponsiveMenuItem disabled={a.disabled} onSelect={pick(a)}>
          {a.label}
        </ResponsiveMenuItem>
      </Fragment>
    ))
  const menu = (acts: Act[]) =>
    acts.length ? (
      <ResponsiveMenu label={intl.formatMessage(mn.more)} size={phone ? 'room' : 'icon'} outline>
        {menuItems(acts)}
      </ResponsiveMenu>
    ) : null

  let parts: ReactNode[]
  if (phone) {
    const first = primary[0] ?? outline[0]
    const rest = [...primary, ...outline].filter((a) => a !== first).concat(more)
    parts = first ? [button(first, primary[0] ? 'default' : 'outline'), menu(rest)] : []
  } else {
    parts = [...outline.map((a) => button(a, 'outline')), ...primary.map((a) => button(a, 'default')), menu(more)]
  }
  if (!parts.some(Boolean)) return null
  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(mn.actions)}
      {...(phone ? { 'data-slot': 'decision-bar' } : {})}
      className={
        phone
          ? 'fixed inset-x-0 bottom-0 z-10 flex items-center gap-2 border-t bg-background px-4 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] print:hidden'
          : 'flex shrink-0 flex-wrap items-center gap-2 print:hidden'
      }
    >
      {parts}
    </div>
  )
}

/** The dialogs and copy viewers the page's actions open. */
export function DeskDialogs({ desk, page, items }: { desk: Desk; page: Minutes; items: MinutesItem[] }) {
  const intl = useIntl()
  const open = desk.open
  if (!open) return null
  const { close, done, requested } = desk
  switch (open.kind) {
    case 'remake':
      return <RemakeDialog page={page} onDone={requested} onClose={close} />
    case 'fill':
      return <FillDialog page={page} item={open.item} restore={open.restore} onDone={requested} onClose={close} />
    case 'send':
      return (
        <SendDialog
          page={page}
          onDone={done}
          onClose={close}
          onNoReviewer={() => {
            desk.show({ kind: 'circulate', noReviewer: true })
          }}
        />
      )
    case 'circulate':
      return <CirculateDialog page={page} noReviewer={open.noReviewer} onDone={done} onClose={close} />
    case 'behalf':
      return <OnBehalfDialog page={page} onDone={done} onClose={close} />
    case 'withdraw':
    case 'end':
      return <ReasonDialog page={page} kind={open.kind} onDone={done} onClose={close} />
    case 'approve':
      return (
        <AlertDialog
          open
          onOpenChange={(next) => {
            if (!next) close()
          }}
          title={intl.formatMessage(mn.approveConfirmTitle)}
          description={intl.formatMessage(mn.approveConfirmText)}
          confirmLabel={intl.formatMessage(mn.approve)}
          cancelLabel={intl.formatMessage(mn.cancel)}
          tone="approve"
          onConfirm={() => void desk.approve(page)}
        />
      )
    case 'deadline':
      return <DeadlineDialog page={page} onDone={done} onClose={close} />
    case 'ask':
      return <AskDialog page={page} items={items} onDone={done} onClose={close} />
    case 'copies':
      return (
        <CopyForDialog
          copies={page.copies}
          onShow={(copy) => {
            desk.show({ kind: 'copy', copy })
          }}
          onClose={close}
        />
      )
    case 'copy':
      return open.copy.readers[0] ? (
        <CopyViewer
          meetingId={page.meetingId}
          source={{ kind: 'preview', userId: open.copy.readers[0].id }}
          title={`${intl.formatMessage(mnv.copyOf, {
            names: intl.formatList(
              open.copy.readers.map((r) => r.name),
              { type: 'conjunction' },
            ),
          })} — ${copyLabel(intl, open.copy)}`}
          onClose={close}
        />
      ) : null
    case 'read':
      return <CopyViewer meetingId={page.meetingId} source={open.source} title={open.title} onClose={close} />
    case 'none':
      return (
        <NoCommentsDialog
          page={page}
          onDone={() => {
            done(`${intl.formatMessage(mn.noCommentsSent)} ${intl.formatMessage(mn.laterSuggestion)}`)
          }}
          onClose={close}
        />
      )
    case 'suggest':
      return (
        <SuggestDialog
          page={page}
          items={items}
          onDone={() => {
            done(intl.formatMessage(mn.suggestionSent))
          }}
          onClose={close}
        />
      )
  }
}
