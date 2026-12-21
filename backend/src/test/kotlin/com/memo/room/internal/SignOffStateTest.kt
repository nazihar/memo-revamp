package com.memo.room.internal

import com.memo.room.SignOffChoice
import io.kotest.property.Arb
import io.kotest.property.arbitrary.enum
import io.kotest.property.arbitrary.int
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID
import kotlin.random.Random

/**
 * The sign-off per (matter, invitee) that stands (Phase 5 E09 T4, design §1.3): the last of its chain, whatever order the
 * rows are read in and even when two share a timestamp; matters and invitees never mix.
 */
class SignOffStateTest {
    private val item = UUID.randomUUID()
    private val other = UUID.randomUUID()

    @Test
    fun `the latest of each chain stands in any order of reading`() =
        runBlocking<Unit> {
            checkAll(200, Arb.list(Arb.enum<SignOffChoice>(), 1..12), Arb.int(1..3), Arb.long()) { choices, people, seed ->
                val users = List(people) { UUID.randomUUID() }
                val chains = users.associateWith { user -> chain(user, item, choices) }
                val rows = chains.values.flatten() + chain(users[0], other, choices.reversed())
                val latest = latestOf(rows.shuffled(Random(seed)))

                users.forEach { user ->
                    assertThat(latest.getValue(item to user).choice).isEqualTo(choices.last())
                    assertThat(latest.getValue(item to user).supersedesId).isEqualTo(
                        chains
                            .getValue(user)
                            .dropLast(1)
                            .lastOrNull()
                            ?.id,
                    )
                }
                assertThat(latest.getValue(other to users[0]).choice).isEqualTo(choices.first())
                assertThat(latest.keys).hasSize(people + 1)
            }
        }

    @Test
    fun `a sign-off after the others never changes what stood for anyone else`() =
        runBlocking<Unit> {
            checkAll(100, Arb.list(Arb.enum<SignOffChoice>(), 1..6), Arb.enum<SignOffChoice>()) { choices, next ->
                val a = UUID.randomUUID()
                val b = UUID.randomUUID()
                val before = chain(a, item, choices) + chain(b, item, choices)
                val stood = latestOf(before)
                val added = before + row(b, item, next, stood.getValue(item to b).id, Instant.EPOCH.plusSeconds(10_000))
                val after = latestOf(added)
                assertThat(after.getValue(item to a)).isEqualTo(stood.getValue(item to a))
                assertThat(after.getValue(item to b).choice).isEqualTo(next)
            }
        }

    /** A chain of sign-offs of [user] on [itemId], each superseding the one before; every row at the same instant. */
    private fun chain(
        user: UUID,
        itemId: UUID,
        choices: List<SignOffChoice>,
    ): List<SignOffRow> =
        choices.fold(emptyList()) { rows, choice -> rows + row(user, itemId, choice, rows.lastOrNull()?.id, Instant.EPOCH) }

    private fun row(
        user: UUID,
        itemId: UUID,
        choice: SignOffChoice,
        supersedes: UUID?,
        at: Instant,
    ) = SignOffRow(
        id = UUID.randomUUID(),
        meetingId = MEETING,
        itemId = itemId,
        userId = user,
        revision = 1,
        choice = choice,
        comment = if (choice == SignOffChoice.APPROVE) null else "Because",
        supersedesId = supersedes,
        stepUpAt = null,
        idempotencyKey = null,
        createdAt = at,
    )

    private companion object {
        val MEETING: UUID = UUID.randomUUID()
    }
}
