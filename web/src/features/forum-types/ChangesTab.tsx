import type { Ref } from 'react'
import { useIntl } from 'react-intl'
import { ChangesTable } from '@/components/admin/ChangesTable'
import { useTerms } from '@/features/terms/terms'
import { versionChanges, type Change } from './changes'
import { WhoThisAffects } from './impact'
import type { useTypeImpact } from './impact-query'
import { ft, fti, ftwv } from './messages'

/**
 * The Changes tab (flow J7; redesign E09 T12, design §4.8) on the kit's `ChangesTable`: each change with its value in
 * version [against] and in this one. A draft or a version in review is compared with the published version, a
 * published or retired one with the version before (as memo types). A draft or a version in review opens with "Who
 * this affects" ([impact], redesign E11 T8), then "What changes".
 */
export function ChangesTab({
  number,
  against,
  changes,
  impact,
  unsaved = false,
  impactRef,
}: {
  number: number
  against: number | undefined
  changes: readonly Change[]
  /** The draft's impact, for a draft or a version in review. */
  impact?: ReturnType<typeof useTypeImpact> | undefined
  unsaved?: boolean
  impactRef?: Ref<HTMLHeadingElement>
}) {
  const intl = useIntl()
  const terms = useTerms()
  return (
    <div className="flex flex-col gap-3">
      {impact ? (
        <>
          <WhoThisAffects impact={impact} unsaved={unsaved} {...(impactRef ? { headingRef: impactRef } : {})} />
          <h3 className="mt-3 text-base font-semibold">{intl.formatMessage(fti.whatChanges, terms)}</h3>
        </>
      ) : null}
      {against === undefined ? null : (
        <p className="text-sm text-muted-foreground">{intl.formatMessage(ftwv.changesLead, { number, against })}</p>
      )}
      <ChangesTable changes={versionChanges(changes)} against={against} first={intl.formatMessage(ft.changesFirst)} />
    </div>
  )
}
