package com.memo.voting.internal

import com.memo.autograph.Autographs
import com.memo.autograph.SignedAs
import com.memo.common.authz.SignedIn
import com.memo.common.ratelimit.RateLimit
import com.memo.common.ratelimit.RateLimiter
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.common.web.refuseIf
import com.memo.forum.ForumRole
import com.memo.forum.PassOutcome
import com.memo.identity.UserSummaries
import com.memo.meeting.ItemVoters
import com.memo.meeting.Meetings
import com.memo.memo.ReportAnswer
import com.memo.memo.ReportDocument
import com.memo.memo.ReportPages
import com.memo.memo.ReportSection
import io.swagger.v3.oas.annotations.Operation
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import io.swagger.v3.oas.annotations.tags.Tag
import org.springframework.http.CacheControl
import org.springframework.http.ContentDisposition
import org.springframework.http.HttpHeaders
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.RestController
import java.io.ByteArrayOutputStream
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import java.util.UUID

/** A seat's role as a signature prints it. */
internal fun ForumRole.words(): String =
    name
        .lowercase(Locale.ENGLISH)
        .replace('_', if (this == ForumRole.VICE_CHAIR) '-' else ' ')
        .replaceFirstChar { it.titlecase(Locale.ENGLISH) }

/** One member's answer as read, before its picture is. */
data class WrittenAnswer(
    val voter: UUID,
    val name: String,
    val role: String?,
    val answer: String,
    val at: Instant,
    /** What they signed with; null for a ballot recorded for them, or cast before signatures. */
    val signed: SignedAs?,
    /** Printed when there is no picture: their name, or how the answer was given. */
    val printed: String,
)

/** A circular resolution or written consent as its page prints it, read in one transaction. */
data class WrittenDecision(
    val title: String,
    val committee: String,
    val label: String,
    val item: String,
    val vote: VoteRow,
    val result: VoteResult,
    val answers: List<WrittenAnswer>,
)

/**
 * A decision taken in writing, to print (ADR-0084, the owner's update 12): the resolution and its result, then a page of
 * the members' answers, each with their signature. Made on demand from the vote for whoever reads its open ballots, and never
 * kept: the vote stays the record. Beside what the vote shows them, it prints when each member answered and who recorded a
 * ballot given on paper, by phone or by email, as minutes would. Never for a secret ballot (409 `SECRET_BALLOT`), whose
 * choices nobody sees.
 */
@Service
class WrittenDecisions(
    private val scenes: VoteScenes,
    private val ballots: BallotStore,
    private val voters: ItemVoters,
    private val meetings: Meetings,
    private val users: UserSummaries,
    private val audit: VoteAudit,
) {
    /** [voteId]'s written decision for the actor; each reading is audited. Inside a tenant transaction. */
    fun of(voteId: UUID): WrittenDecision {
        val scene = scenes.readable(voteId)
        val vote = scene.vote
        val result = vote.result
        refuseIf(!vote.form.written, "NOT_WRITTEN") { "Only a circular resolution or a written consent has a page of answers." }
        refuseIf(vote.motion.secret, "SECRET_BALLOT") { "A secret ballot has no page of answers." }
        refuseIf(result == null, "VOTE_NOT_CLOSED") { "The answers are printed once the vote is closed." }
        val label = meetings.find(vote.meetingId)?.label.orEmpty()
        val item = scene.view.agenda.item(vote.itemId)
        audit.printed(vote)
        return WrittenDecision(
            title = (if (vote.form == VoteForm.WRITTEN_CONSENT) "written consent" else "circular resolution") + " $label",
            committee = scene.forum.name,
            label = label,
            item = listOfNotNull(item?.number?.let { "Item $it" }, item?.title).joinToString(". "),
            vote = vote,
            result = checkNotNull(result),
            answers = answers(vote),
        )
    }

    private fun answers(vote: VoteRow): List<WrittenAnswer> {
        val cast = ballots.ofVote(vote.id)
        val names = users.names(cast.flatMap { listOfNotNull(it.userId, it.recordedBy) }.toSet())
        val roles = voters.of(vote).roster.associate { it.memberId to it.role.words() }
        return cast.mapNotNull { ballot ->
            val choice = ballot.choice ?: return@mapNotNull null
            val name = ballot.signed?.name ?: names[ballot.userId].orEmpty()
            val recorder = ballot.recordedBy?.let { names[it].orEmpty() }
            WrittenAnswer(
                voter = ballot.userId,
                name = name,
                role = ballot.signed?.actingFor?.let { "Acting for $it" } ?: ballot.signed?.position ?: roles[ballot.seatMemberId],
                answer = words(vote.form, choice),
                at = ballot.castAt,
                signed = ballot.signed,
                printed = recorder?.let { "${how(ballot.how)}, recorded by $it" } ?: name,
            )
        }
    }

    private fun words(
        form: VoteForm,
        choice: BallotChoice,
    ): String =
        when {
            choice == BallotChoice.ABSTAIN -> "Abstains"
            form == VoteForm.WRITTEN_CONSENT -> if (choice == BallotChoice.FOR) "Consents" else "Does not consent"
            else -> if (choice == BallotChoice.FOR) "For" else "Against"
        }

    private fun how(how: BallotHow): String =
        when (how) {
            BallotHow.PHONE -> "By phone"
            BallotHow.EMAIL -> "By email"
            BallotHow.PAPER -> "On paper"
            BallotHow.SHOW_OF_HANDS -> "By a show of hands"
            BallotHow.IN_APP -> "In the app"
        }
}

/** The pages of a [WrittenDecision], in English, times in UTC, as the other records. Pure. */
object WrittenDecisionPages {
    private val TIME = DateTimeFormatter.ofPattern("d MMM yyyy, HH:mm 'UTC'", Locale.ENGLISH).withZone(ZoneOffset.UTC)

    fun of(
        d: WrittenDecision,
        pictures: List<ByteArray?>,
    ): ReportDocument {
        val motion = d.vote.motion
        val text =
            listOfNotNull(motion.text?.takeIf { it.isNotBlank() }) +
                motion.conditions.mapIndexed { i, condition -> "Condition ${i + 1}: $condition" }
        val r = d.result
        val carried = r.outcome == PassOutcome.CARRIED
        val sections =
            listOf(
                ReportSection("The decision", lines = listOf("Committee" to d.committee, "Reference" to d.label, "Item" to d.item)),
                ReportSection("The resolution", paragraphs = text),
                ReportSection(
                    "The result",
                    paragraphs = listOf(if (carried) "Carried." else "Not carried."),
                    lines =
                        listOf(
                            "For" to r.votesFor.toString(),
                            "Against" to r.votesAgainst.toString(),
                            "Abstained" to r.votesAbstain.toString(),
                            "Closed" to TIME.format(r.closedAt),
                        ),
                ),
                ReportSection(
                    "Answers to ${d.title}",
                    answers =
                        d.answers.mapIndexed { i, a ->
                            ReportAnswer(a.name, a.role, a.answer, a.at, pictures[i], a.printed)
                        },
                    newPage = true,
                ),
            )
        return ReportDocument(d.title.replaceFirstChar { it.titlecase(Locale.ENGLISH) }, "${d.committee} · ${d.label}", d.title, sections)
    }
}

/** A closed written decision with its members' answers, to read or print (ADR-0084). */
@RestController
@Tag(name = "voting")
class WrittenDecisionController(
    private val decisions: WrittenDecisions,
    private val autographs: Autographs,
    private val pages: ReportPages,
    private val transactions: TenantTransactions,
    private val limiter: RateLimiter,
) {
    @GetMapping("/api/v1/votes/{voteId}/written-decision")
    @SignedIn
    @Operation(
        operationId = "getWrittenDecision",
        summary = "A circular resolution or written consent with its page of signed answers, as a PDF",
        responses = [
            ApiResponse(
                responseCode = "200",
                description = "PDF",
                content = [Content(mediaType = "application/pdf", schema = Schema(type = "string", format = "binary"))],
            ),
        ],
    )
    fun pdf(
        @PathVariable voteId: UUID,
    ): ResponseEntity<ByteArray> {
        limiter.consume(RateLimit.AGENDA_WRITE_PER_USER, "${TenantContext.current()}:${actor()}")
        val decision = transactions.inTenant(TenantContext.current()) { decisions.of(voteId) }
        val out = ByteArrayOutputStream()
        pages.render(WrittenDecisionPages.of(decision, decision.answers.map { a -> a.signed?.let { autographs.png(it, a.voter) } }), out)
        return ResponseEntity
            .ok()
            .contentType(MediaType.APPLICATION_PDF)
            .cacheControl(CacheControl.noStore().cachePrivate())
            .header(
                HttpHeaders.CONTENT_DISPOSITION,
                ContentDisposition
                    .inline()
                    .filename("written-decision.pdf")
                    .build()
                    .toString(),
            ).header("X-Content-Type-Options", "nosniff")
            .header("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; sandbox")
            .header("Cross-Origin-Resource-Policy", "same-origin")
            .body(out.toByteArray())
    }
}
