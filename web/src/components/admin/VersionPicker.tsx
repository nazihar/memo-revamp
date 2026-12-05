// The version picker and the state badge of the versioned-editor shell (redesign E07 T1, Rules §9).
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { ComboboxSelect } from '@/components/ui/combobox'
import { Field } from '@/components/ui/field'
import { cn } from '@/lib/utils'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'
import { versionStateLabel, versionTones, type VersionState } from './version-model'

export function VersionStateBadge({ state, suffix }: { state: VersionState; suffix?: string }) {
  const intl = useIntl()
  const label = versionStateLabel(intl, state)
  return (
    <Badge tone={versionTones[state]}>
      {suffix ? intl.formatMessage(mv.stateWithSuffix, { state: label, suffix }) : label}
    </Badge>
  )
}

/**
 * The version picker: a Combobox (a type's versions grow with every change, E02 design §5) of "Version 5 · In review".
 * The page puts the choice in its address (`?version=`), so a reload and a link keep it.
 */
export function VersionPicker({
  versions,
  selected,
  onSelect,
  className,
}: {
  versions: readonly { number: number; state: VersionState }[]
  selected: number
  onSelect: (number: number) => void
  className?: string
}) {
  const intl = useIntl()
  return (
    <Field label={intl.formatMessage(m.versionLabel)} className={cn('w-65 max-sm:w-full', className)}>
      {(p) => (
        <ComboboxSelect
          {...p}
          value={String(selected)}
          onValueChange={(next) => {
            if (next !== null && Number(next) !== selected) onSelect(Number(next))
          }}
          options={versions.map((v) => ({
            value: String(v.number),
            label: intl.formatMessage(mv.version, { number: v.number, state: versionStateLabel(intl, v.state) }),
          }))}
          searchLabel={intl.formatMessage(m.searchVersions)}
          emptyText={intl.formatMessage(m.noVersions)}
        />
      )}
    </Field>
  )
}
