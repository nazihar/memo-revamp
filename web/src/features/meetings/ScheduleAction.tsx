import { CalendarPlus } from 'lucide-react'
import { Link } from '@tanstack/react-router'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { mm } from './messages'

/**
 * "Schedule a meeting" on Meetings, for everyone (memo-meeting board 1, ADR-0085): the page opens without a committee,
 * and a committee's secretary chooses it there.
 */
export function ScheduleAction() {
  const intl = useIntl()
  return (
    <Button render={<Link to="/meetings/new" />}>
      <CalendarPlus aria-hidden="true" />
      {intl.formatMessage(mm.schedule)}
    </Button>
  )
}
