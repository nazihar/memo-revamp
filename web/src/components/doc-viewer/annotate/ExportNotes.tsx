import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, Download, Trash2, User, X } from 'lucide-react'
import { useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useIntl } from 'react-intl'
import {
  getAnnotatedBookCopyOptions,
  getAnnotatedBookCopyQueryKey,
  prepareAnnotatedBookCopyMutation,
} from '@/api/generated/@tanstack/react-query.gen'
import type { AnnotatedCopyResponse } from '@/api/generated/types.gen'
import { isProblem } from '@/api/http'
import { Button } from '@/components/ui/button'
import { FormDialog } from '@/components/ui/form-dialog'
import type { Refusal } from '@/components/ui/form'
import { ToastContext } from '@/components/ui/toast-context'
import { cn } from '@/lib/utils'
import { an, anv } from './annotate-messages'
import { annotatedUrl, bandOf, EXPORT_POLL_MS } from './shared-notes'

/**
 * Download with my notes (Phase 5 E04 T6, board A6), for a copy whose policy allows downloading: the dialog that starts
 * the preparation (a background job, E04 T4), then a band under the viewer's bar: "Preparing your copy with notes…",
 * "Your copy with notes is ready." with Download, "The prepared file was deleted after an hour." with Prepare it again,
 * or "Your copy with notes could not be prepared." with Try again. No bell notice: a reader who leaves before it is
 * ready prepares it again (owner's answer 8).
 */
export function ExportNotes({
  meetingId,
  copyId,
  revision,
  notes,
  asked,
  bandSlot,
  phone,
  onAsked,
  onTrouble,
}: {
  meetingId: string
  copyId: string
  revision: number
  /** The reader's own notes placed in this copy (the dialog says how many). */
  notes: number
  /** The dialog is open. */
  asked: boolean
  /** The band's place, under the viewer's bar. */
  bandSlot: HTMLElement | null
  phone: boolean
  onAsked: (open: boolean) => void
  onTrouble: (status: number) => void
}) {
  const intl = useIntl()
  const toast = useContext(ToastContext)
  const client = useQueryClient()
  const options = getAnnotatedBookCopyOptions({ path: { meetingId, copyId } })
  const [followed, setFollowed] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const status = useQuery({
    ...options,
    retry: false,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data?.state === 'PREPARING' ? EXPORT_POLL_MS : false),
  })
  const prepare = useMutation(prepareAnnotatedBookCopyMutation())
  const state = status.data
  if (!followed && (state?.state === 'PREPARING' || state?.state === 'READY')) setFollowed(true)
  const band = dismissed ? undefined : bandOf(state, followed)

  const start = async (): Promise<Refusal | undefined> => {
    try {
      const started = await prepare.mutateAsync({ path: { meetingId, copyId } })
      client.setQueryData(options.queryKey, started)
      setFollowed(true)
      setDismissed(false)
      onAsked(false)
      toast?.show(intl.formatMessage(an.exportStarted))
      return undefined
    } catch (error) {
      const code = isProblem(error) ? error.status : undefined
      if (code === 429) return intl.formatMessage(an.exportTooMany)
      if (code === 403) return intl.formatMessage(an.exportNotAllowed)
      if (code === 401 || code === 404) {
        onAsked(false)
        onTrouble(code)
        return undefined
      }
      throw error
    }
  }

  const download = () => {
    const name = state?.name ?? `board-book-revision-${String(revision)}-notes.pdf`
    const link = document.createElement('a')
    link.href = annotatedUrl(meetingId, copyId)
    link.download = name
    link.rel = 'noopener'
    document.body.append(link)
    link.click()
    link.remove()
    toast?.show(intl.formatMessage(anv.downloadingNotes, { file: name }))
    // Served once: it is gone now, and the band with it.
    client.setQueryData<AnnotatedCopyResponse>(options.queryKey, { state: 'DELETED', deletedBecause: 'DOWNLOADED' })
    void client.invalidateQueries({ queryKey: getAnnotatedBookCopyQueryKey({ path: { meetingId, copyId } }) })
  }

  const size = phone ? 'lg' : 'sm'
  const dismiss = (
    <Button
      variant="ghost"
      size={phone ? 'icon' : 'icon-sm'}
      aria-label={intl.formatMessage(an.dismiss)}
      onClick={() => {
        setDismissed(true)
      }}
    >
      <X aria-hidden="true" />
    </Button>
  )
  const line = (
    tone: 'info' | 'ok' | 'warn' | 'danger',
    icon: ReactNode,
    strong: string,
    more: ReactNode,
    action?: ReactNode,
  ) => (
    <div
      role="status"
      className={cn(
        'flex shrink-0 gap-x-3 gap-y-2 border-b px-3 py-2 text-sm sm:px-4',
        phone ? 'flex-col items-stretch' : 'items-center',
        tone === 'info' && 'border-info-border bg-info-bg',
        tone === 'ok' && 'border-status-ok-border bg-status-ok-bg',
        tone === 'warn' && 'border-status-warn-border bg-status-warn-bg',
        tone === 'danger' && 'border-status-danger-border bg-status-danger-bg',
      )}
    >
      <p className="flex flex-1 items-start gap-2">
        {icon}
        <span>
          <strong className="font-semibold">{strong}</strong> <span className="text-text-2">{more}</span>
        </span>
      </p>
      {action ? <span className="flex gap-2">{action}</span> : null}
    </div>
  )
  const again = (label: string) => (
    <Button
      variant="outline"
      size={size}
      onClick={() => {
        onAsked(true)
      }}
    >
      {label}
    </Button>
  )
  const bandNode =
    band === 'preparing'
      ? line(
          'info',
          <span
            aria-hidden="true"
            className="mt-0.5 size-3.5 shrink-0 animate-spin rounded-full border-2 border-info-border border-t-info-fg"
          />,
          intl.formatMessage(an.bandPreparing),
          intl.formatMessage(an.bandPreparingMore),
        )
      : band === 'ready'
        ? line(
            'ok',
            <CheckCircle2 aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-ok-fg" />,
            intl.formatMessage(an.bandReady),
            intl.formatMessage(anv.bandReadyMore, {
              file: state?.name ?? '',
              time: state?.expiresAt ? intl.formatTime(state.expiresAt, { hour: 'numeric', minute: '2-digit' }) : '',
            }),
            <Button size={size} onClick={download}>
              <Download aria-hidden="true" />
              {intl.formatMessage(an.download)}
            </Button>,
          )
        : band === 'expired'
          ? line(
              'warn',
              <Clock aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-warn-fg" />,
              intl.formatMessage(an.bandExpired),
              intl.formatMessage(an.bandExpiredMore),
              <>
                {again(intl.formatMessage(an.prepareAgain))}
                {dismiss}
              </>,
            )
          : band === 'failed'
            ? line(
                'danger',
                <AlertTriangle aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-status-danger-fg" />,
                intl.formatMessage(an.bandFailed),
                intl.formatMessage(an.bandFailedMore),
                <>
                  {again(intl.formatMessage(an.tryAgain))}
                  {dismiss}
                </>,
              )
            : null

  const point = (icon: ReactNode, text: string) => (
    <li className="flex items-start gap-2 text-sm">
      {icon}
      <span>{text}</span>
    </li>
  )
  const iconClass = 'mt-0.5 size-4 shrink-0 text-info-fg'

  return (
    <>
      {bandSlot && bandNode ? createPortal(bandNode, bandSlot) : null}
      {asked ? (
        <FormDialog
          title={intl.formatMessage(an.downloadWithNotes)}
          submitLabel={intl.formatMessage(an.prepare)}
          onSubmit={start}
          onClose={() => {
            onAsked(false)
          }}
        >
          <p className="text-sm">{intl.formatMessage(anv.exportLead, { revision, count: notes })}</p>
          <ul className="flex flex-col gap-1.5">
            {point(<User aria-hidden="true" className={iconClass} />, intl.formatMessage(an.exportName))}
            {point(<Clock aria-hidden="true" className={iconClass} />, intl.formatMessage(an.exportWait))}
            {point(<Trash2 aria-hidden="true" className={iconClass} />, intl.formatMessage(an.exportDeleted))}
          </ul>
          <p className="text-xs text-muted-foreground">{intl.formatMessage(an.exportOwnOnly)}</p>
        </FormDialog>
      ) : null}
    </>
  )
}
