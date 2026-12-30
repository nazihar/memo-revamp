package com.memo.audit

import com.memo.testsupport.repoRoot
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.json.JsonMapper
import kotlin.io.path.extension
import kotlin.io.path.isRegularFile
import kotlin.io.path.readText
import kotlin.io.path.walk

/**
 * `contracts/audit-actions.json` lists every audit action, so the web can say each in plain words (feature update 20; its
 * own test asks for a sentence per action). A new action fails here until it is listed, and the web test then until it
 * has its sentence. An action that no longer exists stays listed only while old entries may carry it ([RETIRED]).
 */
class AuditActionCatalogueTest {
    private val listed: List<String> =
        JsonMapper().readTree(repoRoot.resolve("contracts/audit-actions.json").readText()).toList().map { it.asString() }

    private val sources: List<String> =
        repoRoot
            .resolve("backend/src/main/kotlin")
            .walk()
            .filter { it.isRegularFile() && it.extension == "kt" }
            .map { it.readText() }
            .toList()

    @Test
    fun `every action the code records is listed`() {
        val recorded = sources.flatMap { text -> RECORD.findAll(text).map { it.groupValues[1] } }
        // Actions that reach the audit through a helper's parameter: literals that read like one ("book.copy.opened").
        val passedOn = sources.flatMap { text -> LITERAL.findAll(text).map { it.groupValues[1] } }.filter(::readsLikeAnAction)

        assertThat((recorded + passedOn).toSortedSet() - listed.toSet()).describedAs("actions missing from the list").isEmpty()
    }

    @Test
    fun `the list is sorted, without repeats, and every action in it exists`() {
        assertThat(listed).isSorted().doesNotHaveDuplicates()
        val code = sources.joinToString("\n")
        val gone = listed.filterNot { "\"$it\"" in code || it in RETIRED || template(it) in code }
        assertThat(gone).describedAs("listed actions the code no longer has").isEmpty()
    }

    /** `org.position.closed` is recorded as `"org.position.$action"`. */
    private fun template(action: String) = "\"" + action.substringBeforeLast('.') + ".\$action\""

    private fun readsLikeAnAction(literal: String): Boolean =
        PAST.containsMatchIn(literal) && literal !in NOT_ACTIONS && !literal.endsWith(".read") && !METRIC.containsMatchIn(literal)

    private companion object {
        val RECORD = Regex("""\brecord\(\s*"([a-z_]+(?:\.[a-z_]+)+)"""")
        val LITERAL = Regex(""""([a-z_]+(?:\.[a-z_]+)+)"""")
        val PAST = Regex("(ed|sent|sent_back|made|given|broken|withdrawn|mismatch|cast|signed_in)$|\\.reminded\\.")

        /** Metrics and log keys, and the kinds of an invitation's text. */
        val METRIC = Regex("^(memo\\.(audit|book|cache|demo|files|jobs|live|push|search|voting)|invite)\\.")

        /** A setting, a live message, a mail property, two template keys, an idempotency scope and a token request's attribute. */
        val NOT_ACTIONS =
            setOf(
                "security.mfa.required",
                "session.ended",
                "mail.smtp.starttls.required",
                "minutes.approved",
                "item.dissent",
                "voting.ballot.cast",
                "memo.app.connected",
            )

        val RETIRED = emptySet<String>()
    }
}
