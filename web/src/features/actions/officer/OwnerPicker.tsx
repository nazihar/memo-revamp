import { X } from 'lucide-react'
import { useId, useState } from 'react'
import { useIntl } from 'react-intl'
import type { ActionPerson } from '@/api/generated/types.gen'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { PeoplePicker, type Picked } from '@/features/org/PeoplePicker'
import type { OwnerChoice } from './owner'
import { ao } from './messages'

/**
 * The owner (flow AJ2, design §1.3): "A person" or "A position" as two radios, then the directory's picker for
 * that kind; a position shows who holds it now. Anyone in the organisation may own an action, member or not.
 */
export function OwnerPicker({
  value,
  onChange,
  error,
  name = 'owner',
}: {
  value: OwnerChoice
  onChange: (next: OwnerChoice) => void
  error?: string | undefined
  name?: string
}) {
  const intl = useIntl()
  const pickerId = useId()
  const hintId = useId()
  const errorId = useId()
  const legendId = useId()
  return (
    <fieldset
      data-field={name}
      data-slot="field"
      data-invalid={error ? '' : undefined}
      className="flex flex-col gap-2"
      aria-describedby={hintId}
    >
      <legend id={legendId} className="mb-1 text-sm font-medium">
        {intl.formatMessage(ao.owner)}
      </legend>
      <RadioGroup
        aria-labelledby={legendId}
        value={value.kind}
        onValueChange={(kind) => {
          onChange({ kind: String(kind) === 'POSITION' ? 'POSITION' : 'PERSON' })
        }}
        className="flex flex-wrap gap-2"
      >
        {(['PERSON', 'POSITION'] as const).map((kind) => (
          <Label
            key={kind}
            className="cursor-pointer gap-3 rounded-md border px-3 py-2 font-normal has-[[data-checked]]:border-primary"
          >
            <RadioGroupItem value={kind} />
            {intl.formatMessage(kind === 'PERSON' ? ao.ownerPerson : ao.ownerPosition)}
          </Label>
        ))}
      </RadioGroup>
      <label htmlFor={pickerId} className="text-sm font-medium">
        {intl.formatMessage(ao.ownerWho)}
      </label>
      <div>
        <PeoplePicker
          key={value.kind}
          id={pickerId}
          kind={value.kind === 'PERSON' ? 'user' : 'position'}
          {...(value.picked ? { value: value.picked } : {})}
          onChange={(picked) => {
            onChange(picked ? { kind: value.kind, picked } : { kind: value.kind })
          }}
          invalid={Boolean(error)}
          describedBy={error ? errorId : undefined}
        />
      </div>
      {value.picked?.detail ? (
        <p className="text-sm">{intl.formatMessage(ao.ownerNow, { owner: value.picked.detail })}</p>
      ) : null}
      <p id={hintId} className="text-xs text-muted-foreground">
        {intl.formatMessage(ao.ownerHint)}
      </p>
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
    </fieldset>
  )
}

/**
 * The people also involved (flow AJ2): up to five, each with a "Remove {name}", added one at a time through the
 * directory's picker, and announced as they come and go.
 */
export function ContributorsField({
  value,
  onChange,
  error,
}: {
  value: ActionPerson[]
  onChange: (next: ActionPerson[]) => void
  error?: string | undefined
}) {
  const intl = useIntl()
  const pickerId = useId()
  const hintId = useId()
  const errorId = useId()
  const [picked, setPicked] = useState<Picked>()
  const [reset, setReset] = useState(0)
  const [said, setSaid] = useState('')
  const full = value.length >= 5
  const add = () => {
    if (!picked || value.some((p) => p.id === picked.id)) return
    onChange([...value, { id: picked.id, name: picked.label }])
    setSaid(intl.formatMessage(ao.contributorAdded, { name: picked.label }))
    setPicked(undefined)
    setReset((n) => n + 1)
  }
  return (
    <fieldset
      data-field="contributors"
      data-slot="field"
      data-invalid={error ? '' : undefined}
      className="flex flex-col gap-2"
      aria-describedby={hintId}
    >
      <legend className="mb-1 text-sm font-medium">
        {intl.formatMessage(ao.contributors)}
        <span className="ms-1 font-normal text-muted-foreground">{intl.formatMessage(ao.optional)}</span>
      </legend>
      {value.length ? (
        <ul className="flex flex-col gap-1">
          {value.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 rounded-md border py-1 ps-3 pe-1">
              <span>{p.name}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                aria-label={intl.formatMessage(ao.removePerson, { name: p.name })}
                onClick={() => {
                  onChange(value.filter((x) => x.id !== p.id))
                  setSaid(intl.formatMessage(ao.contributorRemoved, { name: p.name }))
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {full ? (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ao.contributorsFull)}</p>
      ) : (
        <div className="flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-[1_1_14rem]">
            <label htmlFor={pickerId} className="sr-only">
              {intl.formatMessage(ao.findPerson)}
            </label>
            <PeoplePicker
              key={reset}
              id={pickerId}
              kind="user"
              {...(picked ? { value: picked } : {})}
              onChange={setPicked}
              invalid={Boolean(error)}
              describedBy={error ? errorId : undefined}
            />
          </div>
          <Button type="button" variant="outline" disabled={!picked} onClick={add}>
            {intl.formatMessage(ao.addPerson)}
          </Button>
        </div>
      )}
      <p id={hintId} className="text-xs text-muted-foreground">
        {intl.formatMessage(ao.contributorsHint)}
      </p>
      {error ? (
        <p id={errorId} className="text-xs font-medium text-destructive">
          {error}
        </p>
      ) : null}
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </fieldset>
  )
}
