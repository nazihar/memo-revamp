package com.memo.voting.internal

import com.memo.autograph.Autographs
import com.memo.autograph.SignedAs
import com.memo.common.authz.StepUpCheck
import com.memo.common.web.FieldProblem
import com.memo.common.web.RefusedException
import com.memo.common.web.refuseIf
import com.memo.identity.SecurityLimit
import com.memo.identity.SecuritySettings
import com.memo.meeting.ItemElectorate
import com.memo.meeting.ItemVoters
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.time.temporal.ChronoUnit
import java.util.UUID

/** A ballot recorded for a member by the secretary (design §3): open ballots only. */
data class OnBehalfInput(
    val userId: UUID,
    val choice: BallotChoice,
    val how: BallotHow,
    val note: String? = null,
)

/**
 * Casting ballots (ADR-0076, design §1.2, §3): one per seat and one per person, **final once cast** (the owner's L2: no
 * change and no withdrawal), in the meeting while the vote is open. Eligibility is decided in the inserting transaction from
 * the live register and the recusals ([Eligibility]); the vote row is held with a share lock, so ballots do not wait for one
 * another but a close waits for them. A fresh second factor within the approval window (ADR-0036) when the committee type
 * asks for it (`stepUpToVote`, on by default), and always for a secretary recording a ballot for someone. A circulation's
 * ballot (T7) holds its item's submission, the meeting row, then the vote row for update ([VoteLocks]), until its
 * deadline; the last one closes the vote ([CircularVotes]). Inside a tenant transaction; the controller's
 * `Idempotency-Key` replays a repeat.
 */
@Service
class Ballots(
    private val scenes: VoteScenes,
    private val store: BallotStore,
    private val secrets: SecretBallots,
    private val voters: ItemVoters,
    private val audit: VoteAudit,
    private val notifier: VoteNotifier,
    private val stepUp: StepUpCheck,
    private val security: SecuritySettings,
    private val votes: VoteStore,
    private val locks: VoteLocks,
    private val circular: CircularVotes,
    private val autographs: Autographs,
    private val clock: Clock,
) {
    /**
     * The actor's ballot on [voteId]: 404 for anyone who may not read the vote (the recused included), 409 `VOTE_NOT_OPEN`,
     * 409 `ALREADY_VOTED` (they, or someone for their seat, voted), 403 `NOT_ELIGIBLE` with the reason, then the step-up.
     * On a written decision, [shown] is the saved signature they saw (409 `SIGNATURE_CHANGED` for another one since).
     */
    fun cast(
        voteId: UUID,
        choice: BallotChoice,
        padLength: Int? = null,
        shown: UUID? = null,
    ): BallotRow {
        val scene = locked(scenes.readable(voteId))
        val vote = scene.vote
        VoteRules.next(vote.state, VoteAction.CAST)
        consents(vote, choice, padLength)
        val me = actor()
        val cast = store.ofVote(voteId)
        refuseIf(cast.any { it.userId == me }, ALREADY_VOTED) { "You have voted on this motion. A vote cannot be changed." }
        val standing = standing(me, electorate(vote))
        // A recused person never learns of the vote (threat I7); the scene already answers 404 to those it knows of.
        if (standing.reason == Ineligible.RECUSED) throw VoteNotFoundException()
        val seat = standing.seat ?: throw NotEligibleException(checkNotNull(standing.reason))
        refuseIf(cast.any { it.seatMemberId == seat }, ALREADY_VOTED) { "A vote was cast for your seat." }
        val signs = vote.form.written && !vote.motion.secret
        if (signs) autographs.check(shown, required = false)
        if (scene.policy.voting.stepUpToVote) stepUp.require(window())
        // A secret ballot keeps who voted in the open and how only sealed (T5); the row and its answer carry no choice.
        val open = choice.takeUnless { vote.motion.secret }
        val row = BallotRow(voteId, seat, me, standing.forUserId, open, now(), BallotHow.IN_APP, null, null, stepUp.provenAt())
        if (signs) return after(insert(vote, row.copy(signed = signed(vote, standing, seat, shown))), vote)
        return after(insert(vote, row, secrets.sealed(vote, seat, choice)), vote)
    }

    /**
     * A ballot the secretary records for [input]'s member (a show of hands, by phone, email or paper; design §3): open ballots
     * only (409 `SECRET_BALLOT`), where the type allows it (409 `ON_BEHALF_NOT_ALLOWED`), for an eligible member who has not
     * voted, with the recorder's fresh step-up. The member is told at once (BALLOT_RECORDED_FOR_YOU, by email too).
     */
    fun onBehalf(
        voteId: UUID,
        input: OnBehalfInput,
    ): BallotRow {
        val scene = locked(scenes.managed(voteId))
        val vote = scene.vote
        VoteRules.next(vote.state, VoteAction.CAST)
        consents(vote, input.choice)
        refuseIf(vote.motion.secret, "SECRET_BALLOT") { "Nobody records a secret ballot for someone else." }
        refuseIf(!scene.policy.voting.onBehalf, "ON_BEHALF_NOT_ALLOWED") { "This committee does not record votes on a member's behalf." }
        val recorder = actor()
        val (note, noteProblem) = VoteRules.text("note", input.note, required = false)
        requireNoProblems(
            listOfNotNull(
                noteProblem,
                FieldProblem("how", "FORMAT", "Say how the member voted: by a show of hands, phone, email or paper.")
                    .takeIf { !input.how.recorded },
                FieldProblem("userId", "SELF", "Cast your own vote yourself.").takeIf { input.userId == recorder },
            ),
        )
        val cast = store.ofVote(voteId)
        refuseIf(cast.any { it.userId == input.userId }, ALREADY_VOTED) { "This member has voted on this motion." }
        val standing = standing(input.userId, electorate(vote))
        val seat = standing.seat ?: throw NotEligibleException(checkNotNull(standing.reason))
        refuseIf(cast.any { it.seatMemberId == seat }, ALREADY_VOTED) { "A vote was cast for this member's seat." }
        stepUp.require(window())
        val row =
            BallotRow(voteId, seat, input.userId, standing.forUserId, input.choice, now(), input.how, recorder, note, stepUp.provenAt())
        return after(insert(vote, row).also { notifier.recordedFor(vote, it) }, vote)
    }

    /**
     * What a ballot on a written decision prints beside the answer (ADR-0084): the voter's own signature and their seat's
     * role, and for an alternate whom they stood in for.
     */
    private fun signed(
        vote: VoteRow,
        standing: Standing,
        seat: UUID,
        shown: UUID?,
    ): SignedAs {
        val role = electorate(vote).roster.firstOrNull { it.memberId == seat }?.role
        return autographs.sign(VoteAudit.OBJECT_TYPE, vote.id, shown, actingFor = standing.forUserId, position = role?.words())
    }

    private fun insert(
        vote: VoteRow,
        row: BallotRow,
        sealed: ByteArray? = null,
    ): BallotRow {
        // The keys decide a race: another ballot for the seat or by the person committed meanwhile.
        if (!store.insert(row, sealed)) throw RefusedException(ALREADY_VOTED, "A vote was cast for this seat.")
        audit.ballot(vote, row)
        return row
    }

    /**
     * [scene]'s vote locked for a ballot: a meeting's with a share lock (ballots do not wait for each other); a circulation's
     * after its item's submission and its meeting row, and for update, since the last ballot closes it (the lock order of
     * every close), and refused (409 `VOTE_NOT_OPEN`) once its deadline has passed, though the sweep has not closed it yet.
     * A meeting's ballot reads the electorate only after its share lock: a declaration that may cancel the vote locks it for
     * update first, so the ballot reads its voter recused, or commits before the declaration reads the ballots.
     */
    private fun locked(scene: VoteScene): VoteScene {
        val circular = scene.vote.kind == VoteKind.CIRCULATION
        if (circular) locks.meeting(scene.vote.meetingId, listOf(scene.vote.itemId), scene.view.agenda)
        val vote = votes.find(scene.vote.id, if (circular) VoteLock.UPDATE else VoteLock.SHARE) ?: throw VoteNotFoundException()
        refuseIf(vote.deadlineAt?.isAfter(now()) == false, "VOTE_NOT_OPEN") { "The deadline of this vote has passed." }
        return scene.copy(vote = vote)
    }

    /**
     * A written consent is consent or not: nobody abstains (design §1.3); 422 on `choice`. A secret ballot sent over the API
     * ([padLength] given) has one body shape whatever the choice: the choice and the pad together are
     * [BallotRequest.SECRET_BODY] characters (422 `pad` `SHAPE`), so its length on the wire tells nothing (the side channels
     * of log/T05.md).
     */
    private fun consents(
        vote: VoteRow,
        choice: BallotChoice,
        padLength: Int? = null,
    ) = requireNoProblems(
        listOfNotNull(
            FieldProblem("choice", "FORMAT", "Consent or do not consent: a written consent has no abstention.")
                .takeIf { vote.form == VoteForm.WRITTEN_CONSENT && choice == BallotChoice.ABSTAIN },
            FieldProblem("pad", "SHAPE", "A secret ballot's choice and pad are ${BallotRequest.SECRET_BODY} characters together.")
                .takeIf { vote.motion.secret && padLength != null && choice.name.length + padLength != BallotRequest.SECRET_BODY },
        ),
    )

    /** After a ballot on a circulation's vote: the last one closes it. */
    private fun after(
        row: BallotRow,
        vote: VoteRow,
    ): BallotRow {
        if (vote.kind == VoteKind.CIRCULATION) circular.afterBallot(vote.id)
        return row
    }

    private fun electorate(vote: VoteRow): ItemElectorate = voters.of(vote)

    private fun standing(
        person: UUID,
        electorate: ItemElectorate,
    ): Standing = Eligibility.of(person, electorate)

    /** ADR-0036's approval window (the tenant's setting, 30 minutes by default). */
    private fun window(): Duration = Duration.ofMinutes(security.int(SecurityLimit.APPROVAL_STEP_UP_MINUTES).toLong())

    private fun now() = clock.instant().truncatedTo(ChronoUnit.MICROS)

    private companion object {
        const val ALREADY_VOTED = "ALREADY_VOTED"
    }
}
