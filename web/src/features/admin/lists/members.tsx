// The members of a distribution list or a queue (redesign E07 T6 and T9; boards `DistributionLists` and `Queues`):
// chips in the list's row, and in the dialog a list of members, each with a line saying who holds a position now (or
// "Vacant") or a person's job title, then Person or Position, the directory picker and Add member. Holders and job
// titles come from the server only for a viewer who may read the directory (X8); without them the line says the kind.
import { BriefcaseBusiness, UserRound, X } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { RadioField } from '@/components/ui/radio-field'
import { cn } from '@/lib/utils'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import { memberMessages as m, memberValues as mv } from './lists-messages'
import { memberLine, type Member } from './member-line'

export type { Member } from './member-line'

function KindIcon({ kind }: { kind: Member['kind'] }) {
  const Icon = kind === 'position' ? BriefcaseBusiness : UserRound
  return <Icon aria-hidden="true" className="size-3.5 shrink-0 text-text-3" />
}

/** The first three members as chips, then "+N more" (the list's Members column). */
export function MemberChips({ members }: { members: readonly Member[] }) {
  const intl = useIntl()
  const shown = members.slice(0, 3)
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {shown.map((member) => (
        <span
          key={`${member.kind}:${member.id}`}
          className={cn(
            'inline-flex h-6 max-w-56 items-center gap-1 rounded-md border bg-muted px-2 text-xs text-text-2',
            member.vacant && 'border-status-warn-border',
          )}
        >
          <KindIcon kind={member.kind} />
          <span className="truncate">{member.name}</span>
        </span>
      ))}
      {members.length > shown.length ? (
        <span className="text-xs text-muted-foreground">
          {intl.formatMessage(mv.more, { count: members.length - shown.length })}
        </span>
      ) : null}
    </span>
  )
}

/**
 * The members in a dialog: the list with Remove on each, "No members yet.", the error under them, and the row that adds
 * one (Person or Position, the picker, Add member). A field of the dialog's form: `data-invalid` lets the form move the
 * focus to the picker when the list may not be empty.
 */
export function MembersField({
  members,
  onChange,
  error,
  hint,
}: {
  members: readonly Member[]
  onChange: (members: Member[]) => void
  error?: string | undefined
  hint?: string
}) {
  const intl = useIntl()
  const id = useId()
  const [kind, setKind] = useState<Member['kind']>('person')
  const [picked, setPicked] = useState<Picked>()
  const errorId = `${id}-error`

  const add = () => {
    if (!picked) return
    if (!members.some((x) => x.kind === kind && x.id === picked.id)) {
      onChange([...members, { kind, id: picked.id, name: picked.label, note: picked.detail }])
    }
    setPicked(undefined)
  }

  return (
    <fieldset
      data-slot="field"
      data-invalid={error ? '' : undefined}
      aria-describedby={error ? errorId : undefined}
      className="flex min-w-0 flex-col gap-2"
    >
      <legend className="mb-1.5 flex items-center gap-2 text-sm font-medium">
        {intl.formatMessage(m.members)}
        <span className="rounded-full bg-chip px-1.5 text-xs font-normal tabular-nums text-text-2">
          {intl.formatMessage(mv.count, { count: members.length })}
        </span>
      </legend>
      {members.length > 0 ? (
        <ul className="flex flex-col rounded-md border">
          {members.map((member) => (
            <li
              key={`${member.kind}:${member.id}`}
              className="flex items-center gap-2.5 border-t py-1.5 ps-3 pe-1 first:border-t-0"
            >
              <KindIcon kind={member.kind} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-medium">{member.name}</span>
                <span
                  className={cn('truncate text-xs', member.vacant ? 'text-status-warn-fg' : 'text-muted-foreground')}
                >
                  {memberLine(intl, member)}
                </span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={intl.formatMessage(mv.remove, { name: member.name })}
                onClick={() => {
                  onChange(members.filter((x) => x !== member))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="rounded-md border border-dashed px-3 py-2 text-sm text-muted-foreground">
          {intl.formatMessage(m.none)}
        </p>
      )}
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-end gap-2">
        <RadioField<Member['kind']>
          label={intl.formatMessage(m.kind)}
          inline
          value={kind}
          onValueChange={(next) => {
            setKind(next)
            setPicked(undefined)
          }}
          options={[
            { value: 'person', label: intl.formatMessage(m.person) },
            { value: 'position', label: intl.formatMessage(m.position) },
          ]}
          className="pb-2"
        />
        <Field label={intl.formatMessage(m.member)} className="min-w-56 flex-1">
          {(p) => (
            <PeoplePicker
              key={kind}
              id={p.id}
              describedBy={p['aria-describedby']}
              invalid={Boolean(error)}
              kind={kind === 'person' ? 'user' : 'position'}
              value={picked}
              onChange={setPicked}
            />
          )}
        </Field>
        <Button variant="outline" disabled={!picked} onClick={add}>
          {intl.formatMessage(m.add)}
        </Button>
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </fieldset>
  )
}
