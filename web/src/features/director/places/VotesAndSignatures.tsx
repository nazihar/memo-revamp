import { useIntl } from 'react-intl'
import { PageHeader } from '@/components/page/PageHeader'
import { LoadingState } from '@/components/page/States'
import { VotesWaiting } from '@/features/voting/VotesWaiting'
import { useVotesWaiting } from '@/features/voting/votes-waiting'
import { ToReview } from '@/features/rooms/ToReview'
import { useRoomsToReview } from '@/features/rooms/to-review'
import { CatalogueGate } from '@/i18n/CatalogueGate'
import { dm } from './messages'
import { useWaitingSignatures } from './reads'
import { Nothing, PlaceSection } from './Section'
import { SignatureRow } from './Waiting'

function Votes() {
  const intl = useIntl()
  const votes = useVotesWaiting()
  const signatures = useWaitingSignatures()
  const rooms = useRoomsToReview()
  const sigItems = signatures.data?.items ?? []
  const settled = votes.query.isSuccess && signatures.isSuccess && !rooms.isPending
  const nothing = settled && !votes.rows.length && !sigItems.length && !rooms.data?.rooms.length
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={intl.formatMessage(dm.votesTitle)}
        description={intl.formatMessage(dm.votesLead)}
        className="mb-0"
      />
      {nothing ? (
        <Nothing>{intl.formatMessage(dm.noVotesOrSignatures)}</Nothing>
      ) : (
        <>
          {votes.query.isError ? (
            <PlaceSection
              id="director-votes"
              title={intl.formatMessage(dm.votesTitle)}
              error={votes.query.error}
              errorTitle={intl.formatMessage(dm.votesError)}
              onRetry={() => void votes.query.refetch()}
            />
          ) : votes.rows.length ? (
            // E05's "Votes waiting for you" (board B4), at the director scale.
            <VotesWaiting />
          ) : votes.query.isSuccess ? (
            <Nothing>{intl.formatMessage(dm.noVotes)}</Nothing>
          ) : (
            // While `/me/votes` reads, its place holds (review N3): the signatures do not show alone first.
            <LoadingState rows={2} rowHeight={72} />
          )}
          {/* E09's "To review" (board R5): the review rooms waiting for a sign-off, only while there are some. */}
          <ToReview />
          <PlaceSection
            id="director-signatures"
            title={intl.formatMessage(dm.signaturesTitle)}
            loading={signatures.isPending}
            error={signatures.error}
            errorTitle={intl.formatMessage(dm.signaturesError)}
            onRetry={() => void signatures.refetch()}
            empty={sigItems.length ? undefined : intl.formatMessage(dm.noSignatures)}
          >
            <ul aria-label={intl.formatMessage(dm.signaturesTitle)} className="flex flex-col gap-2.5">
              {sigItems.map((item) => (
                <SignatureRow key={item.slotId} item={item} />
              ))}
            </ul>
          </PlaceSection>
        </>
      )}
    </div>
  )
}

/**
 * Votes and signatures (Phase 5 E08 T4, board D4): E05's "Votes waiting for you" rows, E09's "To review", then the signatures waiting
 * (E06's `GET /me/signatures?state=WAITING`), each with Sign to the page whose Signatures card does the rest. Done is not
 * listed: results stay on the meeting and the decision.
 */
export function VotesAndSignatures() {
  return (
    <CatalogueGate parts={['director', 'votesWaiting', 'roomsToReview']}>
      <Votes />
    </CatalogueGate>
  )
}
