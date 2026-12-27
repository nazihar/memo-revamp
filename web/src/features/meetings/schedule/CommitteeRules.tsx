import { useIntl } from 'react-intl'
import type { ForumPolicyResponse } from '@/api/generated/types.gen'
import { useTerms } from '@/features/terms/terms'
import { Group } from './Group'
import { sm, smt, smv } from './messages'

/** What a committee's meeting brings (board 2): shown as soon as the committee is chosen, so nobody is surprised later. */
export function CommitteeRules({ policy }: { policy: ForumPolicyResponse }) {
  const intl = useIntl()
  const terms = useTerms()
  const quorum = {
    needed: policy.quorumNeeded,
    basis: policy.quorumBasis,
    chair: policy.quorum.required?.some((roles) => roles.includes('CHAIR')) ? 'yes' : 'no',
  }
  const rules = [
    [sm.quorum, intl.formatMessage(policy.quorum.basis === 'SEATS' ? smv.quorumOfSeats : smv.quorumOf, quorum)],
    [sm.agenda, intl.formatMessage(policy.chairAgreesAgenda ? sm.chairAgrees : sm.secretarySends)],
    [sm.decisions, intl.formatMessage(sm.votes)],
    [sm.minutes, intl.formatMessage(sm.confirmed)],
  ] as const
  return (
    <Group title={intl.formatMessage(smt.rules, terms)}>
      <dl className="flex flex-col divide-y">
        {rules.map(([name, rule]) => (
          <div key={name.id} className="flex flex-wrap gap-x-4 gap-y-0.5 py-2 text-sm">
            <dt className="w-28 text-muted-foreground">{intl.formatMessage(name)}</dt>
            <dd className="min-w-0 flex-1">{rule}</dd>
          </div>
        ))}
      </dl>
    </Group>
  )
}
