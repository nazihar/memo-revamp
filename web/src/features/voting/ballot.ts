import type { BallotRequest, VoteResponse } from '@/api/generated/types.gen'
import type { Choice } from './data'

/** The choice's name and the pad together, in characters: FOR with 13, AGAINST or ABSTAIN with 9. */
export const BALLOT_WIDTH = 16

/**
 * A ballot's body: one shape and one length whatever the choice, so a secret ballot's request does not tell its choice
 * by its size (review of PR #407, SR6). The server needs the pad on a secret ballot (else 422 `pad` `SHAPE`) and ignores
 * it on an open one; it is sent on both, so the two look the same as well.
 */
export function ballotBody(choice: Choice): BallotRequest & { pad: string } {
  return { choice, pad: 'x'.repeat(BALLOT_WIDTH - choice.length) }
}

/** Whether [vote]'s answers were given in writing and are signed: never a secret ballot's (ADR-0084). */
export function inWriting(vote: Pick<VoteResponse, 'form' | 'secret'>): boolean {
  return !vote.secret && (vote.form === 'CIRCULAR_RESOLUTION' || vote.form === 'WRITTEN_CONSENT')
}
