import { useSelector } from '@tanstack/react-form'
import { Info } from 'lucide-react'
import { useIntl } from 'react-intl'
import { handOverMeeting } from '@/api/generated/sdk.gen'
import type { MeetingResponse } from '@/api/generated/types.gen'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { required, useAppForm } from '@/components/ui/form'
import { FormDialog } from '@/components/ui/form-dialog'
import { ifMatch, meetingName } from '../shared'
import { whenIn } from '../time'
import { om, omv } from './messages'
import { useStep } from './use-step'

/** "Hand the meeting over" (board 7): someone already invited organises it from now on; the organiser stays invited. */
export function HandOverDialog({ meeting: m, onClose }: { meeting: MeetingResponse; onClose: () => void }) {
  const intl = useIntl()
  const { run } = useStep()
  const form = useAppForm({ defaultValues: { userId: '' } })
  const chosen = useSelector(form.store, (s) => s.values.userId)
  const name = m.guests.find((g) => g.userId === chosen)?.name
  return (
    <FormDialog
      form={form}
      title={intl.formatMessage(om.handOver)}
      description={intl.formatMessage(omv.meetingOn, {
        name: meetingName(m),
        date: whenIn(intl, m, m.timeZone).date,
      })}
      submitLabel={intl.formatMessage(om.handOverSubmit)}
      waiting={!m.guests.length}
      onSubmit={async ({ userId }) => {
        const refused = await run(
          () =>
            handOverMeeting({ path: { meetingId: m.id }, headers: ifMatch(m), body: { userId }, throwOnError: true }),
          intl.formatMessage(om.handedOver),
        )
        if (refused === undefined) onClose()
        return refused
      }}
      onClose={onClose}
    >
      {m.guests.length ? (
        <form.AppField name="userId" validators={{ onDynamic: required }}>
          {(field) => (
            <field.ComboboxField
              label={intl.formatMessage(om.newOrganiser)}
              hint={intl.formatMessage(om.newOrganiserHint)}
              required
              options={m.guests.map((g) => ({ value: g.userId, label: g.name }))}
              searchLabel={intl.formatMessage(om.searchPeople)}
              emptyText={intl.formatMessage(om.noPeople)}
            />
          )}
        </form.AppField>
      ) : (
        <p className="text-sm">{intl.formatMessage(om.handOverNobody)}</p>
      )}
      {name ? (
        <Alert role="note">
          <Info aria-hidden="true" />
          <AlertDescription className="text-foreground">
            {intl.formatMessage(omv.handOverNote, { name })}
          </AlertDescription>
        </Alert>
      ) : null}
    </FormDialog>
  )
}
