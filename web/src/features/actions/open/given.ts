import { useQuery } from '@tanstack/react-query'
import { useIntl } from 'react-intl'
import { getGivenActionsOptions } from '@/api/generated/@tanstack/react-query.gen'
import type { ActionSummary, GivenActionsResponse } from '@/api/generated/types.gen'
import { om } from './messages'

/** The actions given at a meeting without a committee, as the reader may see them: the others are not mentioned. */
export function useGivenActions(meetingId: string, enabled: boolean): GivenActionsResponse | undefined {
  return useQuery({ ...getGivenActionsOptions({ path: { meetingId } }), enabled }).data
}

/** "1 action, open": how many the reader sees, and how many of them are still to be closed. */
export function useActionsCount(): (actions: ActionSummary[]) => string | undefined {
  const intl = useIntl()
  return (actions) => {
    const count = actions.length
    const open = actions.filter((a) => a.status !== 'CLOSED' && a.status !== 'CANCELLED').length
    if (count === 0) return undefined
    return intl.formatMessage(open === count ? om.countOpen : open === 0 ? om.countClosed : om.countSome, {
      count,
      open,
    })
  }
}
