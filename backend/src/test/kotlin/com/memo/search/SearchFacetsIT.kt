package com.memo.search

import com.memo.common.tenant.TenantDsl
import com.memo.testsupport.MemoIntegrationTest
import com.memo.testsupport.Person
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import tools.jackson.databind.JsonNode
import java.util.UUID

/**
 * Facets that keep the other values (E06-c, design E06 §5): each facet is counted with every filter but its own, so a
 * status ticked leaves the other statuses listed with their counts; the counts never include memos the reader may not read.
 */
class SearchFacetsIT : MemoIntegrationTest() {
    @Autowired lateinit var tenantDsl: TenantDsl

    /** [MEMOS] generated memos the reader takes part in, statuses and units mixed ([SearchVolume]), and the general type. */
    private fun volume(reader: Person): SearchVolume {
        val (type, level) =
            asUser(admin) {
                val dsl = tenantDsl.current()
                (dsl.fetchValue("select id from memo_type where key = 'general'") as UUID) to
                    (dsl.fetchValue("select id from authz_classification_level where rank = 0") as UUID)
            }
        return SearchVolume(tenant.id.value, MEMOS, type, level, seed = "facets${UUID.randomUUID().toString().take(6)}").also {
            it.generate(mapOf(reader.id to MEMOS))
        }
    }

    private fun search(
        who: Person,
        filters: Map<String, List<String>> = emptyMap(),
    ): JsonNode = post("/api/v1/search", who.session, json.writeValueAsString(mapOf("q" to "loan") + filters)).json()

    private fun counts(facet: JsonNode): Map<String, Int> =
        (0 until facet.size()).associate {
            facet[it]["value"].asString() to
                facet[it]["count"].asInt()
        }

    @Test
    fun `a status ticked keeps the other statuses with their counts, and the other facets count the ticked status`() {
        val reader = person()
        volume(reader)
        val all = search(reader)
        val statuses = counts(all["facets"]["status"])
        assertThat(statuses.keys).hasSizeGreaterThan(2)
        val chosen = statuses.keys.first()

        val ticked = search(reader, mapOf("status" to listOf(chosen)))

        assertThat(ticked["count"].asInt()).isEqualTo(statuses.getValue(chosen))
        assertThat(counts(ticked["facets"]["status"])).isEqualTo(statuses)
        assertThat(counts(ticked["facets"]["unit"]).values.sum()).isEqualTo(statuses.getValue(chosen))
        assertThat(counts(ticked["facets"]["type"]).values.sum()).isEqualTo(statuses.getValue(chosen))
    }

    @Test
    fun `with a status and a unit ticked each facet keeps the other filter`() {
        val reader = person()
        volume(reader)
        val all = search(reader)
        val unit = counts(all["facets"]["unit"]).keys.first()
        val inUnit = search(reader, mapOf("unit" to listOf(unit)))
        val status = counts(inUnit["facets"]["status"]).keys.first()
        val withStatus = search(reader, mapOf("status" to listOf(status)))

        val both = search(reader, mapOf("status" to listOf(status), "unit" to listOf(unit)))

        // Statuses as within the unit; units as within the status.
        assertThat(counts(both["facets"]["status"])).isEqualTo(counts(inUnit["facets"]["status"]))
        assertThat(counts(both["facets"]["unit"])).isEqualTo(counts(withStatus["facets"]["unit"]))
        assertThat(both["count"].asInt()).isEqualTo(counts(inUnit["facets"]["status"]).getValue(status))
    }

    @Test
    fun `the counts never include memos the reader may not read`() {
        val reader = person()
        volume(reader)
        val stranger = person()

        val ticked = search(stranger, mapOf("status" to listOf("APPROVED")))

        assertThat(ticked["count"].asInt()).isZero()
        assertThat(ticked["facets"]["status"].size()).isZero()
        assertThat(ticked["facets"]["unit"].size()).isZero()
        assertThat(ticked["facets"]["type"].size()).isZero()
    }

    private companion object {
        const val MEMOS = 500
    }
}
