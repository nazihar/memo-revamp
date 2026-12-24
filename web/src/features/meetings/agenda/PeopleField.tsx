import { Plus, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useIntl } from 'react-intl'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { useDirectorySearch } from '@/features/org/directory-search'
import { bmr } from './builder-messages'
import { ap, apv } from './messages'
import { matches } from './suggest'
import { Matched, SuggestInput, type Suggestion } from './SuggestInput'
import type { Person } from './useAgenda'

/** Someone named in the field: a person of the organisation, or (without [userId]) a name typed in. */
export interface Named {
  key: string
  userId?: string
  name: string
}

const bold = (chunks: ReactNode[]) => <strong className="font-semibold">{chunks}</strong>

interface PeopleFieldProps {
  label: string
  hint?: string
  error?: string | undefined
  people: Named[]
  onChange: (next: Named[]) => void
  placeholder: string
  /** The most it takes; the field goes once they are there. */
  max?: number
  required?: boolean
}

/**
 * People as chips, with one field to add another (feature updates, item 30): "Who presents it" and the others attending
 * search the organisation's directory; with [typed], a name that is nobody's there can be added as it is written.
 */
export function DirectoryField({ typed = false, ...props }: PeopleFieldProps & { typed?: boolean }) {
  const intl = useIntl()
  const [text, setText] = useState('')
  const { options, status } = useDirectorySearch('user', text)
  const known = new Set(props.people.map((p) => p.userId))
  const name = text.trim()
  const add = (person: Named) => {
    setText('')
    props.onChange([...props.people, person])
  }
  const suggestions: Suggestion[] = [
    ...options
      .filter((o) => !known.has(o.value))
      .map((o) => ({
        key: o.value,
        name: o.label,
        label: <Matched text={o.label} typed={text} />,
        detail: o.detail,
        onPick: () => {
          add({ key: o.value, userId: o.value, name: o.label })
        },
      })),
    ...(typed && name.length >= 2 && !props.people.some((p) => p.name === name)
      ? [
          {
            key: 'typed',
            name,
            label: intl.formatMessage(bmr.addName, { name, b: bold }),
            icon: <Plus aria-hidden="true" />,
            onPick: () => {
              add({ key: `name-${name}`, name })
            },
          },
        ]
      : []),
  ]
  return (
    <ChipsField {...props} text={text} onText={setText} suggestions={suggestions} status={name ? status : undefined} />
  )
}

/** People as chips, chosen among [audience] (the people at the meeting): "Only these people". */
export function AudienceField({ audience, ...props }: PeopleFieldProps & { audience: Person[] }) {
  const [text, setText] = useState('')
  const intl = useIntl()
  const known = new Set(props.people.map((p) => p.userId))
  const found = audience.filter((p) => !known.has(p.id) && matches(p.name, text))
  const suggestions = found.map((p) => ({
    key: p.id,
    name: p.name,
    label: <Matched text={p.name} typed={text} />,
    onPick: () => {
      setText('')
      props.onChange([...props.people, { key: p.id, userId: p.id, name: p.name }])
    },
  }))
  return (
    <ChipsField
      {...props}
      text={text}
      onText={setText}
      suggestions={suggestions}
      status={text.trim() && !found.length ? intl.formatMessage(ap.noPeopleFound) : undefined}
    />
  )
}

function ChipsField({
  label,
  hint,
  error,
  people,
  onChange,
  placeholder,
  max,
  required = false,
  text,
  onText,
  suggestions,
  status,
}: PeopleFieldProps & {
  text: string
  onText: (text: string) => void
  suggestions: Suggestion[]
  status: string | undefined
}) {
  const intl = useIntl()
  const full = max !== undefined && people.length >= max
  const chips = people.length ? (
    <ul className="contents">
      {people.map((p) => (
        <li key={p.key} className="flex min-w-0 items-center gap-0.5 rounded-sm bg-secondary ps-2 text-sm">
          <span dir="auto" className="truncate">
            {p.name}
          </span>
          <Button
            variant="ghost"
            size="icon-sm"
            className="size-6 touch:size-9 touch:min-w-9"
            aria-label={intl.formatMessage(apv.removePerson, { name: p.name })}
            onClick={() => {
              onChange(people.filter((x) => x.key !== p.key))
            }}
          >
            <X aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  ) : (
    false
  )
  return (
    <Field label={label} hint={hint} error={error} required={required}>
      {(control) =>
        full ? (
          <div className="flex min-h-8 flex-wrap items-center gap-1.5 rounded-md border border-input px-2 py-1">
            {chips}
          </div>
        ) : (
          <SuggestInput
            control={control}
            value={text}
            onValueChange={onText}
            suggestions={suggestions}
            status={status}
            markFirst
            placeholder={people.length ? undefined : placeholder}
            before={chips}
          />
        )
      }
    </Field>
  )
}
