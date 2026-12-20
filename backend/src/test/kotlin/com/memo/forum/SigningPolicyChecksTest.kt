package com.memo.forum

import com.memo.forum.internal.MinutesChecks
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.kotlinModule

/**
 * Who signs a committee's documents (Phase 5 E06 T3, design E06 §4.4; test plan T3 `SigningPolicyChecksTest`): the roles
 * each list takes, each at most once; the defaults; and a stored policy written before signing existed reads as them.
 */
class SigningPolicyChecksTest {
    private val json = JsonMapper.builder().addModule(kotlinModule()).build()

    private fun problems(signing: SigningPolicy) =
        MinutesChecks.problems(MinutesPolicy(signing = signing), json).map {
            "${it.field}:${it.code}"
        }

    @Test
    fun `the defaults pass and are the lead's`() {
        val policy = SigningPolicy()
        assertThat(problems(policy)).isEmpty()
        assertThat(policy.minutes).containsExactly(SigningRole.CHAIR, SigningRole.SECRETARY)
        assertThat(policy.extracts).containsExactly(SigningRole.ISSUER)
        assertThat(MinutesPolicy().signing).isEqualTo(policy)
    }

    @Test
    fun `each list takes its own roles, in any order, or none`() {
        assertThat(problems(SigningPolicy(minutes = listOf(SigningRole.SECRETARY, SigningRole.CHAIR)))).isEmpty()
        assertThat(problems(SigningPolicy(minutes = listOf(SigningRole.CHAIR)))).isEmpty()
        assertThat(problems(SigningPolicy(minutes = emptyList(), extracts = emptyList()))).isEmpty()
        assertThat(problems(SigningPolicy(extracts = listOf(SigningRole.CHAIR, SigningRole.ISSUER)))).isEmpty()

        assertThat(problems(SigningPolicy(minutes = listOf(SigningRole.ISSUER)))).containsExactly("minutes/signing/minutes:ROLE")
        assertThat(problems(SigningPolicy(extracts = listOf(SigningRole.SECRETARY)))).containsExactly("minutes/signing/extracts:ROLE")
    }

    @Test
    fun `a role named twice is refused, and several problems are all named`() {
        assertThat(problems(SigningPolicy(minutes = listOf(SigningRole.CHAIR, SigningRole.CHAIR))))
            .containsExactly("minutes/signing/minutes:DUPLICATE")
        assertThat(
            problems(
                SigningPolicy(
                    minutes = listOf(SigningRole.ISSUER, SigningRole.ISSUER),
                    extracts = listOf(SigningRole.ISSUER, SigningRole.ISSUER),
                ),
            ),
        ).containsExactly("minutes/signing/minutes:ROLE", "minutes/signing/minutes:DUPLICATE", "minutes/signing/extracts:DUPLICATE")
    }

    @Test
    fun `a stored policy without signing reads as the defaults, and a policy round-trips`() {
        val stored = json.readTree(json.writeValueAsString(MinutesPolicy())) as tools.jackson.databind.node.ObjectNode
        stored.remove("signing")
        assertThat(json.treeToValue(stored, MinutesPolicy::class.java).signing).isEqualTo(SigningPolicy())

        val withoutExtracts = json.readValue("""{"minutes":["SECRETARY"]}""", SigningPolicy::class.java)
        assertThat(withoutExtracts).isEqualTo(SigningPolicy(minutes = listOf(SigningRole.SECRETARY)))

        val policy = MinutesPolicy(signing = SigningPolicy(minutes = emptyList(), extracts = listOf(SigningRole.ISSUER, SigningRole.CHAIR)))
        assertThat(json.readValue(json.writeValueAsString(policy), MinutesPolicy::class.java)).isEqualTo(policy)
    }
}
