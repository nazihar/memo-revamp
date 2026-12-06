import { useIntl } from 'react-intl'
import { ChangesTable } from '@/components/admin/ChangesTable'
import { versionChanges, type Change } from './changes'
import { ft, ftwv } from './messages'

/**
 * The Changes tab (flow J7; redesign E09 T12, design §4.8) on the kit's `ChangesTable`: each change with its value in
 * version [against] and in this one. A draft or a version in review is compared with the published version, a
 * published or retired one with the version before (as memo types). No "Who this affects" aside (E11).
 */
export function ChangesTab({
  number,
  against,
  changes,
}: {
  number: number
  against: number | undefined
  changes: readonly Change[]
}) {
  const intl = useIntl()
  return (
    <div className="flex flex-col gap-3">
      {against === undefined ? null : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ftwv.changesLead, { number, against })}</p>
      )}
      <ChangesTable changes={versionChanges(changes)} against={against} first={intl.formatMessage(ft.changesFirst)} />
    </div>
  )
}
