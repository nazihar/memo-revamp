package com.memo.platform

import com.memo.identity.operator.OperatorAccounts
import com.memo.identity.operator.OperatorMfa
import com.memo.testsupport.IntegrationTest
import com.memo.testsupport.anOperator
import com.memo.testsupport.operatorSession
import com.memo.testsupport.platformGet
import com.memo.testsupport.platformPost
import com.memo.testsupport.platformSend
import jakarta.servlet.http.Cookie
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.test.web.servlet.assertj.MockMvcTester
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** Names on platform audit entries, looked up when read (design E08 §5, E08-d; threat model: no tenant data in the platform audit). */
class PlatformAuditIT : IntegrationTest() {
    @Autowired lateinit var mvc: MockMvcTester

    @Autowired lateinit var mfa: OperatorMfa

    @Autowired lateinit var json: JsonMapper

    @Test
    fun `entries name the operator and the organisation as it is now, and hold no tenant user's name or email`() {
        val operator = mfa.anOperator()
        val session = mvc.operatorSession(operator)
        val tag = UUID.randomUUID().toString().take(8)
        val firstEmail = "first-$tag@acme.example"
        val firstName = "Quill Firstadmin$tag"
        val secondEmail = "second-$tag@acme.example"
        val secondName = "Rook Secondadmin$tag"
        val created =
            mvc.platformPost(
                "/api/v1/platform/tenants",
                session,
                """{"slug":"aud-$tag","name":"Acme $tag","locale":"en","timeZone":"UTC",""" +
                    """"adminEmail":"$firstEmail","adminName":"$firstName"}""",
            )
        assertThat(created).hasStatus(HttpStatus.CREATED)
        val id = json.readTree(created.response.contentAsString)["id"].asString()
        assertThat(
            mvc.platformPost(
                "/api/v1/platform/tenants/$id/first-admin",
                session,
                """{"email":"$secondEmail","displayName":"$secondName"}""",
            ),
        ).hasStatus(HttpStatus.NO_CONTENT)
        change(session, id, HttpMethod.PATCH, "", """{"name":"Renamed $tag"}""")
        change(session, id, HttpMethod.POST, "/suspend")
        change(session, id, HttpMethod.POST, "/resume")

        val page = mvc.platformGet("/api/v1/platform/audit?action=tenant.&limit=200", session)

        assertThat(page).hasStatus(HttpStatus.OK)
        val body = page.response.contentAsString
        val entries = json.readTree(body)["items"].filter { it["objectId"]?.asString() == id }
        assertThat(entries.map { it["action"].asString() }).contains(
            "tenant.created",
            "tenant.first_admin.invited",
            "tenant.renamed",
            "tenant.suspended",
            "tenant.resumed",
        )
        entries.forEach { entry ->
            assertThat(entry["actorType"].asString()).isEqualTo("PLATFORM_OPERATOR")
            assertThat(entry["actorName"].asString()).isEqualTo("Test Operator")
            assertThat(entry["actorEmail"].asString()).isEqualTo(operator.email)
            assertThat(entry["objectLabel"].asString()).isEqualTo("Renamed $tag")
        }
        assertThat(body).doesNotContain(firstEmail, firstName, secondEmail, secondName)
    }

    @Test
    fun `an operator entry is labelled with the operator's email, and a sign-in by an unknown address has no label`() {
        val operator = mfa.anOperator()
        val session = mvc.operatorSession(operator)
        mvc.platformPost("/api/v1/platform/auth/login", null, """{"email":"nobody-${UUID.randomUUID()}@memo.example","password":"wrong"}""")

        val items = entries(session, "platform.operator.")

        val own =
            items.filter {
                it["objectType"].asString() == OperatorAccounts.OBJECT_TYPE &&
                    it["objectId"].asString() == operator.id.toString()
            }
        assertThat(own).isNotEmpty().allSatisfy { assertThat(it.label()).isEqualTo(operator.email) }
        val unknown =
            items.filter {
                it["action"].asString() == "platform.operator.sign_in_failed" && it["objectId"].asString() == "unknown"
            }
        assertThat(unknown).isNotEmpty().allSatisfy {
            assertThat(it.label()).isNull()
            assertThat(it["actorName"]).isNull()
        }
    }

    private fun entries(
        session: Cookie,
        action: String,
    ): List<JsonNode> =
        json
            .readTree(
                mvc.platformGet("/api/v1/platform/audit?action=$action&limit=200", session).response.contentAsString,
            )["items"]
            .toList()

    private fun JsonNode.label(): String? = get("objectLabel")?.asString()

    private fun change(
        session: Cookie,
        id: String,
        method: HttpMethod,
        path: String,
        body: String = "{}",
    ) {
        val version = json.readTree(mvc.platformGet("/api/v1/platform/tenants/$id", session).response.contentAsString)["version"].asLong()
        val result = mvc.platformSend(method, "/api/v1/platform/tenants/$id$path", session, body, mapOf("If-Match" to "\"$version\""))
        assertThat(result).hasStatus(HttpStatus.OK)
    }
}
