package com.memo.demo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.forum.ForumDirectory
import com.memo.identity.UserAccounts
import com.memo.meeting.DeclarationSeeding
import com.memo.meeting.MeetingSeeding
import com.memo.minutes.DecisionSeeding
import com.memo.signature.SeedSigner
import com.memo.signature.SignatureSubject
import com.memo.signature.SignatureSubjectKind
import com.memo.signature.SignerCredentials
import com.memo.signature.SigningSeeding
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Phase 5 E06 (ADR-0077, test plan "Seed data"):
 *  - T2: test certificates for the people who sign the demo's minutes and extracts, the chairs, vice-chairs and secretaries
 *    of the Board Risk Committee and the Management Credit Committee ([DemoForumSeeder]). One test PKI run gives them their
 *    credentials and the tenant its two TEST anchors; fills gaps only (see [SigningSeeding.ensureTestSigners]). Everyone
 *    else has no certificate, which is the "no certificate" case.
 *  - T4: signed documents ([signDocuments]): the MCC's held "Monthly credit review" minutes' current record signed by the
 *    company secretary, its chair (Demo Director) still to sign; and the certified extract of its Meghna Foods resolution
 *    signed by the secretary who issued it. Fills gaps only, once the record and the extract are made: the minutes are
 *    seeded on the demo memos' thread and their files by jobs after that, so [DemoSigningSeedOnStartup] asks again until
 *    both exist (a fresh stack, as on CI, has neither at start-up).
 */
@Component
class DemoSigningSeeder(
    private val signing: SigningSeeding,
    private val accounts: UserAccounts,
    private val directory: ForumDirectory,
    private val meetings: MeetingSeeding,
    private val declarations: DeclarationSeeding,
    private val decisions: DecisionSeeding,
    private val transactions: TenantTransactions,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    /** How many credentials were issued (0 when every demo signer had one). */
    fun seed(): Int {
        val issued =
            ActorContext.asSystem("demo-signing") {
                transactions.inTenant(DemoTenant.ID) {
                    val signers =
                        SIGNERS.map { email ->
                            val account = checkNotNull(accounts.findByEmail(email)) { "demo user $email missing" }
                            SeedSigner(account.id.value, account.displayName, account.email)
                        }
                    signing.ensureTestSigners(signers)
                }
            }
        if (issued > 0) log.info("Demo signers seeded: {} test certificates issued", issued)
        return issued
    }

    /**
     * The demo's signed documents (see the class), those that are made; whether both were there to sign (signed now or
     * before), so that nothing is left to wait for. Without the secretary there is nothing to sign, so also true.
     */
    fun signDocuments(): Boolean {
        val secretary =
            ActorContext.asSystem("demo-signing") {
                transactions.inTenant(DemoTenant.ID) { accounts.findByEmail(DemoForumSeeder.SECRETARY)?.id?.value }
            } ?: return true
        val subjects = subjects(secretary)
        val signed =
            ActorContext.asSystem("demo-signing") {
                TenantContext.call(DemoTenant.ID) { subjects.count { signing.signForDemo(it, secretary) } }
            }
        if (signed > 0) log.info("Demo signed documents: {} signatures applied", signed)
        return subjects.size == 2
    }

    /** The MCC held meeting's current record and its Meghna Foods extract, those that are made. */
    private fun subjects(secretary: UUID): List<SignatureSubject> {
        val meeting =
            asUser(secretary) {
                transactions
                    .inTenant(DemoTenant.ID) { directory.forumByKey(DemoForumSeeder.CREDIT) }
                    ?.let { meetings.find(it.id, DemoMeetingSeeder.HELD_TITLE) }
            } ?: return emptyList()
        val record = asUser(secretary) { decisions.currentRecord(meeting) }
        val extract =
            asUser(secretary) {
                declarations
                    .item(meeting, DemoMeetingSeeder.MEGHNA)
                    ?.let(decisions::resolution)
                    ?.let { decisions.readyExtracts(it.second).firstOrNull() }
            }
        return listOfNotNull(
            record?.let { SignatureSubject(SignatureSubjectKind.MINUTES_RECORD, it) },
            extract?.let { SignatureSubject(SignatureSubjectKind.RESOLUTION_EXTRACT, it) },
        )
    }

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), null)) { TenantContext.call(DemoTenant.ID, block) }

    companion object {
        /**
         * The Board Risk Committee's chair (Demo Board Member) and the Management Credit Committee's chair (Demo Director)
         * and vice-chair (Demo Head of Credit); the company secretary is both committees' secretary. BRC has no vice-chair.
         */
        val SIGNERS =
            listOf(
                DemoForumSeeder.BOARD_MEMBER,
                DemoForumSeeder.DIRECTOR,
                DemoForumSeeder.HEAD_CREDIT,
                DemoForumSeeder.SECRETARY,
            )
    }
}

/**
 * After the demo tenant and its users, when signing is on (`memo.signing.provider=software`), on a background thread: the
 * signers, then the signed documents, asked for until the record and the extract are made (see [DemoSigningSeeder]). The
 * app never waits for them.
 */
@Component
@Order(Ordered.LOWEST_PRECEDENCE)
@ConditionalOnProperty("memo.demo.seed", havingValue = "true")
class DemoSigningSeedOnStartup(
    private val seeder: DemoSigningSeeder,
    private val credentials: SignerCredentials,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    /**
     * Off the main thread: issuing the test certificates takes seconds, and the other start-up runners would wait for it.
     * A demo that cannot be seeded never stops the app from starting.
     */
    override fun run(args: ApplicationArguments) {
        if (!credentials.enabled) return
        Thread.ofVirtual().name("demo-signing").start {
            if (seedSigners()) signWhenMade()
        }
    }

    @Suppress("TooGenericExceptionCaught")
    private fun seedSigners(): Boolean =
        try {
            seeder.seed()
            true
        } catch (e: RuntimeException) {
            log.warn("Demo signers not seeded", e)
            false
        }

    @Suppress("TooGenericExceptionCaught")
    private fun signWhenMade() {
        repeat(ATTEMPTS) {
            try {
                if (seeder.signDocuments()) return
            } catch (e: RuntimeException) {
                log.warn("Demo signed documents not seeded", e)
                return
            }
            Thread.sleep(WAIT_MILLIS)
        }
        log.warn("Demo signed documents not seeded: the minutes record or the extract was not made in time")
    }

    private companion object {
        // As the demo memos wait for the scanner (DemoMemoSeedOnStartup): up to 15 minutes, asked every 10 seconds.
        const val ATTEMPTS = 90
        const val WAIT_MILLIS = 10_000L
    }
}
