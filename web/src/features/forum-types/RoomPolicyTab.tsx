import { ReadOnlyFieldset } from '@/components/admin/read-only'
import { useIntl, type IntlShape } from 'react-intl'
import { NumberInput } from './NumberInput'
import { rpm, rpv } from './room-policy-messages'
import { shownNumber, typedNumber, type TypeSettings } from './settings'
import { Echo, Row, Section, Tick } from './VotingTab'

type Rooms = TypeSettings['rooms']

/** "Mon 23 Nov at 10:00": a moment of the example in the reader's own clock. */
function at(intl: IntlShape, when: Date): string {
  const day = intl.formatDate(when, { weekday: 'short', day: 'numeric', month: 'short' })
  const time = intl.formatTime(when, { hour: '2-digit', minute: '2-digit' })
  return `${day}, ${time}`
}

/**
 * The example under the rules (board R6): a room opened now to close three days later at 17:00 (or sooner, when the
 * longest stay is shorter), when its reminder goes, and how far it can be extended.
 */
function example(intl: IntlShape, rooms: Rooms, now = new Date()): string {
  const days = Math.max(1, shownNumber(rooms.maxDays) ?? 1)
  const closes = new Date(now)
  closes.setDate(closes.getDate() + Math.min(3, days))
  closes.setHours(17, 0, 0, 0)
  const hours = shownNumber(rooms.reminderHours) ?? 0
  const reminds = new Date(closes.getTime() - hours * 3_600_000)
  const latest = new Date(now.getTime() + days * 86_400_000)
  return intl.formatMessage(rpv.example, {
    opened: at(intl, now),
    closes: at(intl, closes),
    reminds: at(intl, reminds),
    latest: at(intl, latest),
    reminder: hours > 0 && reminds > now ? 'yes' : 'no',
  })
}

/**
 * The committee type's Review rooms tab (Phase 5 E09 T6, board R6; ADR-0083): the longest a room stays open, the
 * reminder before it closes and whether signing off needs a fresh second factor, read back in words with an example.
 * Read-only unless the version is a draft ([onChange] set).
 */
export function RoomPolicyTab({
  rooms,
  onChange,
  errors,
}: {
  rooms: Rooms
  onChange?: ((rooms: Rooms) => void) | undefined
  errors: Record<string, string>
}) {
  const intl = useIntl()
  const off = !onChange
  const set = (next: Partial<Rooms>) => onChange?.({ ...rooms, ...next })
  const days = shownNumber(rooms.maxDays)
  const hours = shownNumber(rooms.reminderHours)
  return (
    <div className="flex max-w-[900px] flex-col gap-2.5">
      <ReadOnlyFieldset className="flex flex-col gap-5">
        <legend className="sr-only">{intl.formatMessage(rpm.tab)}</legend>
        <Section title={intl.formatMessage(rpm.title)} lead={intl.formatMessage(rpm.lead)} first>
          <Row
            label={intl.formatMessage(rpm.maxDays)}
            hint={intl.formatMessage(rpm.maxDaysHint)}
            error={errors['rooms/maxDays']}
          >
            {() => (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <NumberInput
                  className="w-[72px]"
                  aria-label={intl.formatMessage(rpm.days)}
                  aria-invalid={errors['rooms/maxDays'] ? true : undefined}
                  disabled={off}
                  value={days}
                  onChange={(v) => {
                    set({ maxDays: typedNumber(v) })
                  }}
                />
                <span>{intl.formatMessage(rpm.maxDaysAfter)}</span>
              </div>
            )}
          </Row>
          <Row
            label={intl.formatMessage(rpm.reminder)}
            hint={intl.formatMessage(rpm.reminderHint)}
            error={errors['rooms/reminderHours']}
          >
            {() => (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <NumberInput
                  className="w-[72px]"
                  aria-label={intl.formatMessage(rpm.hours)}
                  aria-invalid={errors['rooms/reminderHours'] ? true : undefined}
                  disabled={off}
                  value={hours}
                  onChange={(v) => {
                    set({ reminderHours: typedNumber(v) })
                  }}
                />
                <span>{intl.formatMessage(rpm.reminderBefore)}</span>
              </div>
            )}
          </Row>
          <Row label={intl.formatMessage(rpm.stepUp)}>
            {() => (
              <Tick
                checked={rooms.stepUpToSignOff}
                disabled={off}
                label={intl.formatMessage(rpm.stepUpCheck)}
                hint={intl.formatMessage(rpm.stepUpHint)}
                onChange={(stepUpToSignOff) => {
                  set({ stepUpToSignOff })
                }}
              />
            )}
          </Row>
          <Echo
            text={intl.formatMessage(rpv.inWords, {
              days: days ?? 0,
              hours: hours ?? 0,
              stepUp: rooms.stepUpToSignOff ? 'yes' : 'no',
            })}
          />
          <p className="text-meta text-muted-foreground">{example(intl, rooms)}</p>
        </Section>
      </ReadOnlyFieldset>
      <p className="text-meta text-muted-foreground">{intl.formatMessage(rpm.keeps)}</p>
    </div>
  )
}
