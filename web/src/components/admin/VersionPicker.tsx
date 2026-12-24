// The version picker and the state badge of the versioned-editor shell (redesign E07 T1, Rules §9).
import { useIntl } from 'react-intl'
import { Badge } from '@/components/ui/badge'
import { ComboboxSelect } from '@/components/ui/combobox'
import { adminKitMessages as m, adminKitValues as mv } from './admin-kit-messages'
import { versionStateLabel, versionTones, type VersionState } from './version-model'

/** Where the version shown stands: the one badge beside the page's title (`data-version` names the version for tests). */
export function VersionStateBadge({
  number,
  state,
  suffix,
}: {
  number?: number
  state: VersionState
  suffix?: string
}) {
  const intl = useIntl()
  const label = versionStateLabel(intl, state)
  return (
    <span data-slot="version-state" data-version={number} className="inline-flex">
      <Badge tone={versionTones[state]}>
        {suffix ? intl.formatMessage(mv.stateWithSuffix, { state: label, suffix }) : label}
      </Badge>
    </span>
  )
}

/**
 * The version picker in the editors' header: a Combobox (a type's versions grow with every change, E02 design §5) of
 * "Version 5", its state under it in the list (the one shown has its state beside the title). The page puts the choice in
 * its address (`?version=`), so a reload and a link keep it.
 */
export function VersionPicker({
  versions,
  selected,
  onSelect,
}: {
  versions: readonly { number: number; state: VersionState }[]
  selected: number
  onSelect: (number: number) => void
}) {
  const intl = useIntl()
  return (
    <ComboboxSelect
      aria-label={intl.formatMessage(m.versionLabel)}
      className="w-36"
      value={String(selected)}
      onValueChange={(next) => {
        if (next !== null && Number(next) !== selected) onSelect(Number(next))
      }}
      options={versions.map((v) => ({
        value: String(v.number),
        label: intl.formatMessage(mv.versionNumber, { number: v.number }),
        detail: versionStateLabel(intl, v.state),
      }))}
      searchLabel={intl.formatMessage(m.searchVersions)}
      emptyText={intl.formatMessage(m.noVersions)}
    />
  )
}
