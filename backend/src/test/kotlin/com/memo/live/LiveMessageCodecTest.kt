package com.memo.live

import com.memo.common.tenant.TenantId
import com.memo.testsupport.PropertyRuns
import io.kotest.property.Arb
import io.kotest.property.arbitrary.choice
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.long
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.string
import io.kotest.property.arbitrary.uuid
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.util.UUID

/**
 * The `memo_live` payload (ADR-0079, threat model T1 and I1): every well-formed message round-trips, and the reader
 * refuses anything else (unknown kinds, oversize, bad or non-canonical ids, free text, fields a kind does not carry)
 * without throwing.
 */
class LiveMessageCodecTest {
    private val tenant = TenantId(UUID.randomUUID())
    private val meeting = UUID.randomUUID()
    private val item = UUID.randomUUID()

    /** Any message the constructor accepts: each kind with exactly its fields. */
    private val messages: Arb<LiveMessage> =
        Arb.choice(
            LiveKind.entries.map { kind ->
                Arb.uuid().map { id ->
                    val topic = LiveTopic(kind.topic, id)
                    LiveMessage(
                        TenantId(UUID.nameUUIDFromBytes(id.toString().toByteArray())),
                        topic,
                        kind,
                        if (kind.itemId) UUID.randomUUID() else null,
                        if (kind.counter != null) (id.leastSignificantBits ushr 1) else null,
                    )
                }
            },
        )

    @Test
    fun `every well-formed message round-trips within 256 bytes`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, messages) { message ->
                val payload = message.encode()
                assertThat(payload.toByteArray().size).isLessThanOrEqualTo(LiveMessage.MAX_BYTES)
                assertThat(LiveMessage.decode(payload)).isEqualTo(LiveDecoded.Accepted(message))
            }
        }

    @Test
    fun `random text is never accepted and never throws`() =
        runBlocking<Unit> {
            val parts = Arb.element("v1", "v2", "", "|", tenant.toString(), "meeting:$meeting", "user:$meeting", "meeting.votes", "x")
            val texts = Arb.choice(Arb.string(0..300), Arb.list(parts, 0..8).map { it.joinToString("|") })
            checkAll(PropertyRuns.iterations, texts) { text ->
                val decoded = LiveMessage.decode(text)
                if (decoded is LiveDecoded.Accepted) assertThat(decoded.message.encode()).isEqualTo(text)
            }
        }

    @Test
    fun `the body carries only the meeting, the item and the kind's number`() {
        val progress = LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_PROGRESS, item, 7)
        assertThat(progress.body()).isEqualTo("""{"meetingId":"$meeting","itemId":"$item","seq":7}""")
        assertThat(LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_AGENDA, n = 3).body())
            .isEqualTo("""{"meetingId":"$meeting","revision":3}""")
        assertThat(LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_VOTES).body()).isEqualTo("""{"meetingId":"$meeting"}""")
        // The user topic's id is the user's own: never sent back.
        assertThat(LiveMessage(tenant, LiveTopic.user(meeting), LiveKind.USER_NOTIFICATIONS).body()).isEqualTo("{}")
        // Never written to a browser (it closes the session's streams), and would name nothing if it were.
        assertThat(LiveMessage(tenant, LiveTopic.session(meeting), LiveKind.SESSION_ENDED).body()).isEqualTo("{}")
    }

    @Test
    fun `session_ended travels on the session's internal topic only, with no field`() {
        val key = UUID.randomUUID()
        val ended = LiveMessage(tenant, LiveTopic.session(key), LiveKind.SESSION_ENDED)
        assertThat(ended.encode()).isEqualTo("v1|$tenant|session:$key|session.ended||")
        assertThat(LiveMessage.decode(ended.encode())).isEqualTo(LiveDecoded.Accepted(ended))
        val refused =
            listOf(
                "v1|$tenant|user:$key|session.ended||",
                "v1|$tenant|session:$key|session.ended|$item|",
                "v1|$tenant|session:$key|session.ended||1",
                "v1|$tenant|session:$key|user.notifications||",
                "v1|$tenant|session:$key|meeting.votes||",
            )
        refused.forEach { assertThat(LiveMessage.decode(it)).describedAs(it).isEqualTo(LiveDecoded.Rejected("fields")) }
    }

    @Test
    fun `a kind refuses fields it does not carry and topics it is not sent on`() {
        assertThatThrownBy { LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_VOTES, item) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_ATTENDANCE, n = 1) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_PROGRESS, item) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_NOTES, item, 1) }
            .describedAs("notes go to the officers only")
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_AGENDA, n = -1) }
            .isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `the reader refuses each malformed payload with its reason`() {
        val good = "v1|$tenant|meeting:$meeting|meeting.progress|$item|3"
        assertThat(LiveMessage.decode(good)).isInstanceOf(LiveDecoded.Accepted::class.java)
        val refused =
            mapOf(
                "v1|$tenant|meeting:$meeting|meeting.progress|$item|3|" to "shape",
                "v2|$tenant|meeting:$meeting|meeting.progress|$item|3" to "version",
                "v1|${tenant.toString().uppercase()}|meeting:$meeting|meeting.progress|$item|3" to "tenant",
                "v1|1-1-1-1-1|meeting:$meeting|meeting.progress|$item|3" to "tenant",
                "v1|$tenant|board:$meeting|meeting.progress|$item|3" to "topic",
                "v1|$tenant|meeting:$meeting|meeting.chat|$item|3" to "kind",
                "v1|$tenant|meeting:$meeting|meeting.progress|Item five|3" to "item",
                "v1|$tenant|meeting:$meeting|meeting.progress|$item|+3" to "number",
                "v1|$tenant|meeting:$meeting|meeting.progress|$item|03" to "number",
                "v1|$tenant|meeting:$meeting|meeting.progress|$item|99999999999999999999" to "number",
                "v1|$tenant|meeting:$meeting|meeting.votes|$item|" to "fields",
                "v1|$tenant|meeting:$meeting|meeting.notes|$item|3" to "fields",
                good + " ".repeat(LiveMessage.MAX_BYTES) to "oversize",
            )
        refused.forEach { (payload, reason) ->
            assertThat(LiveMessage.decode(payload)).describedAs(payload).isEqualTo(LiveDecoded.Rejected(reason))
        }
    }

    @Test
    fun `numbers are plain digits only`() =
        runBlocking<Unit> {
            checkAll(PropertyRuns.iterations, Arb.long()) { n ->
                val payload = "v1|$tenant|meeting:$meeting|meeting.agenda||$n"
                val decoded = LiveMessage.decode(payload)
                val expected =
                    if (n >= 0) {
                        LiveDecoded.Accepted(LiveMessage(tenant, LiveTopic.meeting(meeting), LiveKind.MEETING_AGENDA, n = n))
                    } else {
                        LiveDecoded.Rejected("number")
                    }
                assertThat(decoded).isEqualTo(expected)
            }
        }
}
