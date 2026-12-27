import { Users } from 'lucide-react'
import { useIntl } from 'react-intl'
import { useFieldError } from '@/components/ui/form'
import type { Picked } from '@/features/org/PeoplePicker'
import { useTerms } from '@/features/terms/terms'
import { DirectoryField } from '../agenda/PeopleField'
import { mm } from '../messages'
import type { ScheduleForm } from './form'
import { sm, smv } from './messages'

/** The people asked, as chips with one field to add another: everyone invited, or a committee meeting's [guests]. */
export function PeopleToInvite({ form, guests = false }: { form: ScheduleForm; guests?: boolean }) {
  return (
    <form.AppField name="guests">
      {(field) => (
        <People
          guests={guests}
          people={field.state.value}
          onChange={(next) => {
            field.handleChange(next)
          }}
        />
      )}
    </form.AppField>
  )
}

/** Inside the form's field, whose error it shows. */
function People({
  guests,
  people,
  onChange,
}: {
  guests: boolean
  people: Picked[]
  onChange: (next: Picked[]) => void
}) {
  const intl = useIntl()
  const error = useFieldError()
  return (
    <DirectoryField
      label={intl.formatMessage(guests ? mm.guests : sm.invited)}
      hint={intl.formatMessage(guests ? mm.guestsHint : sm.invitedHint)}
      placeholder={intl.formatMessage(guests ? sm.addGuest : sm.addAnyone)}
      error={error}
      people={people.map((p) => ({ key: p.id, userId: p.id, name: p.label }))}
      onChange={(next) => {
        onChange(next.flatMap((p) => (p.userId ? [{ id: p.userId, label: p.name }] : [])))
      }}
    />
  )
}

/** The committee's members come by themselves. */
export function MembersLine({ count }: { count: number }) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <p className="flex flex-wrap items-center gap-x-2 rounded-md border px-3 py-2 text-sm">
      <Users aria-hidden="true" className="size-4 text-muted-foreground" />
      {intl.formatMessage(smv.members, { ...terms, count })}
      <span className="text-xs text-muted-foreground">{intl.formatMessage(sm.addedAutomatically)}</span>
    </p>
  )
}
