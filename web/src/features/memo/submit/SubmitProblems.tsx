import { CircleAlert } from 'lucide-react'
import { cn } from '@/lib/utils'

/** What must be put right before the memo can be sent, beside the part it is about; read out as it appears. */
export function SubmitProblems({ messages, className }: { messages: readonly string[]; className?: string }) {
  if (messages.length === 0) return null
  return (
    <div
      role="alert"
      tabIndex={-1}
      data-submit-problem=""
      className={cn(
        'flex scroll-mt-20 items-start gap-2 rounded-md border border-status-danger-border bg-status-danger-bg px-3 py-2.5 text-sm text-status-danger-fg',
        className,
      )}
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      {messages.length === 1 ? (
        <p>{messages[0]}</p>
      ) : (
        <ul className="flex list-disc flex-col gap-0.5 ps-4">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
    </div>
  )
}
