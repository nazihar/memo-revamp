package com.memo.demo

import com.memo.common.context.Actor
import com.memo.common.context.ActorContext
import com.memo.common.context.ActorScope
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantTransactions
import com.memo.files.FileUploads
import com.memo.identity.UserAccounts
import com.memo.identity.UserId
import com.memo.identity.UserLifecycle
import com.memo.memo.MemoSeeding
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.annotation.Value
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty
import org.springframework.boot.context.event.ApplicationReadyEvent
import org.springframework.context.ApplicationListener
import org.springframework.core.Ordered
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import java.util.UUID

/**
 * Demo memos in every state (design E01 §15), written by `user@` and acted on by the demo approvers through the real
 * services, so the inbox, the boxes, the history and the reassignment screen all have something to show. Runs once: if
 * `user@` has any memo, nothing is added. Needs the demo password (approvers must be able to sign in) and the files
 * service (scanner and object storage).
 */
@Component
class DemoMemoSeeder(
    private val accounts: UserAccounts,
    private val lifecycle: UserLifecycle,
    private val memos: MemoSeeding,
    private val transactions: TenantTransactions,
    private val uploads: FileUploads,
    @param:Value("\${memo.demo.password:}") private val demoPassword: String,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    fun seed() {
        if (demoPassword.isBlank()) return
        val ids = ActorContext.asSystem("demo-memos") { transactions.inTenant(DemoTenant.ID) { people() } }
        val author = ids.getValue(AUTHOR)
        if (asUser(author) { memos.hasMemos(author) }) return
        val credit = ids.getValue(HEAD_CREDIT)
        val finance = ids.getValue(HEAD_FINANCE)
        val director = ids.getValue(DIRECTOR)

        // A draft with its document, a quotation attached and its route, ready to submit in the demo.
        draft("Laptop refresh for the credit team", listOf(credit, director)).also { attach(it, "laptop-quotation.pdf", QUOTATION) }
        // In review at step 1, and at step 2.
        submitted("Opening a branch in Sylhet", listOf(credit, finance, director))
        submitted("Annual training budget", listOf(credit, director)).also { act(credit, it, MemoSeeding.APPROVE, "Supported.") }
        // Returned with a remark, and resubmitted as round 2 with a new version.
        submitted("Vendor contract renewal", listOf(credit, director)).also {
            act(credit, it, MemoSeeding.RETURN, "Please attach the vendor's quotation.")
        }
        submitted("Office lease extension", listOf(credit, finance)).also {
            act(credit, it, MemoSeeding.RETURN, "The rent figure on page 2 does not match the agreement.")
            asUser(author) {
                memos.document(it, "office-lease-extension.docx", docx("Office lease extension", "Version 2: rent figure corrected."))
                memos.resubmit(it, "Corrected the rent figure.")
            }
        }
        // Approved, rejected and withdrawn.
        submitted("Staff welfare fund contribution", listOf(credit, director)).also {
            act(credit, it, MemoSeeding.APPROVE)
            act(director, it, MemoSeeding.APPROVE, "Approved.")
        }
        submitted("Sponsorship of a football tournament", listOf(finance)).also {
            act(finance, it, MemoSeeding.REJECT, "Outside this year's budget.")
        }
        submitted("Duplicate request for printers", listOf(credit)).also { asUser(author) { memos.withdraw(it, "Sent twice by mistake.") } }
        // A task waiting for reassignment: the second approver left after the memo was submitted.
        val leaver = ids.getValue(LEAVER)
        submitted("Replacement of the branch generator", listOf(credit, leaver)).also {
            ActorContext.asSystem("demo-memos") {
                transactions.inTenant(DemoTenant.ID) {
                    val account = checkNotNull(accounts.find(UserId(leaver)))
                    lifecycle.deactivate(account.id, account.version, UserId(ids.getValue(ADMIN)))
                }
            }
            act(credit, it, MemoSeeding.APPROVE)
        }
        log.info("Demo memos seeded")
    }

    /** The demo people by email; the leaver is created active once, so the route accepts them before they leave. */
    private fun people(): Map<String, UUID> {
        val leaver =
            accounts.findByEmail(LEAVER) ?: accounts.create(LEAVER, "Demo Leaver").also { accounts.setPassword(it.id, demoPassword) }
        return listOf(AUTHOR, HEAD_CREDIT, HEAD_FINANCE, DIRECTOR, ADMIN).associateWith {
            checkNotNull(accounts.findByEmail(it)) { "demo user $it missing" }.id.value
        } + (LEAVER to leaver.id.value)
    }

    private fun draft(
        subject: String,
        route: List<UUID>,
    ): UUID {
        val author = authorId()
        return asUser(author) {
            val id = memos.draft(subject)
            memos.document(id, subject.lowercase().replace(' ', '-') + ".docx", docx(subject, "Version 1."))
            memos.route(id, route)
            id
        }
    }

    /** An attachment on [memo], uploaded by the author through the full pipeline (ADR-0046). */
    private fun attach(
        memo: UUID,
        name: String,
        lines: List<String>,
    ) = asUser(authorId()) {
        uploads.upload(ATTACHMENT_PURPOSE, memo.toString(), name, DemoPdf.of(lines.first(), lines.drop(1)), UUID.randomUUID().toString())
    }

    private fun submitted(
        subject: String,
        route: List<UUID>,
    ): UUID = draft(subject, route).also { id -> asUser(authorId()) { memos.submit(id, "For your approval.") } }

    private fun act(
        approver: UUID,
        memo: UUID,
        action: String,
        remark: String? = null,
    ) = asUser(approver) { memos.act(memo, action, remark) }

    private fun authorId(): UUID =
        ActorContext.asSystem("demo-memos") {
            transactions.inTenant(DemoTenant.ID) { checkNotNull(accounts.findByEmail(AUTHOR)).id.value }
        }

    private fun <T> asUser(
        user: UUID,
        block: () -> T,
    ): T = ActorContext.call(ActorScope(Actor.User(user), null)) { TenantContext.call(DemoTenant.ID, block) }

    private fun docx(
        title: String,
        version: String,
    ) = DemoDocx.of(
        title,
        listOf("To: the approvers on the route.", "This memo asks for your approval of: ${title.lowercase()}.", version),
        listOf("مذكرة تجريبية: $title"),
    )

    companion object {
        const val AUTHOR = "user@demo.example"
        const val HEAD_CREDIT = "head.credit@demo.example"
        const val HEAD_FINANCE = "head.finance@demo.example"
        const val DIRECTOR = "director@demo.example"
        const val ADMIN = "admin@demo.example"
        const val LEAVER = "leaver@demo.example"

        /** The memo module's attachment purpose (ADR-0046). */
        const val ATTACHMENT_PURPOSE = "memo.attachment"

        private val QUOTATION =
            listOf(
                "Quotation: laptop refresh",
                "12 laptops, 14-inch, 16 GB memory, 512 GB storage, three years on-site warranty.",
                "Unit price BDT 118,500; total BDT 1,422,000 including VAT.",
                "Delivery within three weeks of the purchase order. Valid for 30 days.",
            )
    }
}

/**
 * After the demo tenant itself (its users and their passwords), on a background thread: the documents need the malware
 * scanner, which may still be loading its signatures when the app starts. The app never waits for it or fails because
 * of it; the demo memos simply appear once the scanner answers (or not at all, with a warning, if it never does).
 * Started once the app is ready, after every start-up runner: the templates need the credit workflow and the meetings
 * the committees ([DemoWorkflowSeedOnStartup], [DemoForumSeedOnStartup]). Started from a runner of the same order, it
 * raced them, and lost when another runner came first and took a while (PR #404: "definitionKey:unknown").
 */
@Component
@ConditionalOnProperty("memo.demo.seed", havingValue = "true")
class DemoMemoSeedOnStartup(
    private val seeder: DemoMemoSeeder,
    private val access: DemoAccessSeeder,
    private val following: DemoFollowingSeeder,
    private val legacy: DemoLegacySeeder,
    private val meetings: DemoMeetingSeeder,
    private val history: DemoHistorySeeder,
    private val book: DemoBookSeeder,
    private val uploads: FileUploads,
) : ApplicationListener<ApplicationReadyEvent> {
    private val log = LoggerFactory.getLogger(javaClass)

    // A listener, not @EventListener: those take the app's own events only (EventPayloadRulesTest).
    override fun onApplicationEvent(event: ApplicationReadyEvent) {
        Thread.ofVirtual().name("demo-memos").start(::seedWhenReady)
    }

    @Suppress("TooGenericExceptionCaught")
    private fun seedWhenReady() {
        if (!scannerAnswers()) {
            log.warn("Demo memos not seeded: the malware scanner did not answer")
            return
        }
        // In this order: the access seeder needs the demo memos, and the legacy import its grant, clearance and the leaver.
        // The meetings come last: they need the committees and the credit workflow, which are seeded at start-up. The
        // committees' history (E08 T8) after them, so the meetings and resolutions seeded before it keep their numbers. The board
        // book's late change (Phase 5 E03/E04 T7) is a job that waits for the risk review's copies.
        listOf<Pair<String, () -> Any?>>(
            "Demo memos" to seeder::seed,
            "Demo notes, access and templates" to access::seed,
            "Demo following and saved searches" to following::seed,
            "Demo legacy import" to legacy::seed,
            "Demo meetings" to meetings::seed,
            "Demo committee history" to history::seed,
            "Demo board book late change" to book::seed,
        ).forEach { (what, step) ->
            try {
                step()
            } catch (e: RuntimeException) {
                log.warn("{} not seeded", what, e)
            }
        }
    }

    private fun scannerAnswers(): Boolean {
        repeat(ATTEMPTS) {
            if (uploads.ready()) return true
            Thread.sleep(WAIT_MILLIS)
        }
        return false
    }

    private companion object {
        const val ATTEMPTS = 90
        const val WAIT_MILLIS = 10_000L
    }
}
