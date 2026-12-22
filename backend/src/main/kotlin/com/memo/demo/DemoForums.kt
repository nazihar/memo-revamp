package com.memo.demo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.BookPolicy
import com.memo.forum.ForumRole
import com.memo.forum.ForumSeeding
import com.memo.forum.MemberBookUse
import com.memo.forum.MinutesApproval
import com.memo.forum.QuorumOverride
import com.memo.forum.SecretBallot
import com.memo.forum.SeedMember
import com.memo.forum.SeedPreset
import com.memo.forum.SeedTypeChange
import com.memo.identity.UserAccounts
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import java.time.LocalDate
import java.util.UUID

/**
 * Representative bank committees in the demo tenant (Phase 4 E01 T6; no pilot bank, Phase 4 A1): three committee types
 * from the presets and six committees, with the company secretary as secretary of each. Board members are a demo
 * director with sign-in, the chairman's seat and the managing director; management committees are held by position
 * where a seat exists; Demo Director's risk committee seat has Demo Head of Credit as its alternate (Phase 4 E05 T10).
 * Seeded as the demo administrator; existing committees and members are left as they are (an alternate is only added).
 *
 * Phase 4 E06 T12: the management committee type's minutes are approved by circulation (types stored before E06 read as
 * "at the next meeting") and a missing quorum may be overridden with a reason, to be ratified later (the override type of
 * the demo: Demo Head of Credit's connection drops during the credit review). Changed through a new version drafted by the
 * demo administrator and published by the second one, as the API would; meetings created before it keep their version.
 *
 * Phase 5 E03 T7: the Board type's book policy is read only for members (no print, no download), changed the same way; the
 * board committees keep the default (print).
 */
@Component
class DemoForumSeeder(
    private val forums: ForumSeeding,
    private val accounts: UserAccounts,
    private val transactions: TenantTransactions,
) {
    fun seed() {
        val admin = ActorContext.asSystem("demo-forums") { transactions.inTenant(DemoTenant.ID) { person(ADMIN) } }
        asUser(admin) {
            transactions.inTenant(DemoTenant.ID) {
                val board = forums.ensureType(BOARD_TYPE, "Board", SeedPreset.BOARD)
                val boardCommittee = forums.ensureType(BOARD_COMMITTEE, "Board committee", SeedPreset.BOARD_COMMITTEE)
                val management = forums.ensureType(MANAGEMENT, "Management committee", SeedPreset.MANAGEMENT_COMMITTEE)
                forums.ensureForum(BOARD, "BOD", "Board of Directors", "Board", board)
                forums.ensureForum(RISK, "BRC", "Board Risk Committee", "Risk", boardCommittee, BOARD)
                forums.ensureForum(AUDIT, "BAC", "Board Audit Committee", "Audit", boardCommittee, BOARD)
                forums.ensureForum(CREDIT, "MCC", "Management Credit Committee", "Credit", management)
                forums.ensureForum(ALCO, "ALCO", "Asset-Liability Committee", "ALCO", management)
                forums.ensureForum(EXCO, "EXCO", "Executive Committee", "ExCo", management)
                members().forEach { (key, member) -> forums.ensureMember(key, member) }
                // Phase 4 E05 T10: Demo Director's seat on the risk committee has an alternate, who stands in when they
                // send apologies (the demo risk review and the journey meeting-replies.spec).
                forums.ensureAlternate(RISK, person(DIRECTOR), person(HEAD_CREDIT))
            }
        }
        change(admin, MANAGEMENT, MANAGEMENT_CHANGE)
        change(admin, BOARD_COMMITTEE, BOARD_COMMITTEE_CHANGE)
        change(admin, BOARD_TYPE, BOARD_CHANGE)
    }

    /** [change] to the type [code], drafted by [admin] and published by the second administrator, unless it already holds. */
    private fun change(
        admin: UUID,
        code: String,
        change: SeedTypeChange,
    ) {
        val proposed = asUser(admin) { transactions.inTenant(DemoTenant.ID) { forums.proposeTypeChange(code, change) } }
        if (proposed != null) {
            val checker = ActorContext.asSystem("demo-forums") { transactions.inTenant(DemoTenant.ID) { person(REVIEWER) } }
            asUser(checker) { transactions.inTenant(DemoTenant.ID) { forums.approveVersion(code, proposed) } }
        }
    }

    private fun members(): List<Pair<String, SeedMember>> {
        val secretary = person(SECRETARY)
        val boardMember = person(BOARD_MEMBER)
        val director = person(DIRECTOR)
        val credit = person(HEAD_CREDIT)
        val finance = person(HEAD_FINANCE)
        val chairman = seat("BOD")
        val cro = seat("RSK")
        val cio = seat("IT")
        val audit = seat("AUD")
        val independent = setOf("independent", "nonExecutive")

        fun p(
            userId: UUID,
            role: ForumRole = ForumRole.MEMBER,
            attributes: Set<String> = emptySet(),
        ) = SeedMember(userId = userId, role = role, attributes = attributes, startsOn = START)

        fun s(
            positionId: UUID,
            role: ForumRole = ForumRole.MEMBER,
            attributes: Set<String> = emptySet(),
        ) = SeedMember(positionId = positionId, role = role, attributes = attributes, startsOn = START)
        val management = setOf("management")
        return listOf(
            BOARD to s(chairman, ForumRole.CHAIR, independent),
            BOARD to p(boardMember, ForumRole.MEMBER, independent),
            BOARD to p(director),
            BOARD to p(secretary, ForumRole.SECRETARY),
            RISK to p(boardMember, ForumRole.CHAIR, independent),
            RISK to s(chairman, ForumRole.MEMBER, independent),
            RISK to p(director),
            RISK to s(cro, ForumRole.STANDING_INVITEE),
            RISK to p(secretary, ForumRole.SECRETARY),
            AUDIT to p(boardMember, ForumRole.CHAIR, independent),
            AUDIT to s(chairman, ForumRole.MEMBER, independent),
            AUDIT to s(audit, ForumRole.STANDING_INVITEE),
            AUDIT to p(secretary, ForumRole.SECRETARY),
            CREDIT to p(director, ForumRole.CHAIR, management),
            CREDIT to p(credit, ForumRole.VICE_CHAIR, management),
            CREDIT to p(finance, ForumRole.MEMBER, management),
            CREDIT to s(cro, ForumRole.MEMBER, management),
            CREDIT to p(secretary, ForumRole.SECRETARY),
            ALCO to p(director, ForumRole.CHAIR, management),
            ALCO to p(finance, ForumRole.VICE_CHAIR, management),
            ALCO to p(credit, ForumRole.MEMBER, management),
            ALCO to s(cro, ForumRole.MEMBER, management),
            ALCO to p(secretary, ForumRole.SECRETARY),
            EXCO to p(director, ForumRole.CHAIR, management),
            EXCO to p(finance, ForumRole.MEMBER, management),
            EXCO to p(credit, ForumRole.MEMBER, management),
            EXCO to s(cro, ForumRole.MEMBER, management),
            EXCO to s(cio, ForumRole.MEMBER, management),
            EXCO to p(secretary, ForumRole.SECRETARY),
        )
    }

    private fun person(email: String): UUID = checkNotNull(accounts.findByEmail(email)) { "demo user $email missing" }.id.value

    private fun seat(unit: String): UUID = DemoOrg.unitByCode(unit).headPosition

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), null)) { TenantContext.call(DemoTenant.ID, block) }

    companion object {
        const val BOARD = "board"
        const val RISK = "board-risk"
        const val AUDIT = "board-audit"
        const val CREDIT = "credit-committee"
        const val ALCO = "alco"
        const val EXCO = "exco"
        const val ADMIN = "admin@demo.example"
        const val REVIEWER = "reviewer@demo.example"
        const val MANAGEMENT = "MC"

        /** The management committee type's settings since E06 T12 (see the class). */
        val MANAGEMENT_CHANGE =
            SeedTypeChange(minutesApproval = MinutesApproval.BY_CIRCULATION, quorumOverride = QuorumOverride.WITH_REASON)

        const val BOARD_TYPE = "BOARD"
        const val BOARD_COMMITTEE = "BC"

        /** Phase 5 E05 T10: the board committees' votes may be secret (the demo's secret ballot on the risk committee). */
        val BOARD_COMMITTEE_CHANGE = SeedTypeChange(secretBallot = SecretBallot.ALLOWED)

        /**
         * Phase 5 E05 T10: the board may act by written consent (its preset says so; a type published before E05 did not).
         * Phase 5 E03 T7: members may only read the board's books in the viewer (no print, no download).
         */
        val BOARD_CHANGE = SeedTypeChange(writtenConsent = true, book = BookPolicy(members = MemberBookUse.READ_ONLY))
        const val SECRETARY = "secretary@demo.example"
        const val BOARD_MEMBER = "board.member@demo.example"
        const val DIRECTOR = "director@demo.example"
        const val HEAD_CREDIT = "head.credit@demo.example"
        const val HEAD_FINANCE = "head.finance@demo.example"
        val START: LocalDate = LocalDate.of(2026, 1, 1)
    }
}

/** After the demo tenant and its users; committees need nothing else, so they are seeded at start-up. */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
@ConditionalOnProperty("memo.demo.seed", havingValue = "true")
class DemoForumSeedOnStartup(
    private val seeder: DemoForumSeeder,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    /** A demo that cannot be seeded never stops the app from starting. */
    @Suppress("TooGenericExceptionCaught")
    override fun run(args: ApplicationArguments) {
        try {
            seeder.seed()
        } catch (e: RuntimeException) {
            log.warn("Demo committees not seeded", e)
        }
    }
}
