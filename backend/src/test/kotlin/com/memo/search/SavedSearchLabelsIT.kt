package com.memo.search

import com.memo.org.internal.LegalEntities
import com.memo.org.internal.OrgUnits
import com.memo.testsupport.MemoIntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Autowired
import java.time.LocalDate
import java.util.UUID

/**
 * Saved searches' labels (E06-d, design E06 §5): the names of the criteria's memo types and units as they are now; an id
 * no longer known is left out. Every view of a saved search carries them: the list, a new one and a renamed one.
 */
class SavedSearchLabelsIT : MemoIntegrationTest() {
    @Autowired lateinit var entities: LegalEntities

    @Autowired lateinit var units: OrgUnits

    @Test
    fun `labels name the types and units, and leave out what is no longer known`() {
        val owner = person()
        val general = generalType(owner.session)
        val code = "U" + UUID.randomUUID().toString().take(6)
        val unit =
            asUser(admin) {
                val entity = entities.create("Bank $code", null, null, JAN1)
                units.createUnit(entity.id, null, code, "Credit Risk", JAN1).id
            }
        val unknown = UUID.randomUUID()
        val criteria =
            mapOf(
                "q" to "loan",
                "types" to listOf(general, unknown.toString()),
                "units" to listOf(unit.toString(), UUID.randomUUID().toString()),
            )

        val created =
            post("/api/v1/saved-searches", owner.session, json.writeValueAsString(mapOf("name" to "Loans", "criteria" to criteria)))
        assertThat(created.response.status).isEqualTo(201)
        val labels = created.json()["labels"]
        assertThat(labels["types"].size()).isEqualTo(1)
        assertThat(labels["types"][0]["id"].asString()).isEqualTo(general)
        assertThat(labels["types"][0]["name"].asString()).isEqualTo("General memo")
        assertThat(labels["units"].size()).isEqualTo(1)
        assertThat(labels["units"][0]["name"].asString()).isEqualTo("Credit Risk")

        val listed = read("/api/v1/saved-searches", owner.session).json()
        val mine = (0 until listed.size()).map { listed[it] }.single { it["name"].asString() == "Loans" }
        assertThat(mine["labels"]).isEqualTo(labels)

        // Another person's list holds none of it.
        val other = read("/api/v1/saved-searches", person().session).json()
        assertThat(other.size()).isZero()
    }

    @Test
    fun `a search without types or units has empty labels`() {
        val owner = person()
        val created =
            post(
                "/api/v1/saved-searches",
                owner.session,
                json.writeValueAsString(
                    mapOf(
                        "name" to "Plain",
                        "criteria" to mapOf("q" to "rent"),
                    ),
                ),
            )

        assertThat(created.json()["labels"]["types"].size()).isZero()
        assertThat(created.json()["labels"]["units"].size()).isZero()
    }

    private companion object {
        val JAN1: LocalDate = LocalDate.of(2026, 1, 1)
    }
}
