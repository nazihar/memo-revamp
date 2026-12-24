import { CircleAlert, FileText, RotateCw, Upload, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { defineMessages, useIntl, type IntlShape, type MessageTag } from 'react-intl'
import { fileHeaders, postFile } from '@/api/upload'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { FileQueue, type LocalRefusal, type Placed, type QueuedFile, type Uploaded } from './file-queue'

const messages = defineMessages({
  drop: { id: 'uploads.dropHint', defaultMessage: 'Choose files, or drop them on this area.' },
  list: { id: 'uploads.list', defaultMessage: 'Files being added' },
  waiting: { id: 'uploads.waiting', defaultMessage: 'Waiting' },
  checking: { id: 'uploads.checking', defaultMessage: 'Checking for viruses…' },
  failed: { id: 'uploads.failed', defaultMessage: 'Not added. It did not get through.' },
  refused: { id: 'uploads.refused', defaultMessage: 'Not added. This file was refused.' },
  wrongType: { id: 'uploads.wrongType', defaultMessage: 'Not added. This type of file is not taken here.' },
  empty: { id: 'uploads.empty', defaultMessage: 'Not added. The file is empty.' },
  noRoom: { id: 'uploads.noRoom', defaultMessage: 'Not added. The limit is reached.' },
  tryAgain: { id: 'uploads.tryAgain', defaultMessage: 'Try again' },
})

/** `<link>` takes a function that draws the words to press. */
const rich = defineMessages<{ dropLine: { link: MessageTag } }>({
  dropLine: {
    id: 'uploads.dropLine',
    defaultMessage: 'Drop files here, or <link>choose files</link>. Several at once is fine.',
  },
})

const valued = defineMessages<{
  sending: { percent: number }
  tooLarge: { size: string }
  because: { reason: string }
  progress: { name: string }
  retry: { name: string }
  dismiss: { name: string }
  done: { added: number; chosen: number }
  one: { name: string }
}>({
  sending: { id: 'uploads.sending', defaultMessage: 'Uploading · {percent, number}%' },
  tooLarge: { id: 'uploads.tooLarge', defaultMessage: 'Not added. Too large: at most {size}.' },
  because: { id: 'uploads.because', defaultMessage: 'Not added. {reason}' },
  progress: { id: 'uploads.progressNamed', defaultMessage: 'Uploading {name}' },
  retry: { id: 'uploads.retryNamed', defaultMessage: 'Try {name} again' },
  dismiss: { id: 'uploads.dismissNamed', defaultMessage: 'Take {name} off this list' },
  done: { id: 'uploads.added', defaultMessage: '{added, number} of {chosen, number} added' },
  one: { id: 'uploads.addedNamed', defaultMessage: '{name} was added.' },
})

const localRefusals: Record<Exclude<LocalRefusal, 'tooLarge'>, { id: string; defaultMessage: string }> = {
  wrongType: messages.wrongType,
  noRoom: messages.noRoom,
  empty: messages.empty,
}

/** What the line of a file says. */
function lineOf(intl: IntlShape, { state }: QueuedFile, maxBytes: number): string {
  switch (state.kind) {
    case 'waiting':
      return intl.formatMessage(messages.waiting)
    case 'sending':
      return intl.formatMessage(valued.sending, { percent: state.percent })
    case 'checking':
      return intl.formatMessage(messages.checking)
    case 'failed':
      return intl.formatMessage(messages.failed)
    case 'refused':
      if (state.local === 'tooLarge')
        return intl.formatMessage(valued.tooLarge, {
          size: intl.formatNumber(maxBytes / (1024 * 1024), {
            style: 'unit',
            unit: 'megabyte',
            maximumFractionDigits: 1,
          }),
        })
      if (state.local) return intl.formatMessage(localRefusals[state.local])
      return state.reason
        ? intl.formatMessage(valued.because, { reason: state.reason })
        : intl.formatMessage(messages.refused)
  }
}

/**
 * Several files at once (owner's update 27) for a declared purpose (ADR-0029), in the look of [FileUpload]: chosen
 * together or dropped on the area, sent three at a time, each with its own line until it is in the page's list. A file
 * too large, of the wrong type or over the limit is named before anything is sent; one the server refuses says why and
 * the others go on; one that did not get through has "Try again". Used where a page keeps a list of files; a single
 * document, a new version, a logo or a template stays [FileUpload].
 */
export function FilesUpload({
  label,
  hint,
  purpose,
  owner,
  accept,
  maxBytes,
  room,
  error,
  background = false,
  look = 'box',
  onUploaded,
  onBusy,
}: {
  label: string
  hint?: string
  purpose: string
  owner?: string
  accept: string
  maxBytes: number
  /** How many more files the page's list can take now. */
  room: number
  /** The form's problem with these files ("Required."), said under the area. */
  error?: string | undefined
  /** Files still waiting are sent after the control is gone (a tab left); without it they are dropped with the dialog. */
  background?: boolean
  /**
   * `line`, for a narrow panel (the item beside the agenda, item 30): one line, "Drop files here, or choose files", and
   * on phones, where nothing is dropped, a button with [label]'s words. [label] then names the control without showing.
   */
  look?: 'box' | 'line'
  /** Puts an uploaded file in the page's list, one at a time; answers a sentence when it cannot be used. */
  onUploaded: (uploaded: Uploaded) => Promise<Placed> | Placed
  /** Told when files start and stop being on their way, for a form that must not be sent meanwhile. */
  onBusy?: (busy: boolean) => void
}) {
  const intl = useIntl()
  const id = useId()
  const [dragging, setDragging] = useState(false)
  const [queue] = useState(
    () => new FileQueue({ send: () => Promise.reject(new Error('not ready')), place: () => undefined }),
  )
  const snapshot = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const busy = snapshot.active > 0

  // The page's list changes with every file that joins it, so the queue always calls the newest handlers.
  useEffect(() => {
    queue.use({
      send: (file, key, onProgress) => {
        const query = new URLSearchParams({ purpose, ...(owner ? { owner } : {}) })
        return postFile(`/api/v1/files?${query.toString()}`, fileHeaders(file, key), file, onProgress)
      },
      place: onUploaded,
    })
  })
  const busyRef = useRef(onBusy)
  useEffect(() => {
    busyRef.current = onBusy
  }, [onBusy])
  useEffect(() => {
    busyRef.current?.(busy)
  }, [busy])
  useEffect(
    () => () => {
      if (!background) queue.stop()
    },
    [queue, background],
  )
  // Closing the browser's tab would lose the files on their way.
  useEffect(() => {
    if (!busy) return
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault()
    }
    window.addEventListener('beforeunload', ask)
    return () => {
      window.removeEventListener('beforeunload', ask)
    }
  }, [busy])

  const take = (files: FileList | null) => {
    if (files) queue.add([...files], { accept, maxBytes, room })
  }
  const lines = snapshot.files
  const said =
    snapshot.chosen > 1
      ? intl.formatMessage(valued.done, { added: snapshot.added, chosen: snapshot.chosen })
      : snapshot.last
        ? intl.formatMessage(valued.one, { name: snapshot.last })
        : ''

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      {look === 'box' ? (
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
      ) : null}
      <div
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => {
          setDragging(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          take(e.dataTransfer.files)
        }}
        className={cn(
          'flex rounded-md border border-dashed',
          look === 'box'
            ? 'flex-col items-start gap-2 p-4'
            : 'relative justify-center bg-sidebar p-3 text-center text-meta text-muted-foreground focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring max-sm:border-solid max-sm:bg-card',
          dragging ? 'border-primary bg-accent' : error ? 'border-destructive' : 'border-input',
        )}
      >
        {look === 'box' ? (
          <span className="flex items-center gap-2 text-sm text-muted-foreground">
            <Upload aria-hidden="true" className="size-4" />
            {intl.formatMessage(messages.drop)}
          </span>
        ) : (
          // The control lies unseen over the whole line, so a press anywhere on it chooses files.
          <>
            <span className="max-sm:hidden">
              {intl.formatMessage(rich.dropLine, {
                link: (words) => <span className="text-foreground underline underline-offset-4">{words}</span>,
              })}
            </span>
            <span className="flex items-center gap-2 text-sm font-medium text-foreground sm:hidden">
              <Upload aria-hidden="true" className="size-4" />
              {label}
            </span>
          </>
        )}
        <input
          id={id}
          type="file"
          multiple
          accept={accept}
          aria-describedby={`${id}-hint ${id}-status`}
          aria-invalid={error ? true : undefined}
          {...(look === 'line' ? { 'aria-label': label } : {})}
          className={cn(
            look === 'line'
              ? 'absolute inset-0 size-full cursor-pointer opacity-0'
              : 'w-full min-w-0 text-sm file:me-3 file:rounded-md file:border file:border-input file:bg-card file:px-3 file:py-1.5',
          )}
          onChange={(e) => {
            take(e.target.files)
            e.target.value = ''
          }}
        />
      </div>
      {hint ? (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {lines.length > 0 ? (
        <ul aria-label={intl.formatMessage(messages.list)} className="flex flex-col divide-y rounded-md border">
          {lines.map((line) => (
            <FileLine
              key={line.key}
              line={line}
              text={lineOf(intl, line, maxBytes)}
              onRetry={() => {
                queue.retry(line.key)
              }}
              onDismiss={() => {
                queue.dismiss(line.key)
              }}
            />
          ))}
        </ul>
      ) : null}
      <p
        id={`${id}-status`}
        role="status"
        className={cn(
          error ? 'text-xs font-medium text-destructive' : 'text-sm text-muted-foreground',
          // One file that joined the list shows there; it is only read out.
          !error && lines.length === 0 && 'sr-only',
        )}
      >
        {error ?? said}
      </p>
    </div>
  )
}

/** One file on its way, or not added: its name, what is happening, and what can be done. */
function FileLine({
  line,
  text,
  onRetry,
  onDismiss,
}: {
  line: QueuedFile
  text: string
  onRetry: () => void
  onDismiss: () => void
}) {
  const intl = useIntl()
  const { state, file } = line
  const bad = state.kind === 'refused' || state.kind === 'failed'
  const Icon = bad ? CircleAlert : FileText
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2 text-sm">
      <Icon aria-hidden="true" className={cn('size-4 shrink-0', bad ? 'text-destructive' : 'text-muted-foreground')} />
      <span className="flex min-w-0 flex-[1_1_10rem] flex-col">
        <span dir="auto" className="truncate font-medium">
          {file.name}
        </span>
        {/* A refusal is read out as it happens; the progress is not, it would never stop. */}
        <span
          {...(bad ? { role: 'alert' } : {})}
          className={cn('text-xs', bad ? 'font-medium text-destructive' : 'text-muted-foreground')}
        >
          {text}
        </span>
      </span>
      {state.kind === 'sending' ? (
        <progress
          aria-label={intl.formatMessage(valued.progress, { name: file.name })}
          max={100}
          value={state.percent}
          className="h-1.5 w-24 overflow-hidden rounded-full bg-muted accent-primary"
        />
      ) : null}
      {bad ? (
        <span className="flex items-center gap-1">
          {state.kind === 'failed' ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label={intl.formatMessage(valued.retry, { name: file.name })}
              onClick={onRetry}
            >
              <RotateCw aria-hidden="true" />
              {intl.formatMessage(messages.tryAgain)}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={intl.formatMessage(valued.dismiss, { name: file.name })}
            onClick={onDismiss}
          >
            <X aria-hidden="true" />
          </Button>
        </span>
      ) : null}
    </li>
  )
}
