package com.memo.signature

import com.memo.common.context.ActorContext
import com.memo.common.tenant.TenantContext
import com.memo.memo.internal.rendition.RecordFixity
import com.memo.signature.internal.SignatureApplier
import com.memo.signature.internal.SignatureChecks
import com.memo.signature.internal.SignatureJobs
import com.memo.signature.internal.SignedPdfPurpose
import com.memo.signature.internal.SigningEvidence
import com.memo.signature.internal.SigningLocks
import com.memo.signature.internal.SigningStore
import com.memo.signature.internal.SlotRow
import com.memo.testsupport.OwnerJdbc
import com.memo.testsupport.Person
import com.memo.testsupport.ageSessionFactors
import com.memo.testsupport.sendJson
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.test.web.servlet.assertj.MvcTestResult
import tools.jackson.databind.JsonNode
import java.time.Duration
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/**
 * Signing (Phase 5 E06 T4) on [SignatureRequestsFixture]'s minutes and extracts: the signature jobs run by hand (test
 * contexts share the scheduler table), the sign, check and document endpoints over HTTP, and the job's own steps.
 */
abstract class SigningFlowFixture : SignatureRequestsFixture() {
    @Autowired lateinit var signatureJobs: SignatureJobs

    @Autowired lateinit var applier: SignatureApplier

    @Autowired lateinit var signatureChecks: SignatureChecks

    @Autowired lateinit var signingStore: SigningStore

    @Autowired lateinit var signingEvidence: SigningEvidence

    @Autowired lateinit var recordFixity: RecordFixity

    @BeforeEach
    fun signatureJobsByHand() {
        signatureJobs.jobs = false
    }

    @AfterEach
    fun signatureJobsBack() {
        signatureJobs.jobs = true
    }

    /** Signing on, the chair and the secretary certified, the minutes approved and record version 1 made: its request. */
    fun signableRecord(): Signable {
        signingOn()
        certified(chair)
        certified(secretary)
        val r = minutes()
        val v1 = record(r.meeting.id)
        return Signable(r, v1, requestOf(MINUTES_RECORD, v1)["id"].asString())
    }

    /** `POST …/sign` by [by] for [slot] at the request's version and head as [by] reads them now, unless given. */
    fun sign(
        request: String,
        slot: String,
        by: Person,
        head: String? = null,
        version: Long? = null,
        key: String = UUID.randomUUID().toString(),
    ): MvcTestResult {
        val now = view(request, secretary)
        return mvc.sendJson(
            HttpMethod.POST,
            tenant,
            "/api/v1/signatures/requests/$request/sign",
            by.session,
            """{"slotId":"$slot","expectedHeadSha256":"${head ?: now["head"]["sha256"].asString()}"}""",
            mapOf("Idempotency-Key" to key, "If-Match" to "\"${version ?: now["version"].asLong()}\""),
        )
    }

    /** [by]'s step-up proven [ago]. */
    fun steppedUp(
        by: Person,
        ago: Duration = Duration.ofMinutes(1),
    ) = ageSessionFactors(by.session, issuedAt = Instant.now().minus(ago))

    /** One try of the `signature-apply` job for [slot] of [request], as the scheduler runs it; false when it was busy. */
    fun apply(
        request: String,
        slot: String,
        last: Boolean = true,
        with: SignatureApplier = applier,
    ): Boolean =
        TenantContext.call(tenant.id) {
            ActorContext.asSystem(SignedPdfPurpose.JOB) { with.apply(UUID.fromString(request), UUID.fromString(slot), last) }
        }

    /** The `signature-check` job for [request], as asked by [by]. */
    fun runCheck(
        request: String,
        by: Person? = null,
    ) = TenantContext.call(tenant.id) { ActorContext.asSystem("signature-check") { signatureChecks.run(UUID.fromString(request), by?.id) } }

    /** [by] signs [role]'s slot with a fresh step-up, and the job applies it. */
    fun signed(
        request: String,
        role: String,
        by: Person,
    ) {
        steppedUp(by)
        val slot = slotOf(view(request, secretary), role)
        val answer = sign(request, slot, by)
        assertThat(answer).describedAs(answer.response.contentAsString).hasStatus(org.springframework.http.HttpStatus.ACCEPTED)
        assertThat(apply(request, slot)).describedAs("the job was busy").isTrue()
    }

    fun view(
        request: String,
        by: Person,
    ): JsonNode {
        val answer = read("/api/v1/signatures/requests/$request", by.session)
        assertThat(answer).describedAs(answer.response.contentAsString).hasStatusOk()
        return answer.json()
    }

    fun slotOf(
        request: JsonNode,
        role: String,
    ): String = slotNode(request, role)["id"].asString()

    fun slotNode(
        request: JsonNode,
        role: String,
    ): JsonNode = (0 until request["slots"].size()).map { request["slots"][it] }.single { it["role"].asString() == role }

    /** The request's slots as stored. */
    fun storedSlots(request: String): List<SlotRow> =
        transactions.readInTenant(tenant.id) { requestStore.slots(listOf(UUID.fromString(request))) }

    /** A JSON array of strings. */
    fun JsonNode.strings(): List<String> = (0 until size()).map { get(it).asString() }

    fun reason(answer: MvcTestResult): String? = answer.json()["reason"]?.asString()

    /** The audit entries of [action] on [request]. */
    fun audited(
        action: String,
        request: String,
    ) = com.memo.testsupport.Audit
        .entries(tenant.id)
        .filter { it.action == action && it.objectId == request }

    /** Changes a stored row of [table] as the owner, its guard trigger off (as if storage or the database were altered). */
    fun asOwner(
        table: String,
        trigger: String,
        sql: String,
        vararg args: Any,
    ) = OwnerJdbc.connect { c ->
        c.autoCommit = false
        c.prepareStatement("select set_config('app.tenant_id', ?, true)").use {
            it.setString(1, tenant.id.value.toString())
            it.execute()
        }
        c.createStatement().use { it.execute("alter table $table disable trigger $trigger") }
        c.prepareStatement(sql).use { s ->
            args.forEachIndexed { i, a -> s.setObject(i + 1, a) }
            s.executeUpdate()
        }
        c.createStatement().use { it.execute("alter table $table enable trigger $trigger") }
        c.commit()
    }

    @Autowired lateinit var requestStore: com.memo.signature.internal.SignatureRequestStore

    @Autowired lateinit var signingLocks: SigningLocks

    /** Runs [block] while other threads hold the signing locks of [requests] (tries of those requests in progress). */
    fun holding(
        requests: List<UUID>,
        block: () -> Unit,
    ) {
        val pool = Executors.newFixedThreadPool(requests.size)
        val held = CountDownLatch(requests.size)
        val release = CountDownLatch(1)
        try {
            val holders =
                requests.map { request ->
                    pool.submit<Boolean> { signingLocks.tryHolding(tenant.id, request) { held.countDown().also { release.await() } } }
                }
            assertThat(held.await(1, TimeUnit.MINUTES)).isTrue()
            block()
            release.countDown()
            holders.forEach { assertThat(it.get(1, TimeUnit.MINUTES)).isTrue() }
        } finally {
            release.countDown()
            pool.shutdownNow()
        }
    }

    /** A record version and its request. */
    data class Signable(
        val minutes: Running,
        val record: UUID,
        val request: String,
    )
}
