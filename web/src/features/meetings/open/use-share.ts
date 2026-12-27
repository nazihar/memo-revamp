import { useIntl } from 'react-intl'
import { shareMeetingAgreed } from '@/api/generated/sdk.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { ifMatch } from '../shared'
import { om } from './messages'
import { useStep } from './use-step'

/** "Share what was agreed": in the banner, or at a phone's foot. A refusal in words goes to [onRefused]. */
export function useShare(m: MeetingResponse, onRefused: (refusal: string | undefined) => void) {
  const intl = useIntl()
  const { run, busy } = useStep()
  const share = async () => {
    onRefused(undefined)
    onRefused(
      await run(
        () => shareMeetingAgreed({ path: { meetingId: m.id }, headers: ifMatch(m), throwOnError: true }),
        intl.formatMessage(om.shared),
      ),
    )
  }
  return { share, busy }
}
