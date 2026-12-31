package com.memo.identity.app

import com.memo.identity.SecuritySettings
import com.memo.identity.session.Factor
import com.memo.testsupport.Audit
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import com.memo.testsupport.TestPhone
import com.memo.testsupport.TestPhone.Companion.json
import com.nimbusds.jose.jwk.Curve
import com.nimbusds.jose.jwk.gen.ECKeyGenerator
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MvcTestResult
import java.util.UUID

/** Confirming with a face or a fingerprint, up to an approval made on a phone (phase 6 E01 design §3; ADR-0090). */
class AppBiometricIT : MemoIntegrationTest() {
    @Autowired lateinit var dsl: DSLContext

    private fun phoneOf(person: Person) = TestPhone(mvc, tenant).connect(person.session)

    /** As if everything proven on the phone were long ago. */
    private fun ageFactors(factor: Factor? = null) {
        val which = factor?.let { "case when f ->> 'type' = '$it' then " } ?: "case when true then "
        transactions.inTenant(tenant.id) {
            dsl.execute(
                "update identity_app_device set factors = (select jsonb_agg($which" +
                    "jsonb_set(f, '{issuedAt}', '\"2000-01-01T00:00:00Z\"') else f end) from jsonb_array_elements(factors) f)",
            )
        }
    }

    /** A memo in review that [approver] approves next. */
    private fun waitingFor(approver: Person): String {
        val alice = person()
        val id = aDraft(alice)
        uploadDocument(id, alice.session)
        assertThat(route(id, alice, approver)).hasStatusOk()
        assertThat(post("/api/v1/memos/$id/submit", alice.session)).hasStatusOk()
        return id
    }

    private fun approve(
        phone: TestPhone,
        memo: String,
    ): MvcTestResult {
        val task = json(phone.get("/api/v1/memos/$memo"))["myTask"]["id"].asString()
        return phone.call(
            HttpMethod.POST,
            "/api/v1/tasks/$task/approve",
            "{}",
            headers =
                mapOf("Idempotency-Key" to UUID.randomUUID().toString()),
        )
    }

    private fun assertStepUpRequired(result: MvcTestResult) {
        assertThat(result).describedAs(result.response.contentAsString).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(result).bodyJson().extractingPath("$.type").isEqualTo("urn:memo:problem:step-up-required")
    }

    @Test
    fun `an approval on a phone, confirmed with a face, records the factor and the phone`() {
        val bob = person()
        val phone = phoneOf(bob)
        val memo = waitingFor(bob)
        assertThat(phone.turnOnFace()).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(phone.get("/api/v1/app/device")).bodyJson().extractingPath("$.biometricOn").isEqualTo(true)
        assertThat(phone.get("/api/v1/app/device")).bodyJson().extractingPath("$.savedMemoDays").isEqualTo(7)
        ageFactors()
        assertStepUpRequired(approve(phone, memo))

        assertThat(phone.confirmWithFace()).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(approve(phone, memo)).hasStatusOk()

        val auth =
            transactions.inTenant(tenant.id) {
                dsl.fetchOne("select auth::text from memo_approval where memo_id = ?::uuid", memo)!!.get(0, String::class.java)
            }
        assertThat(auth).contains("BIOMETRIC", phone.deviceId().toString())
        Audit.assertAudited(tenant.id, "identity.step_up.succeeded", bob.id.toString(), actorId = bob.id.toString())
    }

    @Test
    fun `only the phone's own key over its own fresh challenge confirms`() {
        val phone = phoneOf(person())
        assertThat(phone.confirmWithFace()).describedAs("no key yet").hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(phone.turnOnFace()).hasStatus(HttpStatus.NO_CONTENT)

        val used = phone.challenge()
        assertThat(phone.confirmWithFace(used)).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(phone.confirmWithFace(used)).describedAs("used").hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(phone.confirmWithFace("made-up")).hasStatus(HttpStatus.UNAUTHORIZED)
        val stranger = ECKeyGenerator(Curve.P_256).generate()
        assertThat(phone.confirmWithFace(signedWith = stranger)).describedAs("another key").hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(phone.confirmWithFace(device = UUID.randomUUID())).describedAs("another phone").hasStatus(HttpStatus.UNAUTHORIZED)

        val replaced = phone.challenge()
        phone.challenge()
        assertThat(phone.confirmWithFace(replaced)).describedAs("replaced").hasStatus(HttpStatus.UNAUTHORIZED)

        val late = phone.challenge()
        transactions.inTenant(
            tenant.id,
        ) { dsl.execute("update identity_app_challenge set expires_at = expires_at - interval '121 seconds'") }
        assertThat(phone.confirmWithFace(late)).describedAs("late").hasStatus(HttpStatus.UNAUTHORIZED)
    }

    @Test
    fun `a face cannot vouch for a new one`() {
        val phone = phoneOf(person())
        assertThat(phone.turnOnFace(signedWith = ECKeyGenerator(Curve.P_256).generate())).hasStatus(HttpStatus.BAD_REQUEST)
        assertThat(phone.turnOnFace()).hasStatus(HttpStatus.NO_CONTENT)
        ageFactors()
        assertThat(phone.confirmWithFace()).hasStatus(HttpStatus.NO_CONTENT)
        assertStepUpRequired(phone.turnOnFace())
    }

    @Test
    fun `an organisation that allows only the code stops faces at once`() {
        val bob = person()
        val phone = phoneOf(bob)
        val memo = waitingFor(bob)
        assertThat(phone.turnOnFace()).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(phone.confirmWithFace()).hasStatus(HttpStatus.NO_CONTENT)
        ageFactors(Factor.PASSWORD)
        transactions.inTenant(tenant.id) { settings.put(SecuritySettings.BIOMETRIC_STEP_UP, SecuritySettings.OFF) }

        assertStepUpRequired(approve(phone, memo))
        assertThat(phone.confirmWithFace()).hasStatus(HttpStatus.UNAUTHORIZED)
        assertThat(phone.get("/api/v1/app/device")).bodyJson().extractingPath("$.biometricAllowed").isEqualTo(false)
    }

    @Test
    fun `the phone is told whether screenshots are allowed`() {
        val phone = phoneOf(person())
        assertThat(phone.get("/api/v1/app/device")).bodyJson().extractingPath("$.screenshotsAllowed").isEqualTo(true)
        transactions.inTenant(tenant.id) { settings.put(SecuritySettings.SCREENSHOTS, SecuritySettings.OFF) }
        try {
            assertThat(phone.get("/api/v1/app/device")).bodyJson().extractingPath("$.screenshotsAllowed").isEqualTo(false)
        } finally {
            transactions.inTenant(tenant.id) { settings.put(SecuritySettings.SCREENSHOTS, SecuritySettings.ON) }
        }
    }

    @Test
    fun `turning it off forgets the key`() {
        val phone = phoneOf(person())
        assertThat(phone.turnOnFace()).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(phone.call(HttpMethod.DELETE, "/api/v1/app/device/biometric-key")).hasStatus(HttpStatus.NO_CONTENT)
        assertThat(phone.confirmWithFace()).hasStatus(HttpStatus.UNAUTHORIZED)
        Audit.assertAudited(tenant.id, "identity.app_device.biometric_off", phone.deviceId().toString())
    }

    @Test
    fun `a browser's session has no phone to confirm with`() {
        assertThat(post("/api/v1/app/challenges", person().session)).hasStatus(HttpStatus.CONFLICT)
    }
}
