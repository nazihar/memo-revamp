package com.memo.voting.internal

import com.memo.forum.PassBase
import com.memo.meeting.ItemElectorate
import java.util.UUID

/** Where a person stands on a vote now: the seat they would vote for (and whose, for an alternate), or why they may not. */
data class Standing(
    val seat: UUID?,
    /** An alternate's absent member, whose seat they vote for. */
    val forUserId: UUID?,
    val reason: Ineligible?,
) {
    val eligible: Boolean get() = seat != null

    companion object {
        fun not(reason: Ineligible) = Standing(null, null, reason)
    }
}

/**
 * Who may vote in a meeting (design §1.2), pure: the seat holder present and not stepped out of the item, or the alternate
 * the live quorum counts for an absent holder (ADR-0064), on a voting seat in office on the meeting's date; never anyone
 * recused from the item or staying without a vote on it, nor the alternate of such a member (the electorate's filled seats
 * already leave those out). Recusal is checked first, as it is the stronger.
 */
object Eligibility {
    /** [person]'s standing on the item of [electorate]. */
    fun of(
        person: UUID,
        electorate: ItemElectorate,
    ): Standing =
        when {
            person in electorate.recused -> Standing.not(Ineligible.RECUSED)
            person in electorate.notVoting -> Standing.not(Ineligible.NOT_VOTING)
            else -> seated(person, electorate) ?: Standing.not(unseated(person, electorate))
        }

    /** The seat [person] fills now and may vote for, if any. */
    private fun seated(
        person: UUID,
        electorate: ItemElectorate,
    ): Standing? {
        val seats = seatsNow(electorate)
        val filled = electorate.filled.firstOrNull { it.userId == person && it.memberId in seats } ?: return null
        val holder = electorate.roster.first { it.memberId == filled.memberId }.holderId
        return Standing(filled.memberId, holder.takeIf { filled.byAlternate }, null)
    }

    /** Why [person], filling no seat that votes now, may not vote. */
    private fun unseated(
        person: UUID,
        electorate: ItemElectorate,
    ): Ineligible {
        val held = electorate.roster.filter { it.holderId == person }
        val standsFor = electorate.roster.filter { it.alternateId == person && it.holderId != person }
        val filledSeats = electorate.filled.map { it.memberId }.toSet()
        return when {
            electorate.filled.any { it.userId == person } -> Ineligible.NON_VOTING_SEAT
            held.isEmpty() && standsFor.isEmpty() -> Ineligible.NO_SEAT
            (held + standsFor).none { it.voting } -> Ineligible.NON_VOTING_SEAT
            person in electorate.steppedOut -> Ineligible.STEPPED_OUT
            held.isEmpty() && standsFor.filter { it.voting }.all { it.memberId in filledSeats } -> Ineligible.SEAT_TAKEN
            else -> Ineligible.NOT_PRESENT
        }
    }

    /** The seats that may vote now: filled, voting, their holder neither recused from the item nor staying without a vote. */
    fun seatsNow(electorate: ItemElectorate): Set<UUID> {
        val voting =
            electorate.roster
                .filter { it.voting }
                .map { it.memberId }
                .toSet()
        return electorate.filled
            .filter { it.memberId in voting && !it.recused && !it.notVoting }
            .map { it.memberId }
            .toSet()
    }

    /** The voting seats in office whose holder is neither recused from the item nor staying without a vote. */
    fun seatsInOffice(electorate: ItemElectorate): Set<UUID> =
        electorate.roster
            .filter { it.voting && it.holderId !in electorate.recused && it.holderId !in electorate.notVoting }
            .map { it.memberId }
            .toSet()

    /**
     * The E a result is taken with (design §1.2): the seats eligible at close (present ones, or those in office for a rule
     * whose base is ELIGIBLE_IN_OFFICE) plus every seat that [voted].
     */
    fun base(
        base: PassBase,
        electorate: ItemElectorate,
        voted: Set<UUID>,
    ): Set<UUID> = (if (base == PassBase.ELIGIBLE_IN_OFFICE) seatsInOffice(electorate) else seatsNow(electorate)) + voted

    /**
     * Threat I5: a secret ballot that fewer than [SECRET_FEWEST] seats may vote on opens with the warning `FEW_VOTERS` (its
     * counts may tell each choice); a meeting's when it opens, a circulation's when it is circulated.
     */
    fun fewForSecret(
        motion: Motion,
        seats: Int,
    ): Boolean = motion.secret && seats < SECRET_FEWEST

    const val SECRET_FEWEST = 3
}
