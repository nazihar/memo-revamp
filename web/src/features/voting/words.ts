import type { IntlShape } from 'react-intl'
import type { VoteResponse } from '@/api/generated/types.gen'
import type { Names } from './data'
import { reasons, vm, vmv } from './messages'

/** The tone of a closed vote's result box: carried green, declined red, nothing decided amber (colour only on results). */
export type ResultTone = 'ok' | 'danger' | 'warn'

export function resultTone(vote: VoteResponse): ResultTone {
  const r = vote.result
  if (!r) return 'warn'
  if (r.outcome === 'CARRIED') return 'ok'
  return r.outcome === 'NOT_CARRIED' && vote.notCarried === 'REJECT' ? 'danger' : 'warn'
}

/** "Carried: 2 for, 1 against, 1 abstained." or "Carried on the chair’s casting vote: 2 for, 2 against." */
export function resultHead(intl: IntlShape, vote: VoteResponse): string {
  const r = vote.result
  if (!r) return ''
  if (r.casting === 'FOR' || r.casting === 'AGAINST') {
    return intl.formatMessage(vmv.resultCasting, { for: r.votesFor, against: r.votesAgainst, choice: r.casting })
  }
  return intl.formatMessage(vmv.resultHead, {
    outcome: r.outcome,
    for: r.votesFor,
    against: r.votesAgainst,
    abstain: r.votesAbstain,
  })
}

/** "2 of the 3 votes cast were needed; abstentions are not counted." or the casting vote's sentence. */
export function resultBasis(intl: IntlShape, vote: VoteResponse): string {
  const r = vote.result
  if (!r) return ''
  if (r.casting === 'FOR' || r.casting === 'AGAINST') return intl.formatMessage(vmv.castingBasis, { choice: r.casting })
  const base = vote.rule?.base ?? 'VOTES_CAST'
  return intl.formatMessage(vmv.basis, {
    needed: r.needed,
    base: r.base,
    kind: base,
    abstentions: base === 'VOTES_CAST' && vote.rule?.abstentionsInBase !== true ? 'uncounted' : 'none',
  })
}

/** "Karim Reza (for Rafiq Chowdhury)", or the name alone. */
export function personName(intl: IntlShape, names: Names, userId: string, forUserId?: string | null): string {
  const name = names(userId) ?? '—'
  const holder = forUserId ? names(forUserId) : undefined
  return holder ? intl.formatMessage(vmv.forWhom, { name, holder }) : name
}

/** An open ballot's names per choice after close ("For: Abdul Kader, Karim Reza (for Rafiq Chowdhury)"). */
export function resultNames(intl: IntlShape, vote: VoteResponse, names: Names): string[] {
  const ballots = vote.result?.ballots
  if (vote.secret || !ballots?.length) return []
  const lines: string[] = []
  const of = (choice: 'FOR' | 'AGAINST' | 'ABSTAIN') =>
    intl.formatList(
      ballots.filter((b) => b.choice === choice).map((b) => personName(intl, names, b.userId, b.forUserId)),
    )
  const forNames = of('FOR')
  const against = of('AGAINST')
  const abstain = of('ABSTAIN')
  if (forNames) lines.push(intl.formatMessage(vmv.namesFor, { names: forNames }))
  if (against) lines.push(intl.formatMessage(vmv.namesAgainst, { names: against }))
  if (abstain) lines.push(intl.formatMessage(vmv.namesAbstain, { names: abstain }))
  return lines
}

/** Why someone may not vote, as the panel lists them. */
export function reasonWords(intl: IntlShape, reason: keyof typeof reasons): string {
  return intl.formatMessage(reasons[reason])
}

/** "Cancelled at 09:51: Karim Reza declared an interest after voting.", or the officer's reason. */
export function cancelledLine(intl: IntlShape, vote: VoteResponse, names: Names, timeZone: string): string {
  const c = vote.cancelled
  if (!c) return ''
  const time = intl.formatTime(c.at, { timeStyle: 'short', timeZone })
  switch (c.kind) {
    case 'VOTER_DECLARED':
      return intl.formatMessage(vmv.cancelledDeclared, { time, name: names(c.declarant) ?? '—' })
    case 'BY_OFFICER':
      return c.reason
        ? intl.formatMessage(vmv.cancelledOfficer, { time, reason: c.reason })
        : intl.formatMessage(vmv.cancelledOfficerNoReason, { time })
    default:
      return intl.formatMessage(vmv.cancelledEnded, { time, kind: c.kind })
  }
}

/** The state's badge word. */
export function stateWord(intl: IntlShape, state: VoteResponse['state']): string {
  switch (state) {
    case 'PREPARED':
      return intl.formatMessage(vm.statePrepared)
    case 'OPEN':
      return intl.formatMessage(vm.stateOpen)
    case 'AWAITING_CASTING_VOTE':
      return intl.formatMessage(vm.stateTied)
    case 'CLOSED':
      return intl.formatMessage(vm.stateClosed)
    case 'CANCELLED':
      return intl.formatMessage(vm.stateCancelled)
  }
}

/** The state's badge tone. */
export function stateTone(state: VoteResponse['state']): 'neutral' | 'warn' | 'danger' {
  if (state === 'OPEN' || state === 'AWAITING_CASTING_VOTE') return 'warn'
  return state === 'CANCELLED' ? 'danger' : 'neutral'
}

/** "item 5" inside a sentence ("Vote on item 5", "The motion — item 5"); an item without a number by its title. */
export function itemWords(intl: IntlShape, item: { number?: string | null; title?: string | null }): string {
  return item.number ? intl.formatMessage(vmv.itemName, { number: item.number }) : (item.title ?? '')
}
