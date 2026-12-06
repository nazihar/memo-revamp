package com.memo.memo

import com.memo.audit.AuditLog
import com.memo.authz.internal.GrantAdmin
import com.memo.authz.internal.RoleAdmin
import com.memo.common.authz.Permission
import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.common.tenant.TenantDsl
import com.memo.common.web.RefusedException
import com.memo.memo.internal.MemoClosing
import com.memo.memo.internal.MemoClosingStore
import com.memo.memo.internal.MemoTypeFields
import com.memo.memo.internal.MemoTypeLifecycle
import com.memo.memo.internal.MemoTypes
import com.memo.memo.internal.Memos
import com.memo.memo.internal.rendition.MemoRenditionPurpose
import com.memo.memo.internal.rendition.MemoRenditionStore
import com.memo.memo.internal.rendition.MemoRenditions
import com.memo.memo.internal.rendition.RecordBuilder
import com.memo.memo.internal.rendition.RecordCloseQueue
import com.memo.memo.internal.rendition.RecordLifecycle
import com.memo.memo.internal.rendition.RenditionState
import com.memo.memo.internal.rendition.RenditionTrigger
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.MutableClock
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.aPassword
import com.memo.testsupport.aTestTenant
import com.memo.testsupport.anActiveUser
import com.memo.testsupport.onHost
import com.memo.testsupport.signIn
import org.apache.pdfbox.Loader
import org.apache.pdfbox.text.PDFTextStripper
import org.assertj.core.api.Assertions.assertThat
import org.jooq.impl.DSL
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpStatus
import java.sql.Connection
import java.time.Duration
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger

/**
 * A record version made at the close (redesign E11 T1b, decision 9): closing a memo asks for a new version of its final
 * record, trigger CLOSED, audited as a regeneration is; it holds who closed and the remark. A version still being made at
 * the close is not cancelled: the close's version follows it, and is the newest once both are made. Builds run here, not
 * on the scheduler (test contexts share its table). A regeneration and a close in the same instant are serialised on
 * the memo's row (T1b's known limit, fixed in T3): whichever comes second waits, and nothing fails with a 500.
 */
class RecordAtCloseIT : MemoIntegrationTest() {
    @Autowired lateinit var renditions: MemoRenditions

    @Autowired lateinit var store: MemoRenditionStore

    @Autowired lateinit var builder: RecordBuilder

    @Autowired lateinit var records: RecordLifecycle

    @Autowired lateinit var memos: Memos

    @Autowired lateinit var closingStore: MemoClosingStore

    @Autowired lateinit var audit: AuditLog

    @Autowired lateinit var types: MemoTypes

    @Autowired lateinit var typeLifecycle: MemoTypeLifecycle

    @Autowired lateinit var closing: MemoClosing

    @Autowired lateinit var closeQueue: RecordCloseQueue

    @Autowired lateinit var tenantDsl: TenantDsl

    @Autowired lateinit var roles: RoleAdmin

    @Autowired lateinit var grants: GrantAdmin

    @BeforeEach
    fun noScheduler() {
        renditions.jobs = false
    }

    @AfterEach
    fun scheduler() {
        renditions.jobs = true
    }

    private fun approved(
        initiator: Person,
        type: UUID? = null,
    ): String {
        val approver = person()
        val memo =
            if (type == null) {
                aDraft(initiator)
            } else {
                create(initiator.session, """{"subject":"Facility","typeId":"$type"}""").json()["id"].asString()
            }
        uploadDocument(memo, initiator.session)
        route(memo, initiator, approver)
        post("/api/v1/memos/$memo/submit", initiator.session)
        val task = get(memo, approver.session).json()["myTask"]["id"].asString()
        assertThat(post("/api/v1/tasks/$task/approve", approver.session)).hasStatusOk()
        return memo
    }

    private fun <T> asJob(block: () -> T): T = TenantContext.call(tenant.id) { ActorContext.asSystem(MemoRenditionPurpose.JOB, block) }

    private fun versions(memo: String) = transactions.inTenant(tenant.id) { store.of(UUID.fromString(memo)) }

    private fun build(id: UUID) = asJob { builder.build(id) }

    private fun buildOpen(memo: String) = build(versions(memo).single { it.state == RenditionState.PENDING }.id)

    private fun close(
        memo: String,
        by: Person,
    ) = assertThat(post("/api/v1/memos/$memo/close", by.session, """{"remark":"Disbursed in full"}""")).hasStatusOk()

    /** The text of the current version, as a reader downloads it. */
    private fun currentText(
        memo: String,
        reader: Person,
    ): String {
        val current = read("/api/v1/memos/$memo/rendition", reader.session).json()["current"]
        val pdf =
            read("/api/v1/files/${current["fileId"].asString()}/versions/${current["versionId"].asString()}/content", reader.session)
        return Loader.loadPDF(pdf.response.contentAsByteArray).use { PDFTextStripper().getText(it) }
    }

    @Test
    fun `closing makes a CLOSED version that holds who closed and the remark, audited as a regeneration is`() {
        val alice = person()
        val memo = approved(alice)
        buildOpen(memo)
        assertThat(currentText(memo, alice)).doesNotContain("Closing remark")

        close(memo, alice)
        val asked = versions(memo).first()
        assertThat(asked.version to asked.state).isEqualTo(2 to RenditionState.PENDING)
        assertThat(asked.trigger).isEqualTo(RenditionTrigger.CLOSED)
        assertThat(asked.requestedBy).isEqualTo(alice.id)
        assertThat(asked.reason).isNull()
        val requested = Audit.entries(tenant.id).filter { it.action == "memo.rendition.requested" && it.objectId == memo }
        assertThat(requested).hasSize(2)
        assertThat(requested.last().canonical).contains("\"trigger\":\"CLOSED\"", "\"version\":2")
        assertThat(requested.last().actorId).isEqualTo(alice.id.toString())

        buildOpen(memo)
        assertThat(versions(memo).map { it.version to it.state })
            .containsExactly(2 to RenditionState.READY, 1 to RenditionState.READY)
        val view = read("/api/v1/memos/$memo/rendition", alice.session).json()
        assertThat(view["current"]["version"].asInt()).isEqualTo(2)
        assertThat(view["current"]["trigger"].asString()).isEqualTo("CLOSED")
        Audit.assertAudited(tenant.id, "memo.rendition.superseded", memo)
        val text = currentText(memo, alice).replace(Regex("\\s+"), " ")
        assertThat(text).contains("Closed by ${alice.account.displayName}", "Closing remark", "Disbursed in full")
    }

    @Test
    fun `a version still being made at the close is not cancelled, and the close's version follows it as the newest`() {
        val alice = person()
        val memo = approved(alice)
        val first = versions(memo).single()
        // The approval's version is being built when the initiator closes.
        assertThat(transactions.inTenant(tenant.id) { store.claim(first.id) }).isTrue()

        close(memo, alice)
        assertThat(versions(memo).map { it.version to it.state }).containsExactly(1 to RenditionState.BUILDING)

        // Finishing it asks for the close's version, in the same transaction.
        build(first.id)
        val after = versions(memo)
        assertThat(after.map { it.version to it.state })
            .containsExactly(2 to RenditionState.PENDING, 1 to RenditionState.READY)
        assertThat(after.first().trigger).isEqualTo(RenditionTrigger.CLOSED)
        assertThat(after.first().requestedBy).isEqualTo(alice.id)

        buildOpen(memo)
        assertThat(versions(memo).map { it.version to it.state })
            .containsExactly(2 to RenditionState.READY, 1 to RenditionState.READY)
        val view = read("/api/v1/memos/$memo/rendition", alice.session).json()
        assertThat(view["current"]["version"].asInt()).isEqualTo(2)
        val superseded = Audit.entries(tenant.id).single { it.action == "memo.rendition.superseded" && it.objectId == memo }
        assertThat(superseded.canonical).contains("\"version\":1", "\"version\":2")
        assertThat(currentText(memo, alice).replace(Regex("\\s+"), " ")).contains("Closing remark", "Disbursed in full")
    }

    @Test
    fun `the auto-close asks for a CLOSED version too, by no person`() {
        val checker = accounts.anActiveUser(transactions, tenant, aPassword(), tenantAdmin = true)
        val type = asUser(admin) { types.create(MemoTypeFields("Auto ${UUID.randomUUID().toString().take(6)}", null, false, true)) }
        val published = asUser(admin) { types.published(type.id)!! }
        val draft = asUser(admin) { typeLifecycle.newDraft(type.id, published.settings.copy(autoCloseDays = 30)) }
        asUser(admin) { typeLifecycle.submit(type.id, draft.number, draft.revision) }
        asUser(checker) { typeLifecycle.approve(type.id, draft.number, null) }
        val alice = person()
        val memo = approved(alice, type.id)
        buildOpen(memo)

        val clock = MutableClock()
        clock.advance(Duration.ofDays(31))
        assertThat(asUser(admin) { MemoClosing(memos, closingStore, audit, clock, records).closeDue() }).isPositive()
        val asked = versions(memo).first()
        assertThat(asked.version to asked.trigger).isEqualTo(2 to RenditionTrigger.CLOSED)
        assertThat(asked.requestedBy).isNull()
        buildOpen(memo)
        assertThat(currentText(memo, alice).replace(Regex("\\s+"), " ")).contains("Closed automatically on")
    }

    @Test
    fun `a version that fails for good at the close does not hold the close's version back`() {
        val alice = person()
        val memo = approved(alice)
        // As the schema owner (a test of tampering only): the stamp names another document, so the build fails for good.
        OwnerJdbc.connect { c ->
            c.autoCommit = false
            c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
                it.setString(1, tenant.id.value.toString())
                it.execute()
            }
            c
                .prepareStatement(
                    "update memo_approval set content = jsonb_set(content, '{sha256}', to_jsonb(repeat('0', 64))) where memo_id = ?",
                ).use {
                    it.setObject(1, UUID.fromString(memo))
                    assertThat(it.executeUpdate()).isPositive()
                }
            c.commit()
        }
        close(memo, alice)
        build(versions(memo).single().id)
        val after = versions(memo)
        assertThat(after.map { it.version to it.state })
            .containsExactly(2 to RenditionState.PENDING, 1 to RenditionState.FAILED)
        assertThat(after.first().trigger).isEqualTo(RenditionTrigger.CLOSED)
    }

    /**
     * Runs [first] (as its person) in a transaction on a thread of its own and holds the transaction open once it is done;
     * then runs [second] in a transaction on another thread, and lets the first commit only when the database shows the
     * second waiting for it (`pg_blocking_pids`), or once the second has finished without waiting. So the two overlap the
     * same way on every run, with no sleep: the interleaving of T1b's race, a regeneration and a close in the same instant.
     */
    private fun <A, B> overlapping(
        first: Pair<Person, () -> A>,
        second: Pair<Person, () -> B>,
    ): Pair<Result<A>, Result<B>> {
        val pool = Executors.newFixedThreadPool(2)
        try {
            val held = CountDownLatch(1)
            val release = CountDownLatch(1)
            val pid = AtomicInteger()
            val a =
                pool.submit<Result<A>> {
                    runCatching {
                        asUser(first.first.account) {
                            first.second().also {
                                pid.set(checkNotNull(tenantDsl.current().fetchValue(DSL.field("pg_backend_pid()", Int::class.java))))
                                held.countDown()
                                release.await()
                            }
                        }
                    }.also { held.countDown() }
                }
            assertThat(held.await(WAIT_SECONDS, TimeUnit.SECONDS)).describedAs("the first transaction is held").isTrue()
            val b = pool.submit<Result<B>> { runCatching { asUser(second.first.account, second.second) } }
            OwnerJdbc.connect { c ->
                val deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(WAIT_SECONDS)
                while (!b.isDone && !waitingFor(c, pid.get())) {
                    check(System.nanoTime() < deadline) { "the second transaction neither waited nor finished" }
                    Thread.onSpinWait()
                }
            }
            release.countDown()
            return a.get(WAIT_SECONDS, TimeUnit.SECONDS) to b.get(WAIT_SECONDS, TimeUnit.SECONDS)
        } finally {
            pool.shutdownNow()
        }
    }

    /** Whether some session is waiting for a lock that backend [pid] holds. */
    private fun waitingFor(
        c: Connection,
        pid: Int,
    ): Boolean =
        c.prepareStatement("select exists (select 1 from pg_stat_activity where ? = any (pg_blocking_pids(pid)))").use { st ->
            st.setInt(1, pid)
            st.executeQuery().use { it.next() && it.getBoolean(1) }
        }

    /** A records keeper (who may ask for a new version) to whom [initiator] shares [memo]. */
    private fun keeper(
        initiator: Person,
        memo: String,
    ): Person {
        val keeper = person()
        asUser(admin) {
            val role = roles.create("Keeper ${UUID.randomUUID()}", null, setOf(Permission.MEMO_RENDITION_REGENERATE))
            grants.grant(keeper.id, role.id, null)
        }
        assertThat(post("/api/v1/memos/$memo/shares", initiator.session, """{"userId":"${keeper.id}","reason":"Records"}"""))
            .hasStatus(HttpStatus.CREATED)
        return keeper
    }

    @Test
    fun `a close while a regeneration is uncommitted waits for it and queues its version behind it`() {
        // T1b's known limit: the close used to meet the one-open index and fail with a 500.
        val alice = person()
        val memo = approved(alice)
        buildOpen(memo)
        val keeper = keeper(alice, memo)
        val id = UUID.fromString(memo)

        val (regenerated, closed) =
            overlapping(
                keeper to { records.regenerate(id, "The cover lost its logo.") },
                alice to { closing.close(id, "Disbursed in full") },
            )
        assertThat(regenerated.exceptionOrNull()).isNull()
        assertThat(closed.exceptionOrNull()).isNull()
        val after = versions(memo)
        assertThat(after.map { Triple(it.version, it.trigger, it.state) })
            .containsExactly(
                Triple(2, RenditionTrigger.REGENERATE, RenditionState.PENDING),
                Triple(1, RenditionTrigger.APPROVED, RenditionState.READY),
            )
        assertThat(transactions.inTenant(tenant.id) { closeQueue.queued(after.first().id) }).isTrue()

        // The regeneration's version is made, then the close's follows it as the newest.
        buildOpen(memo)
        assertThat(versions(memo).first().let { it.version to it.trigger }).isEqualTo(3 to RenditionTrigger.CLOSED)
        buildOpen(memo)
        assertThat(read("/api/v1/memos/$memo/rendition", alice.session).json()["current"]["version"].asInt()).isEqualTo(3)
        assertThat(currentText(memo, alice).replace(Regex("\\s+"), " ")).contains("Closing remark", "Disbursed in full")
    }

    @Test
    fun `a regeneration while a close is uncommitted waits for it and is told a version is being made`() {
        val alice = person()
        val memo = approved(alice)
        buildOpen(memo)
        val keeper = keeper(alice, memo)
        val id = UUID.fromString(memo)

        val (closed, regenerated) =
            overlapping(
                alice to { closing.close(id, "Disbursed in full") },
                keeper to { records.regenerate(id, "The cover lost its logo.") },
            )
        assertThat(closed.exceptionOrNull()).isNull()
        assertThat((regenerated.exceptionOrNull() as? RefusedException)?.reason).isEqualTo("RENDITION_BUSY")
        assertThat(versions(memo).map { Triple(it.version, it.trigger, it.state) })
            .containsExactly(
                Triple(2, RenditionTrigger.CLOSED, RenditionState.PENDING),
                Triple(1, RenditionTrigger.APPROVED, RenditionState.READY),
            )
    }

    @Test
    fun `another tenant sees none of the close's version`() {
        val alice = person()
        val memo = approved(alice)
        buildOpen(memo)
        close(memo, alice)
        val other = registry.aTestTenant(transactions, settings, "recordatcloseb", mfaRequired = false)
        val password = aPassword()
        val intruder = accounts.anActiveUser(transactions, other, password)
        val session = mvc.signIn(other, intruder.email, password)
        val read =
            mvc
                .get()
                .uri("/api/v1/memos/$memo/rendition")
                .with(onHost(other.slug))
                .cookie(session)
                .exchange()
        assertThat(read).hasStatus(HttpStatus.NOT_FOUND)
        assertThat(transactions.inTenant(other.id) { store.of(UUID.fromString(memo)) }).isEmpty()
    }

    private companion object {
        /** How long a held transaction, or the wait for the other one, may take before the test fails. */
        const val WAIT_SECONDS = 60L
    }
}
