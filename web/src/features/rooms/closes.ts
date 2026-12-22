import type { IntlShape } from 'react-intl'
import type { MyRoomResponse } from '@/api/generated/types.gen'
import { cityOf } from '@/features/meetings/time'
import { trv } from './to-review-messages'
import { shortWhen } from './words'

/** "Thu 26 Nov, 17:00 Dhaka time": when a room closes, on its own clock with its city (review S14), as on its page. */
export function roomCloses(intl: IntlShape, room: Pick<MyRoomResponse, 'closesAt' | 'timeZone'>): string {
  return intl.formatMessage(trv.cityTime, {
    when: shortWhen(intl, room.closesAt, room.timeZone),
    city: cityOf(room.timeZone),
  })
}
