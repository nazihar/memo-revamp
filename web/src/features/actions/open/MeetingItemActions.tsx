import { useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ListChecks, Plus } from 'lucide-react'
import { lazy, Suspense, useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { getGivenActionsQueryKey } from '@/api/generated/@tanstack/react-query.gen'
import { giveMeetingAction } from '@/api/generated/sdk.gen'
import type { GivenActionsResponse, MeetingResponse } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { useToast } from '@/components/ui/toast-context'
import { ownerWords } from '../words'
import { om } from './messages'

const GiveActionDialog = lazy(() =>
  import('./GiveActionDialog').then((module) => ({ default: module.GiveActionDialog })),
)

/**
 * The actions given on one item of a meeting without a committee (boards `memo-meeting/meetings` 5 and 6): under what was
 * agreed on it, each a row to the action's page. With [adding], for the organiser from the start of the meeting on, also
 * a heading and Add an action.
 */
export function MeetingItemActions({
  meeting: m,
  item,
  given,
  adding = false,
}: {
  meeting: Pick<MeetingResponse, 'id' | 'title'>
  item: { id: string; number?: string | null | undefined; title: string }
  given: GivenActionsResponse | undefined
  adding?: boolean
}) {
  const intl = useIntl()
  const toast = useToast()
  const queryClient = useQueryClient()
  const headingId = useId()
  const [open, setOpen] = useState(false)
  const rows = (given?.actions ?? []).filter((a) => a.itemId === item.id)
  const mayAdd = adding && given?.mayGive === true
  if (rows.length === 0 && !mayAdd) return null
  const path = { meetingId: m.id, itemId: item.id }
  return (
    <div
      className="flex flex-col gap-2"
      {...(mayAdd
        ? { role: 'group', 'aria-labelledby': headingId }
        : { role: 'group', 'aria-label': intl.formatMessage(om.cardTitle) })}
    >
      {mayAdd ? (
        <h3 id={headingId} className="text-sm font-medium">
          {intl.formatMessage(om.cardTitle)}
        </h3>
      ) : null}
      {rows.length ? (
        <ul className="flex flex-col gap-2">
          {rows.map((a) => (
            <li key={a.id}>
              <Link
                to="/actions/$actionId"
                params={{ actionId: a.id }}
                className="flex min-h-10 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md border bg-card px-3 py-2 text-sm hover:bg-hover touch:min-h-11"
              >
                <ListChecks aria-hidden="true" className="size-4 shrink-0" />
                <span dir="auto" className="min-w-0 flex-1 break-words">
                  {a.title}
                </span>
                <span className="text-xs text-muted-foreground max-sm:basis-full max-sm:ps-6">
                  {intl.formatMessage(om.cardLine, {
                    owner: ownerWords(intl, a.owner) ?? '',
                    date: a.dueDate
                      ? intl.formatDate(`${a.dueDate}T12:00:00Z`, { day: 'numeric', month: 'short', timeZone: 'UTC' })
                      : '',
                  })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {mayAdd ? (
        <Button
          variant="outline"
          className="w-fit touch:min-h-11"
          onClick={() => {
            setOpen(true)
          }}
        >
          <Plus aria-hidden="true" />
          {intl.formatMessage(om.add)}
        </Button>
      ) : null}
      {open ? (
        <Suspense fallback={null}>
          <GiveActionDialog
            from={intl.formatMessage(item.number ? om.fromMeetingItem : om.fromMeetingTitle, {
              meeting: m.title ?? '',
              number: item.number ?? '',
              item: item.title,
            })}
            notYet={intl.formatMessage(om.refusedNotStarted)}
            give={async (headers, body) => (await giveMeetingAction({ path, headers, body, throwOnError: true })).data}
            onClose={() => {
              setOpen(false)
            }}
            onGiven={(_, said) => {
              setOpen(false)
              void queryClient.invalidateQueries({ queryKey: getGivenActionsQueryKey({ path: { meetingId: m.id } }) })
              toast.show(said, 'success')
            }}
          />
        </Suspense>
      ) : null}
    </div>
  )
}
