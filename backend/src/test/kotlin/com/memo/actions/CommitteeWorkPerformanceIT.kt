package com.memo.actions

import com.memo.actions.internal.CommitteeWork
import com.memo.analytics.CommitteeVolumeSupport
import com.memo.forum.ForumDirectory
import com.memo.forum.ForumRole
import com.memo.forum.internal.MemberInput
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.api.condition.EnabledIfEnvironmentVariable
import org.springframework.beans.factory.annotation.Autowired
import java.util.UUID

/**
 * My committee work at the analytics volume (redesign E11 T2, `CommitteeWorkPerformanceIT`): the committee volume
 * ([CommitteeVolumeSupport], `COMMITTEE_VOLUME` meetings; the weekly `load` stage sets it, and the test is skipped
 * without it), read as a secretary of [COMMITTEES] committees through the service the endpoint calls. At most ten
 * statements; each one's plan printed for the log and none a sequential scan of a large table; p95 under twice the
 * budget of 150 ms. The secretary of all 30 is measured too, against the same budget, but not held to ten statements:
 * they hold every open verification of the volume (about 400), and their task list is read a hundred at a time, three
 * statements a page.
 */
@EnabledIfEnvironmentVariable(named = CommitteeVolumeSupport.VOLUME_VARIABLE, matches = "[1-9][0-9]*")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class CommitteeWorkPerformanceIT : CommitteeVolumeSupport() {
    @Autowired lateinit var work: CommitteeWork

    @Autowired lateinit var directory: ForumDirectory

    /** A person of the action volume outside the reader profiles, seated as the secretary of the first [COMMITTEES]. */
    private lateinit var secretary: UUID

    @BeforeAll
    fun generate() {
        generateCommittees("comworkvol")
        secretary = volume.generated("avp${PROFILES * PER_PROFILE + 1}")
        val forums = committees.take(COMMITTEES).map { it.first }
        asUser(people.admin, write = true) {
            val seated = directory.rolesOf(secretary).filterValues { it == ForumRole.SECRETARY }.keys
            (forums - seated).forEach { members.add(it, MemberInput(userId = secretary, role = ForumRole.SECRETARY)) }
        }
        forums.forEach { invalidation.invalidate(ROSTER, tenant.id, it.toString()) }
    }

    @Test
    fun `a secretary's committee work answers within budget in at most ten statements`() {
        listOf("secretary of $COMMITTEES" to secretary, "secretary of $FORUMS" to people.secretary).forEach { (name, user) ->
            val answer = asUser(user) { work.mine() }
            val statements = asUser(user) { recorder.record { work.mine() }.second }
            println(
                "$label $name: ${answer.committees.size} committees, ${statements.size} statements, totals " +
                    answer.committees.map { it.counts }.let { counts ->
                        mapOf(
                            "triage" to counts.sumOf { it.triage },
                            "unpublishedAgenda" to counts.sumOf { it.unpublishedAgenda },
                            "suggestionsToAnswer" to counts.sumOf { it.suggestionsToAnswer },
                            "invitationsUndelivered" to counts.sumOf { it.invitationsUndelivered },
                            "actionsToVerify" to counts.sumOf { it.actionsToVerify },
                            "lateAwaitingChair" to counts.sumOf { it.lateAwaitingChair },
                            "draftActions" to counts.sumOf { it.draftActions },
                            "minutesToCirculate" to counts.sumOf { it.minutesToCirculate },
                        )
                    },
            )
            assertThat(answer.committees.size).describedAs(name).isGreaterThanOrEqualTo(COMMITTEES)
            if (user == secretary) assertThat(statements.size).describedAs("$name: statements").isLessThanOrEqualTo(MAX_STATEMENTS)
            measure("committee work ($name)", BUDGET_MS, user) { work.mine() }
        }
    }

    private companion object {
        const val COMMITTEES = 10
        const val MAX_STATEMENTS = 10

        // Redesign E11 T2.
        const val BUDGET_MS = 150L
    }
}
